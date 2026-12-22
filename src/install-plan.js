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

// cmd.exe does not treat \" as an escape. Inside double quotes &, |, <, >, ^
// and parentheses stay literal, but a %NAME% pair still expands, so each %
// closes the quote, escapes the sign with ^ and reopens the quote.
function quoteCmdArg(value) {
  const text = String(value);
  if (/[\r\n"]/.test(text)) throw new Error('The update path contains invalid characters.');
  if (!text.includes('%')) return `"${text}"`;
  const parts = text.split('%');
  return parts
    .map((part, index) => {
      const quoted = `"${part}"`;
      return index < parts.length - 1 ? `${quoted}^%` : quoted;
    })
    .join('');
}

// /D= takes the rest of the line, spaces included, and NSIS never accepts
// quotes around it. Escape every cmd metacharacter instead so a folder like
// "A&B" cannot split the command or inject a second one.
function escapeCmdUnquoted(value) {
  const text = String(value);
  if (/[\r\n"]/.test(text)) throw new Error('The update path contains invalid characters.');
  return text.replace(/\^/g, '^^').replace(/[&|<>()%]/g, '^$&');
}

function waitAndStartCommand({ target, args = [], delaySeconds = 2 }) {
  if (!target || typeof target !== 'string') throw new Error('The update has no file to start.');
  const count = Math.max(1, Math.min(10, Math.trunc(Number(delaySeconds)) || 2)) + 1;
  const tail = [quoteCmdArg(target), ...args.map((arg) => {
    const text = String(arg);
    return text.startsWith('/D=') ? `/D=${escapeCmdUnquoted(text.slice(3))}` : quoteCmdArg(text);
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
