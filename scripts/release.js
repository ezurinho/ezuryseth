'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseUpdateFeedUrl } = require('../src/update-feed');
const { verifyReleaseArtifacts } = require('./verify-release');

const feedUrl = process.env.FPSBOOSTER_UPDATE_URL;
const certificate = process.env.WIN_CSC_LINK || process.env.CSC_LINK;
const certificatePassword = process.env.WIN_CSC_KEY_PASSWORD || process.env.CSC_KEY_PASSWORD;

function fail(message) {
  console.error(`\n[release] ${message}\n`);
  process.exit(1);
}

if (!feedUrl) {
  fail(
    'Missing FPSBOOSTER_UPDATE_URL. Example:\n' +
      '  FPSBOOSTER_UPDATE_URL=https://updates.example.com/ezuryseth npm run dist:release'
  );
}

let normalizedFeed;
try {
  normalizedFeed = parseUpdateFeedUrl(feedUrl);
} catch (error) {
  fail(error.message);
}

if (!certificate) {
  fail(
    'Missing the signing certificate. Set WIN_CSC_LINK (or CSC_LINK) to a .pfx/.p12 or a URL to the certificate.'
  );
}
if (!certificatePassword) {
  fail('Missing WIN_CSC_KEY_PASSWORD (or CSC_KEY_PASSWORD) to unlock the certificate.');
}
if (/^http:\/\//i.test(certificate)) {
  fail('The certificate URL must use HTTPS.');
}
if (!/^https?:\/\//i.test(certificate) && !/^[A-Za-z0-9+/=\r\n]+$/.test(certificate)) {
  const certificatePath = path.resolve(certificate);
  if (!fs.existsSync(certificatePath)) {
    fail(`Certificate not found: ${certificatePath}`);
  }
}

if (process.argv.includes('--check')) {
  console.log(`[release] Configuration is valid. Channel: ${normalizedFeed}`);
  process.exit(0);
}

const builderCli = path.join(
  process.cwd(),
  'node_modules',
  'electron-builder',
  'out',
  'cli',
  'cli.js'
);
if (!fs.existsSync(builderCli)) {
  fail('electron-builder not found. Run npm install.');
}

const args = [
  builderCli,
  '--win',
  '--publish',
  'never',
  '-c.publish.provider=generic',
  `-c.publish.url=${normalizedFeed}`,
  '-c.win.forceCodeSigning=true',
  '-c.win.verifyUpdateCodeSignature=true',
];

console.log(`[release] Building signed artifacts for ${normalizedFeed}`);
const result = spawnSync(process.execPath, args, {
  cwd: process.cwd(),
  env: process.env,
  stdio: 'inherit',
});

if (result.error) fail(result.error.message);
if (result.status !== 0) fail('electron-builder could not produce the signed release.');

console.log('[release] Build complete. Verifying signature and feed metadata...');
try {
  const verified = verifyReleaseArtifacts({ feedUrl: normalizedFeed });
  console.log(`[release] Authenticode signature valid: ${verified.installer}`);
  console.log(`[release] latest.yml matches the installer (${verified.size} bytes).`);
  console.log(`[release] Feed configured: ${verified.feedUrl}`);
  console.log(
    `[release] Upload in this order: ${verified.blockmap}, ${verified.installer}, latest.yml.`
  );
} catch (error) {
  fail(`Release verification failed: ${error.message}`);
}
