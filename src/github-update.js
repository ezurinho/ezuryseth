'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const RELEASE_API = 'https://api.github.com/repos/ezurinho/ezuryseth/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/ezurinho/ezuryseth/releases';
const RELEASE_DOWNLOAD_PREFIX = '/ezurinho/ezuryseth/releases/download/';
const USER_AGENT = 'Ezuryseth-updater';

function parseVersion(value) {
  const match = String(value || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

// A release tag must be a real three-part version. A broken tag is an error,
// not "up to date": the app must not hide a release it cannot read.
function releaseVersion(release) {
  const raw = String((release && release.tag_name) || '').trim();
  const match = raw.match(/^v?(\d+\.\d+\.\d+)$/);
  if (!match) throw new Error('The release tag is not a valid version.');
  return match[1];
}

function isSecureDownloadUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw || ''));
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  if (parsed.protocol === 'https:') return true;
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(hostname);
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
  const version = releaseVersion(release);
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
  if (asset.state && asset.state !== 'uploaded') {
    throw new Error('The release asset is not uploaded yet.');
  }

  const bytes = Number(asset.size);
  if (!Number.isFinite(bytes) || bytes <= 0) {
    throw new Error('The release asset has no size.');
  }

  const digest = String(asset.digest || '').toLowerCase();
  const match = digest.match(/^sha256:([0-9a-f]{64})$/);
  if (!match) throw new Error('The release asset has no SHA-256 digest.');

  const url = String(asset.browser_download_url || '');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The release asset has no HTTPS download URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('The release asset has no HTTPS download URL.');
  }
  if (parsed.hostname.toLowerCase() !== 'github.com' || !parsed.pathname.startsWith(RELEASE_DOWNLOAD_PREFIX)) {
    throw new Error('The release asset is not hosted on this GitHub repository.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('The release asset URL has extra parts.');
  }

  return {
    name: asset.name,
    url: parsed.toString(),
    bytes,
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
  if (release.draft === true) throw new Error('The latest release is a draft.');
  if (release.prerelease === true) throw new Error('The latest release is a pre-release.');
  return release;
}

// A single AbortSignal.timeout(120000) used to cover the whole download: a
// 110-120 MB installer on a slow line was killed at two minutes, every time,
// and the partial file was thrown away. The timeout now only measures silence
// between chunks, the bytes already on disk are resumed with a Range request,
// and a failed attempt retries a few times before the panel shows the error.
const DOWNLOAD_RETRIES = 4;
const DOWNLOAD_RETRY_DELAY_MS = 700;
const DOWNLOAD_IDLE_TIMEOUT_MS = 45000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function headerNumber(headers, name) {
  if (!headers) return 0;
  const value = typeof headers.get === 'function' ? headers.get(name) : headers[name];
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function retryableError(message, status = 0) {
  const error = new Error(message);
  error.status = status;
  error.retryable = true;
  return error;
}

function partSize(part) {
  try {
    const stat = fs.statSync(part);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

async function downloadAttempt(url, part, options) {
  const fetchImpl = options.fetchImpl || fetch;
  const onProgress = options.onProgress;
  const idleMs = Number(options.idleTimeoutMs) > 0 ? Number(options.idleTimeoutMs) : DOWNLOAD_IDLE_TIMEOUT_MS;
  const existing = partSize(part);
  const headers = {
    Accept: 'application/octet-stream',
    'Accept-Encoding': 'identity',
    'User-Agent': USER_AGENT,
  };
  if (existing > 0) headers.Range = `bytes=${existing}-`;

  const controller = new AbortController();
  let idleTimer = 0;
  const arm = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(), idleMs);
  };
  arm();

  let response;
  try {
    response = await fetchImpl(url, { headers, redirect: 'follow', signal: controller.signal });
  } catch (error) {
    clearTimeout(idleTimer);
    const reason = error && error.name === 'AbortError' ? 'The update download stalled.' : '';
    const wrapped = retryableError(reason || `The update download failed: ${(error && error.message) || 'network error'}.`);
    wrapped.cause = error;
    throw wrapped;
  }

  const status = Number(response && response.status) || 0;
  if (status === 416 && existing > 0) {
    clearTimeout(idleTimer);
    // The server cannot resume from this offset: the partial file is stale.
    fs.rmSync(part, { force: true });
    throw retryableError('The update download failed with HTTP 416.', 416);
  }
  if (!response || response.ok === false || !response.body) {
    clearTimeout(idleTimer);
    const retryable = status === 0 || status === 408 || status === 429 || status >= 500;
    const error = new Error(`The update download failed with HTTP ${status}.`);
    error.status = status;
    error.retryable = retryable;
    throw error;
  }
  if (response.url && !isSecureDownloadUrl(response.url)) {
    clearTimeout(idleTimer);
    const error = new Error('The update download left HTTPS.');
    error.retryable = false;
    throw error;
  }

  // A 200 answer to a Range request means the server ignored the range:
  // start again from byte zero instead of appending a second copy.
  const resumed = response.status === 206 && existing > 0;
  const offset = resumed ? existing : 0;
  const length = headerNumber(response.headers, 'content-length');
  const range = typeof response.headers.get === 'function' ? response.headers.get('content-range') : null;
  const rangeMatch = range && /^bytes\s+(\d+)-\d+\/(\d+)$/.exec(String(range).trim());
  if (response.status === 206 && (!rangeMatch || Number(rangeMatch[1]) !== existing)) {
    clearTimeout(idleTimer);
    throw new Error('The update download returned an unexpected partial range.');
  }
  const rangeTotal = rangeMatch ? Number(rangeMatch[2]) : 0;
  const maxBytes = Number(options.maxBytes) > 0 ? Math.trunc(Number(options.maxBytes)) : 0;
  let total = 0;
  if (rangeTotal > 0) total = rangeTotal;
  else if (length > 0) total = offset + length;
  if (total === 0 && maxBytes > 0) total = maxBytes;
  if (maxBytes > 0 && total > 0 && total !== maxBytes) {
    clearTimeout(idleTimer);
    const error = new Error('The update file size does not match the release.');
    error.retryable = false;
    error.discardPart = true;
    throw error;
  }
  let received = 0;
  const source = Readable.fromWeb(response.body);
  // Write each chunk straight to the part file as it arrives. Streaming
  // through pipeline() let Node destroy the write stream on abort before the
  // buffered bytes flushed, so the next attempt resumed from zero. A sync fd
  // keeps every byte the server sent, which is the whole point of resume.
  let fd = -1;
  try {
    fs.mkdirSync(path.dirname(part), { recursive: true });
    fd = fs.openSync(part, resumed ? 'a' : 'w');
    for await (const chunk of source) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (maxBytes > 0 && offset + received + buffer.length > maxBytes) {
        const error = new Error('The update file is larger than expected.');
        error.retryable = false;
        error.discardPart = true;
        throw error;
      }
      let written = 0;
      while (written < buffer.length) {
        written += fs.writeSync(fd, buffer, written, buffer.length - written);
      }
      received += buffer.length;
      arm();
      if (typeof onProgress === 'function') {
        const done = offset + received;
        onProgress(total > 0 ? Math.min(100, (done / total) * 100) : 0, { received: done, total });
      }
    }
  } catch (error) {
    clearTimeout(idleTimer);
    if (error && error.retryable === false) throw error;
    const aborted = controller.signal.aborted || (error && error.name === 'AbortError');
    const wrapped = retryableError(aborted ? 'The update download stalled.' : 'The update download stopped early.');
    wrapped.cause = error;
    throw wrapped;
  } finally {
    if (fd !== -1) fs.closeSync(fd);
  }
  clearTimeout(idleTimer);

  const written = partSize(part);
  if (total > 0 && written < total) {
    throw retryableError('The update download stopped early.');
  }
  if (maxBytes > 0 && written !== maxBytes) {
    const error = new Error('The update file size does not match the release.');
    error.retryable = false;
    error.discardPart = true;
    throw error;
  }
  return written;
}

async function downloadFile(url, destination, options = {}) {
  const retries = Math.max(1, Math.trunc(Number(options.retries)) || DOWNLOAD_RETRIES);
  const retryDelay = Number.isFinite(Number(options.retryDelayMs))
    ? Math.max(0, Number(options.retryDelayMs)) : DOWNLOAD_RETRY_DELAY_MS;
  const maxBytes = Number(options.maxBytes) > 0 ? Math.trunc(Number(options.maxBytes)) : 0;
  const part = `${destination}.part`;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  let lastError = null;

  if (maxBytes > 0) {
    const saved = partSize(part);
    if (saved > maxBytes) fs.rmSync(part, { force: true });
    if (saved === maxBytes) {
      // Every byte expected is already on disk. Promote it and let the caller
      // run the SHA-256 check again instead of asking the server for a range.
      fs.rmSync(destination, { force: true });
      fs.renameSync(part, destination);
      return destination;
    }
  }

  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await downloadAttempt(url, part, options);
      fs.rmSync(destination, { force: true });
      fs.renameSync(part, destination);
      return destination;
    } catch (error) {
      lastError = error;
      const retryable = Boolean(error && error.retryable);
      if (!retryable) {
        if (error && error.discardPart) fs.rmSync(part, { force: true });
        break;
      }
      if (attempt >= retries) break;
      if (typeof options.onRetry === 'function') {
        options.onRetry({ attempt, retries, error });
      }
      if (retryDelay > 0) await sleep(retryDelay);
    }
  }

  // The final failure leaves no target behind. A partial .part file is kept so
  // the next try (or the next start) resumes from the bytes already saved.
  fs.rmSync(destination, { force: true });
  throw lastError || new Error('The update download failed.');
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

async function verifySha256(file, digest, expectedBytes) {
  const expected = Number(expectedBytes);
  if (Number.isFinite(expected) && expected > 0) {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size !== expected) {
      throw new Error('The update failed the size check.');
    }
  }
  const actual = await sha256File(file);
  if (actual !== String(digest).toLowerCase()) {
    throw new Error('The update failed the SHA-256 check.');
  }
  return actual;
}

function removeOldApp(exePath) {
  if (!exePath) return false;
  const old = `${exePath}.old`;
  let stat;
  try {
    stat = fs.statSync(old);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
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
  isSecureDownloadUrl,
  parseVersion,
  pickRelease,
  releaseVersion,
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
