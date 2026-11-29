'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { isTrustedIpcSender } = require('../src/ipc-trust');

const rendererUrl = pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href;

function makeWindow({ destroyed = false, frameUrl = rendererUrl } = {}) {
  const mainFrame = { url: frameUrl };
  const webContents = { mainFrame };
  return {
    isDestroyed: () => destroyed,
    webContents,
  };
}

function makeEvent(mainWindow, senderFrame = mainWindow.webContents.mainFrame) {
  return {
    sender: mainWindow.webContents,
    senderFrame,
  };
}

test('acepta una llamada del frame principal del renderer local', () => {
  const mainWindow = makeWindow();
  assert.equal(isTrustedIpcSender(makeEvent(mainWindow), mainWindow), true);
});

test('rechaza un subframe aunque comparta la URL del renderer', () => {
  const mainWindow = makeWindow();
  const subframe = { url: rendererUrl };
  assert.equal(isTrustedIpcSender(makeEvent(mainWindow, subframe), mainWindow), false);
});

test('rechaza un webContents que no es la ventana principal', () => {
  const mainWindow = makeWindow();
  const event = {
    sender: {},
    senderFrame: mainWindow.webContents.mainFrame,
  };
  assert.equal(isTrustedIpcSender(event, mainWindow), false);
});

test('rechaza una URL que no sea el archivo local esperado', () => {
  const mainWindow = makeWindow({ frameUrl: 'https://example.com/renderer/index.html' });
  assert.equal(isTrustedIpcSender(makeEvent(mainWindow), mainWindow), false);

  const otherFile = makeWindow({
    frameUrl: pathToFileURL(path.join(__dirname, '..', 'renderer', 'other.html')).href,
  });
  assert.equal(isTrustedIpcSender(makeEvent(otherFile), otherFile), false);
});

test('rechaza una ventana destruida o un evento incompleto', () => {
  const destroyedWindow = makeWindow({ destroyed: true });
  assert.equal(isTrustedIpcSender(makeEvent(destroyedWindow), destroyedWindow), false);
  assert.equal(isTrustedIpcSender(null, makeWindow()), false);
  assert.equal(isTrustedIpcSender({ sender: {}, senderFrame: null }, makeWindow()), false);
});
