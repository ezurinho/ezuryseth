'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const RELEASE_API = 'https://api.github.com/repos/ezurinho/ezuryseth/releases/latest';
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

module.exports = {
  RELEASE_API,
  downloadFile,
  isNewer,
  parseVersion,
  readRelease,
  releaseAsset,
  removeOldApp,
  sha256File,
  stagePortable,
  verifySha256,
};
