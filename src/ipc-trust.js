'use strict';

const path = require('node:path');
const { fileURLToPath } = require('node:url');

const RENDERER_ENTRY = path.join(__dirname, '..', 'renderer', 'index.html');

function isTrustedIpcSender(event, mainWindow) {
  if (!event || !event.sender || !event.senderFrame || !mainWindow) return false;
  if (typeof mainWindow.isDestroyed === 'function' && mainWindow.isDestroyed()) return false;

  const contents = mainWindow.webContents;
  if (!contents || event.sender !== contents) return false;
  if (!contents.mainFrame || event.senderFrame !== contents.mainFrame) return false;
  if (typeof event.senderFrame.url !== 'string' || !event.senderFrame.url) return false;

  try {
    const parsed = new URL(event.senderFrame.url);
    if (parsed.protocol !== 'file:' || parsed.search || parsed.hash) return false;
    const actual = path.resolve(fileURLToPath(parsed));
    const expected = path.resolve(RENDERER_ENTRY);
    return process.platform === 'win32'
      ? actual.toLowerCase() === expected.toLowerCase()
      : actual === expected;
  } catch {
    return false;
  }
}

module.exports = { isTrustedIpcSender };
