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
    'Falta FPSBOOSTER_UPDATE_URL. Ejemplo:\n' +
      '  FPSBOOSTER_UPDATE_URL=https://updates.tudominio.com/ezuryseth npm run dist:release'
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
    'Falta el certificado de firma. Define WIN_CSC_LINK (o CSC_LINK) con un .pfx/.p12 o una URL al certificado.'
  );
}
if (!certificatePassword) {
  fail('Falta WIN_CSC_KEY_PASSWORD (o CSC_KEY_PASSWORD) para desbloquear el certificado.');
}
if (/^http:\/\//i.test(certificate)) {
  fail('La URL del certificado debe usar HTTPS.');
}
if (!/^https?:\/\//i.test(certificate) && !/^[A-Za-z0-9+/=\r\n]+$/.test(certificate)) {
  const certificatePath = path.resolve(certificate);
  if (!fs.existsSync(certificatePath)) {
    fail(`No se encontró el certificado: ${certificatePath}`);
  }
}

if (process.argv.includes('--check')) {
  console.log(`[release] Configuración válida. Canal: ${normalizedFeed}`);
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
  fail('No se encontró electron-builder. Ejecuta npm install.');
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

console.log(`[release] Compilando artefactos firmados para ${normalizedFeed}`);
const result = spawnSync(process.execPath, args, {
  cwd: process.cwd(),
  env: process.env,
  stdio: 'inherit',
});

if (result.error) fail(result.error.message);
if (result.status !== 0) fail('electron-builder no pudo generar el release firmado.');

console.log('[release] Build completado. Verificando firma y metadatos del feed…');
try {
  const verified = verifyReleaseArtifacts({ feedUrl: normalizedFeed });
  console.log(`[release] Firma Authenticode válida: ${verified.installer}`);
  console.log(`[release] latest.yml coincide con el instalador (${verified.size} bytes).`);
  console.log(`[release] Feed configurado: ${verified.feedUrl}`);
  console.log(
    `[release] Sube en este orden: ${verified.blockmap}, ${verified.installer}, latest.yml.`
  );
} catch (error) {
  fail(`La verificación del release falló: ${error.message}`);
}
