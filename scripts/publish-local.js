'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const packageVersion = require('../package.json').version;
const APP_NAME = 'Ezuryseth';
const FOLDER_NAME = 'ezuryseth';
const EXE_NAME = `${APP_NAME}.exe`;
const ROOT = path.join(__dirname, '..');

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const descriptor = fs.openSync(file, 'r');
  const buffer = Buffer.allocUnsafe(1024 * 1024);

  try {
    let read = 0;
    while ((read = fs.readSync(descriptor, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(descriptor);
  }

  return hash.digest('hex');
}

function resolveDownloadsDir() {
  return path.join(os.homedir(), 'Downloads');
}

function isLockedError(error) {
  return error && ['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(error.code);
}

function sleepSync(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function renameWithRetry(from, to, attempts = 8, delayMs = 250) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      lastError = error;
      if (!isLockedError(error) || attempt === attempts - 1) throw error;
      sleepSync(delayMs);
    }
  }
  throw lastError;
}

function publishLocal(options = {}) {
  const version = options.version || packageVersion;
  const source = path.resolve(options.source || path.join(ROOT, 'dist', 'win-unpacked'));
  const downloadsDir = path.resolve(
    options.downloadsDir || process.env.FPSBOOSTER_DOWNLOADS_DIR || resolveDownloadsDir()
  );
  const targetDir = path.join(downloadsDir, FOLDER_NAME);
  const destination = path.join(targetDir, EXE_NAME);
  const log = options.logger || ((message) => console.log(`[local] ${message}`));
  const explicitDownloads =
    Boolean(options.downloadsDir) || Boolean(process.env.FPSBOOSTER_DOWNLOADS_DIR);

  // Un runner no tiene instalacion local: escribir en su carpeta Downloads solo
  // puede fallar (el smoke test deja el exe tomado) y a nadie le sirve. Quien
  // quiera publicar en CI tiene que decir donde.
  if (process.env.CI && !explicitDownloads) {
    log('CI: skipping the local install.');
    return { skipped: true, reason: 'ci' };
  }

  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
    throw new Error(`Unpacked build not found: ${source}. Run "npm run pack" first.`);
  }

  const sourceExe = path.join(source, EXE_NAME);
  if (!fs.existsSync(sourceExe) || !fs.statSync(sourceExe).isFile()) {
    throw new Error(`The packaged executable is missing from ${source}.`);
  }

  const sourceStat = fs.statSync(sourceExe);
  if (!sourceStat.size) throw new Error(`The packaged executable is empty: ${sourceExe}`);

  const sourceHash = sha256File(sourceExe);
  const stamp = `${process.pid}-${Date.now()}`;
  const stagingDir = path.join(downloadsDir, `.fps-boost-staging-${stamp}`);
  const backupDir = path.join(downloadsDir, `.fps-boost-previous-${stamp}`);
  let movedPrevious = false;

  fs.mkdirSync(downloadsDir, { recursive: true });

  try {
    fs.cpSync(source, stagingDir, { recursive: true, force: true });

    const copiedExe = path.join(stagingDir, EXE_NAME);
    const copiedHash = sha256File(copiedExe);
    if (copiedHash !== sourceHash) {
      throw new Error(`Copy verification failed: ${copiedExe} does not match the source hash.`);
    }

    fs.writeFileSync(path.join(stagingDir, 'version.txt'), `${version}\n`);
    fs.writeFileSync(path.join(stagingDir, 'SHA256.txt'), `${sourceHash}  ${EXE_NAME}\n`);
    fs.writeFileSync(
      path.join(stagingDir, 'build-info.json'),
      `${JSON.stringify(
        {
          product: APP_NAME,
          version,
          format: 'unpacked',
          file: EXE_NAME,
          size: sourceStat.size,
          sha256: sourceHash,
          copiedAt: new Date().toISOString(),
          source,
        },
        null,
        2
      )}\n`
    );

    if (options.runSmoke !== false) {
      log('Running the packaged smoke test before replacing the local copy...');
      const smoke = spawnSync(path.join(stagingDir, EXE_NAME), ['--smoke-test'], {
        cwd: stagingDir,
        stdio: 'inherit',
        timeout: 120000,
        windowsHide: true,
      });

      if (smoke.error) {
        throw new Error(`The local copy could not be smoke-tested: ${smoke.error.message}`);
      }
      if (smoke.status !== 0) {
        throw new Error(`The local copy smoke test failed with exit code ${smoke.status}.`);
      }
      log('Packaged smoke test passed.');
    }

    if (fs.existsSync(targetDir)) {
      renameWithRetry(targetDir, backupDir);
      movedPrevious = true;
    }

    try {
      renameWithRetry(stagingDir, targetDir);
    } catch (error) {
      if (movedPrevious && !fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
        renameWithRetry(backupDir, targetDir);
        movedPrevious = false;
      }
      throw error;
    }

    if (movedPrevious && fs.existsSync(backupDir)) {
      try {
        fs.rmSync(backupDir, { recursive: true, force: true });
      } catch (error) {
        log(`Previous copy left at ${backupDir}: ${error.message}`);
      }
    }

    log(`Published ${APP_NAME} ${version} to ${destination}`);
    return {
      destination,
      version,
      format: 'unpacked',
      sha256: sourceHash,
      size: sourceStat.size,
      source,
    };
  } catch (error) {
    try {
      if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // Leave the staging folder for manual cleanup if Windows still holds it.
    }

    try {
      if (movedPrevious && !fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
        renameWithRetry(backupDir, targetDir);
        movedPrevious = false;
      }
    } catch {
      // The original copy may be locked; report the original failure below.
    }

    if (isLockedError(error)) {
      throw new Error(
        `Could not replace ${targetDir}. Close Ezuryseth if it is running, then try again.`
      );
    }
    throw error;
  }
}

if (require.main === module) {
  try {
    publishLocal({ runSmoke: process.env.FPSBOOSTER_SKIP_LOCAL_SMOKE !== '1' });
  } catch (error) {
    console.error(`[local] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  EXE_NAME,
  FOLDER_NAME,
  publishLocal,
  resolveDownloadsDir,
  sha256File,
};
