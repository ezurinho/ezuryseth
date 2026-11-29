'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');
const { parseUpdateFeedUrl } = require('../src/update-feed');

function sha512(filePath) {
  return crypto.createHash('sha512').update(fs.readFileSync(filePath)).digest('base64');
}

function readYaml(filePath) {
  try {
    const value = yaml.load(fs.readFileSync(filePath, 'utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('not an object');
    }
    return value;
  } catch (error) {
    throw new Error(`${path.basename(filePath)} is not valid YAML: ${error.message}`);
  }
}

function requiredFile(filePath, label) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`Missing ${label}: ${filePath}`);
  }
  return fs.statSync(filePath);
}

function publisherNames(value) {
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => String(item || '').trim()).filter(Boolean);
}

function verifyAuthenticode() {
  const script = path.join(__dirname, 'verify-signature.js');
  const result = spawnSync(process.execPath, [script, '--strict'], {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
  if (result.error) {
    throw new Error(`Could not run signature verification: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error('Authenticode verification failed (--strict). The release must not be published.');
  }
}

function verifyReleaseArtifacts({
  distDir = path.join(process.cwd(), 'dist'),
  version = require('../package.json').version,
  feedUrl = process.env.FPSBOOSTER_UPDATE_URL,
  signatureCheck,
} = {}) {
  const appVersion = String(version);
  const setupName = `Ezuryseth-Setup-${appVersion}.exe`;
  const portableName = `Ezuryseth-Portable-${appVersion}.exe`;
  const setupPath = path.join(distDir, setupName);
  const blockmapPath = `${setupPath}.blockmap`;
  const portablePath = path.join(distDir, portableName);
  const latestPath = path.join(distDir, 'latest.yml');
  const appUpdatePath = path.join(distDir, 'win-unpacked', 'resources', 'app-update.yml');

  const setupInfo = requiredFile(setupPath, 'NSIS installer');
  requiredFile(blockmapPath, 'installer blockmap');
  requiredFile(portablePath, 'portable executable');
  requiredFile(latestPath, 'latest.yml');
  requiredFile(appUpdatePath, 'embedded app-update.yml');

  const latest = readYaml(latestPath);
  if (String(latest.version || '') !== appVersion) {
    throw new Error(`latest.yml version ${latest.version || '(missing)'} does not match ${appVersion}.`);
  }

  const entries = Array.isArray(latest.files) ? latest.files : [];
  const entry = entries.find((item) => item && String(item.url || '') === setupName) || entries[0];
  if (!entry) throw new Error('latest.yml has no installer entry.');
  if (String(entry.url || '') !== setupName) {
    throw new Error(`latest.yml points to ${entry.url}, expected ${setupName}.`);
  }
  if (String(latest.path || setupName) !== setupName) {
    throw new Error(`latest.yml path is ${latest.path}, expected ${setupName}.`);
  }

  const installerHash = sha512(setupPath);
  if (!latest.sha512 || !entry.sha512) {
    throw new Error('latest.yml must include sha512 for the installer.');
  }
  if (String(latest.sha512) !== installerHash || String(entry.sha512) !== installerHash) {
    throw new Error('latest.yml sha512 does not match the signed installer.');
  }
  if (entry.size != null && Number(entry.size) !== setupInfo.size) {
    throw new Error('latest.yml size does not match the signed installer.');
  }

  const appUpdate = readYaml(appUpdatePath);
  if (appUpdate.provider !== 'generic') {
    throw new Error(`app-update.yml provider is ${appUpdate.provider || '(missing)'}, expected generic.`);
  }
  if (!appUpdate.url) throw new Error('app-update.yml has no feed URL.');

  const embeddedFeed = parseUpdateFeedUrl(String(appUpdate.url));
  const expectedFeed = feedUrl ? parseUpdateFeedUrl(String(feedUrl)) : embeddedFeed;
  if (embeddedFeed !== expectedFeed) {
    throw new Error(`app-update.yml feed ${embeddedFeed} does not match ${expectedFeed}.`);
  }

  const publishers = publisherNames(appUpdate.publisherName);
  if (!publishers.length) {
    throw new Error(
      'app-update.yml has no publisherName; update signature verification would be incomplete.'
    );
  }

  if (signatureCheck) {
    if (signatureCheck() === false) throw new Error('Authenticode verification failed.');
  } else {
    verifyAuthenticode();
  }

  return {
    version: appVersion,
    installer: setupName,
    portable: portableName,
    blockmap: path.basename(blockmapPath),
    latestYml: latestPath,
    feedUrl: embeddedFeed,
    publisherName: publishers[0],
    size: setupInfo.size,
  };
}

function main() {
  try {
    const result = verifyReleaseArtifacts();
    console.error('[release] Authenticode signatures are valid.');
    console.error(`[release] latest.yml matches ${result.installer} (${result.size} bytes).`);
    console.error(`[release] Feed: ${result.feedUrl}`);
    console.error(`[release] Upload order: ${result.blockmap}, ${result.installer}, latest.yml.`);
  } catch (error) {
    console.error(`[release] ${error.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { sha512, verifyAuthenticode, verifyReleaseArtifacts };
