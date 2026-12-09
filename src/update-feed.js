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

module.exports = { parseUpdateFeedUrl, downloadPercent };
