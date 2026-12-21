'use strict';

function parseUpdateFeedUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('The update feed URL is missing.');
  }

  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('The update feed URL is not valid.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('The feed URL must not include credentials.');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    throw new Error('The update feed must use HTTPS (HTTP is only allowed on localhost).');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('The update feed URL must not include a query or fragment.');
  }
  if (/\.ya?ml$/i.test(parsed.pathname)) {
    throw new Error('The update feed must point to a directory, not to latest.yml.');
  }

  return parsed.toString().replace(/\/$/, '');
}

// 100 is reserved for the downloaded event. A progress sample of 99.6 must
// still read 99, or the window claims a finished download and looks stuck.
function downloadPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(99, Math.floor(number));
}

// Bytes per second as a short label for the update card. Below 100 KB/s it
// reads in KB/s so a slow line still shows movement; zero or bad input gives an
// empty string and the card keeps its plain percentage text.
function formatSpeed(bytesPerSecond) {
  const rate = Number(bytesPerSecond);
  if (!Number.isFinite(rate) || rate <= 0) return '';
  if (rate >= 1048576) return `${(rate / 1048576).toFixed(1)} MB/s`;
  return `${Math.max(1, Math.round(rate / 1024))} KB/s`;
}

// Time left for the update download from the remaining bytes and the smoothed
// rate. Short labels: `12s left`, `2 min left`, `1h 5m left`. Unknown or zero
// input gives an empty string so the card keeps its plain text.
function formatEta(remainingBytes, bytesPerSecond) {
  const left = Number(remainingBytes);
  const rate = Number(bytesPerSecond);
  if (!Number.isFinite(left) || left <= 0 || !Number.isFinite(rate) || rate <= 0) return '';
  const seconds = left / rate;
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 59.5) return `${Math.max(1, Math.round(seconds))}s left`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes - hours * 60;
  return rest > 0 ? `${hours}h ${rest}m left` : `${hours}h left`;
}

// Keeps a smoothed rate from successive progress samples. Samples closer than
// 400 ms are ignored so one burst of chunks cannot spike the number.
function speedSample(state, bytes, now) {
  const current = { at: Number(state && state.at) || 0, bytes: Number(state && state.bytes) || 0, rate: Number(state && state.rate) || 0 };
  const stamp = Number(now) || Date.now();
  const seen = Number(bytes) || 0;
  if (!current.at) return { at: stamp, bytes: seen, rate: 0 };
  const elapsed = stamp - current.at;
  if (elapsed < 400) return current;
  const instant = ((seen - current.bytes) * 1000) / elapsed;
  if (instant < 0) return { at: stamp, bytes: seen, rate: 0 };
  const rate = current.rate > 0 ? current.rate * 0.7 + instant * 0.3 : instant;
  return { at: stamp, bytes: seen, rate };
}

// Verified SHA-256 badge for the update card: the first 8 hex characters of a
// digest, from `sha256:<hex>`, `SHA256:<hex>` or a bare 64-char hex string.
// Anything else gives an empty string so the card keeps its plain text.
function shortDigest(digest) {
  const raw = String(digest == null ? '' : digest).trim().toLowerCase().replace(/^sha256:/, '');
  if (!/^[0-9a-f]{64}$/.test(raw)) return '';
  return raw.slice(0, 8) + '…';
}

module.exports = { parseUpdateFeedUrl, downloadPercent, formatSpeed, formatEta, speedSample, shortDigest };
