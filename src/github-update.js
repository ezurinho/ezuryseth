'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const RELEASE_API = 'https://api.github.com/repos/ezurinho/ezuryseth/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/ezurinho/ezuryseth/releases';
const USER_AGENT = 'Ezuryseth-updater';

function parseVersion(value) {
  const match = String(value || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isNewer(latest, current) {
  const next = parseVersion(latest);
  const installed = parseVersion(current);
  if (!next || !installed) return false;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return false;
}

function releaseAsset(release, portable) {
  const prefix = portable ? 'Ezuryseth-Portable-' : 'Ezuryseth-Setup-';
  const version = String(release && release.tag_name || '').trim().replace(/^v/, '');
  const assets = Array.isArray(release && release.assets) ? release.assets : [];
  const candidates = assets.filter((item) => (
    item
    && typeof item.name === 'string'
    && item.name.startsWith(prefix)
    && item.name.endsWith('.exe')
  ));
  const expected = `${prefix}${version}.exe`;
  const asset = candidates.find((item) => item.name === expected);
  if (!asset) {
    if (candidates.length) {
      throw new Error(`The release asset does not match release ${version}.`);
    }
    throw new Error(`The release has no ${portable ? 'portable' : 'setup'} executable.`);
  }

  const digest = String(asset.digest || '').toLowerCase();
  const match = digest.match(/^sha256:([0-9a-f]{64})$/);
  if (!match) throw new Error('The release asset has no SHA-256 digest.');

  const url = String(asset.browser_download_url || '');
  if (!/^https:\/\//i.test(url)) {
    throw new Error('The release asset has no HTTPS download URL.');
  }

  return {
    name: asset.name,
    url,
    bytes: Number(asset.size) || 0,
    digest: match[1],
  };
}

function digestOf(asset) {
  const match = String(asset && asset.digest || '').toLowerCase().match(/^sha256:([0-9a-f]{64})$/);
  return match ? match[1] : null;
}

// One line per change, for the card list. Headings label a block, not an
// item, so they are dropped; links keep their text and the markers go.
function releaseBullets(release, limit = 3, width = 96) {
  const body = String((release && release.body) || '').replace(/\r\n/g, '\n');
  const lines = body
    .split('\n')
    .filter((line) => !/^\s*#{1,6}\s+/.test(line))
    .map((line) => line
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*\d+\.\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim())
    .filter(Boolean)
    .filter((line) => !/^(what'?s changed|changes|what'?s new|changelog|full changelog)$/i.test(line));
  const count = Math.max(0, Number(limit) || 0);
  return lines.slice(0, count).map((line) => (
    line.length > width ? `${line.slice(0, width - 1).trimEnd()}…` : line
  ));
}

function releaseNotes(release, limit = 240) {
  const body = String((release && release.body) || '').replace(/\r\n/g, '\n');
  const plain = body
    .split('\n')
    .map((line) => line
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/[*_`>]/g, '')
      .trim())
    .filter(Boolean)
    .join(' · ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return plain.length > limit ? `${plain.slice(0, limit - 1).trimEnd()}…` : plain;
}

function buildFromRelease(release) {
  if (!release || typeof release !== 'object') return null;
  const version = String(release.tag_name || '').trim().replace(/^v/, '');
  if (!parseVersion(version)) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  // The history row shows the hash and size of this file. A fallback to an
  // older build with the same prefix would label that file as this version.
  const pick = (prefix) => {
    const exact = `${prefix}${version}.exe`;
    return assets.find((asset) => asset && asset.name === exact) || null;
  };
  const summarize = (asset) => (asset ? {
    name: String(asset.name || ''),
    bytes: Number(asset.size) || 0,
    downloads: Math.max(0, Number(asset.download_count) || 0),
    digest: digestOf(asset),
  } : null);
  const setup = summarize(pick('Ezuryseth-Setup-'));
  const portable = summarize(pick('Ezuryseth-Portable-'));
  if (!setup && !portable) return null;
  return {
    version,
    name: String(release.name || `v${version}`).trim() || `v${version}`,
    publishedAt: String(release.published_at || ''),
    prerelease: release.prerelease === true,
    setup,
    portable,
  };
}

async function listReleases(fetchImpl = fetch, limit = 5) {
  const count = Math.min(10, Math.max(1, Number(limit) || 5));
  const response = await fetchImpl(`${RELEASES_API}?per_page=${count}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`The release history failed with HTTP ${response.status}.`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('The release history returned no list.');
  return data
    .filter((release) => release && release.draft !== true)
    .map(buildFromRelease)
    .filter(Boolean)
    .slice(0, count);
}

async function readRelease(fetchImpl = fetch) {
  const response = await fetchImpl(RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`The update check failed with HTTP ${response.status}.`);
  }
  const release = await response.json();
  if (!release || typeof release !== 'object' || !release.tag_name) {
    throw new Error('The update check returned no release.');
  }
  return release;
}

async function downloadFile(url, destination, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const onProgress = options.onProgress;
  const response = await fetchImpl(url, {
    headers: {
      Accept: 'application/octet-stream',
      'User-Agent': USER_AGENT,
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok || !response.body) {
    throw new Error(`The update download failed with HTTP ${response.status}.`);
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const part = `${destination}.part`;
  const total = Number(response.headers.get('content-length')) || 0;
  let received = 0;
  const source = Readable.fromWeb(response.body);

  source.on('data', (chunk) => {
    received += chunk.length;
    if (typeof onProgress === 'function') {
      onProgress(total > 0 ? (received / total) * 100 : 0);
    }
  });

  try {
    await pipeline(source, fs.createWriteStream(part));
    fs.rmSync(destination, { force: true });
    fs.renameSync(part, destination);
  } catch (error) {
    fs.rmSync(part, { force: true });
    throw error;
  }
  return destination;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function verifySha256(file, digest) {
  const actual = await sha256File(file);
  if (actual !== String(digest).toLowerCase()) {
    throw new Error('The update failed the SHA-256 check.');
  }
  return actual;
}

function removeOldApp(exePath) {
  if (!exePath) return false;
  const old = `${exePath}.old`;
  if (!fs.existsSync(old)) return false;
  fs.rmSync(old, { force: true });
  return true;
}

function stagePortable(exePath, stagedPath) {
  if (!exePath || !stagedPath) throw new Error('The portable update has no file.');
  fs.rmSync(`${exePath}.old`, { force: true });
  fs.renameSync(exePath, `${exePath}.old`);
  try {
    fs.renameSync(stagedPath, exePath);
  } catch (error) {
    fs.renameSync(`${exePath}.old`, exePath);
    throw error;
  }
}


// The header pill shows when the last check ran and what it found. The value
// is stored in localStorage, so it is treated as untrusted input.
function updateCheckSummary(remembered, now) {
  const stamp = Number(remembered && remembered.checkedAt) || 0;
  const state = String((remembered && remembered.state) || '').trim();
  const version = String((remembered && remembered.version) || '').trim().replace(/^v/, '');
  if (!stamp) return 'not checked yet';
  const age = Math.max(0, (Number(now) || Date.now()) - stamp);
  let when = 'just now';
  if (age >= 86400000) when = `${Math.floor(age / 86400000)} d ago`;
  else if (age >= 3600000) when = `${Math.floor(age / 3600000)} h ago`;
  else if (age >= 60000) when = `${Math.floor(age / 60000)} min ago`;
  let outcome = '';
  if (state === 'available') outcome = version ? `update ${version}` : 'update available';
  else if (state === 'up-to-date') outcome = 'up to date';
  else if (state === 'error') outcome = 'check failed';
  else if (state === 'idle') outcome = '';
  else outcome = '';
  return outcome ? `last checked ${when} · ${outcome}` : `last checked ${when}`;
}

function rememberedCheck(raw) {
  let parsed = null;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object') return { checkedAt: 0, state: '', version: '' };
  const checkedAt = Number.isFinite(Number(parsed.checkedAt)) && Number(parsed.checkedAt) > 0
    ? Math.floor(Number(parsed.checkedAt)) : 0;
  const state = ['idle', 'checking', 'available', 'up-to-date', 'error'].includes(parsed.state) ? parsed.state : '';
  const version = /^v?\d+\.\d+\.\d+$/.test(String(parsed.version || '').trim())
    ? String(parsed.version).trim().replace(/^v/, '') : '';
  return { checkedAt, state, version };
}

function pickRelease(items) {
  const list = Array.isArray(items) ? items : [];
  const usable = list.filter((item) => item && typeof item === 'object' && !item.draft && typeof item.tag_name === 'string');
  const stable = usable.find((item) => !item.prerelease);
  return stable || usable[0] || null;
}

function releasePageUrl(release) {
  const url = String((release && release.html_url) || '');
  return /^https:\/\/github\.com\//i.test(url) ? url : '';
}

module.exports = {
  RELEASE_API,
  RELEASES_API,
  buildFromRelease,
  digestOf,
  downloadFile,
  isNewer,
  listReleases,
  parseVersion,
  pickRelease,
  releasePageUrl,
  rememberedCheck,
  updateCheckSummary,
  readRelease,
  releaseAsset,
  releaseBullets,
  releaseNotes,
  removeOldApp,
  sha256File,
  stagePortable,
  verifySha256,
};
