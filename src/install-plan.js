'use strict';

const path = require('node:path');

// An update install used to start the installer while the old app was still
// quitting. The installer then saw the old process, and on the setup path the
// new app hit the single-instance lock and exited. The install now leaves
// through one hidden cmd that waits a couple of seconds, then starts the
// installer (or the new portable exe) with no console on screen.

function installDirFor(exePath, portable) {
  if (portable || !exePath) return '';
  const dir = path.win32.dirname(String(exePath));
  return dir && dir !== '.' ? dir : '';
}

// NSIS silent setup: /S installs over the old copy; /D= keeps the folder the
// app already lives in. NSIS wants /D last and without quotes.
function installerArgs(installDir) {
  const args = ['/S'];
  if (installDir) args.push(`/D=${installDir}`);
  return args;
}

function waitAndStartCommand({ target, args = [], delaySeconds = 2 }) {
  if (!target || typeof target !== 'string') throw new Error('The update has no file to start.');
  const count = Math.max(1, Math.min(10, Math.trunc(Number(delaySeconds)) || 2)) + 1;
  const tail = [JSON.stringify(String(target)), ...args.map((arg) => {
    const text = String(arg);
    // /D= takes the rest of the line, spaces included, and never quotes.
    return text.startsWith('/D=') ? text : JSON.stringify(text);
  })].join(' ');
  return `ping -n ${count} 127.0.0.1 >nul & start "" ${tail}`;
}

function installPlan({ portable, staged, exe, exePath }) {
  if (!staged) throw new Error('The update has not been downloaded yet.');
  if (portable) {
    if (!exe) throw new Error('The portable update has no file.');
    return { target: exe, args: ['--updated'], delaySeconds: 2 };
  }
  const installDir = installDirFor(exePath, false);
  return { target: staged, args: installerArgs(installDir), delaySeconds: 2 };
}

module.exports = {
  installDirFor,
  installPlan,
  installerArgs,
  waitAndStartCommand,
};
