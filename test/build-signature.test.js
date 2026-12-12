'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readBuildSignature, summarizeSignature } = require('../src/build-signature');

test('a valid Authenticode signature is signed and trusted', () => {
  const result = summarizeSignature({
    status: 'Valid',
    signer: 'CN=Ezuryseth',
    message: 'Signature verified.',
  }, 'C:\\Apps\\Ezuryseth.exe');
  assert.equal(result.available, true);
  assert.equal(result.signed, true);
  assert.equal(result.trusted, true);
  assert.equal(result.state, 'Signed');
  assert.match(result.detail, /CN=Ezuryseth/);
  assert.equal(result.hash, '');
});

test('keeps the SHA-256 build hash when Windows returns one', () => {
  const digest = 'A'.repeat(64);
  const result = summarizeSignature({ status: 'Valid', hash: digest }, 'C:\\Apps\\Ezuryseth.exe');
  assert.equal(result.hash, digest.toLowerCase());
  const bad = summarizeSignature({ status: 'Valid', hash: 'not-a-hash' });
  assert.equal(bad.hash, '');
});

test('a missing signature is visible and not trusted', () => {
  const result = summarizeSignature({ status: 'NotSigned', message: 'Not signed.' });
  assert.equal(result.signed, false);
  assert.equal(result.trusted, false);
  assert.equal(result.state, 'Unsigned');
  assert.match(result.detail, /SmartScreen/);
});

test('a broken signature is not reported as signed', () => {
  const result = summarizeSignature({ status: 'HashMismatch', message: 'Hash mismatch.' });
  assert.equal(result.signed, false);
  assert.equal(result.state, 'Signature problem');
});

test('a revoked or untrusted signature stays signed but not trusted', () => {
  const result = summarizeSignature({ status: 'NotTrusted', message: 'Certificate is not trusted.' });
  assert.equal(result.signed, true);
  assert.equal(result.trusted, false);
  assert.equal(result.state, 'Signature problem');
});

test('reads the PowerShell result on Windows', async () => {
  let command = '';
  const result = await readBuildSignature({
    platform: 'win32',
    executablePath: 'C:\\Apps\\Ezuryseth.exe',
    execFileImpl: (name, args, _options, callback) => {
      command = name + ' ' + args.join(' ');
      callback(null, JSON.stringify({
        status: 'Valid', signer: 'CN=Ezuryseth', message: 'ok', hash: 'b'.repeat(64),
      }));
    },
  });
  assert.equal(result.signed, true);
  assert.equal(result.trusted, true);
  assert.match(command, /Get-AuthenticodeSignature/);
  assert.match(command, /Get-FileHash/);
  assert.match(command, /Ezuryseth\.exe/);
});

test('a PowerShell error gives an unavailable card, not a false signature', async () => {
  const result = await readBuildSignature({
    platform: 'win32',
    executablePath: 'C:\\Apps\\Ezuryseth.exe',
    execFileImpl: (_name, _args, _options, callback) => callback(new Error('blocked')),
  });
  assert.equal(result.available, false);
  assert.equal(result.signed, false);
  assert.match(result.detail, /did not return/);
});

test('a non-Windows host does not run PowerShell', async () => {
  let ran = false;
  const result = await readBuildSignature({
    platform: 'linux',
    execFileImpl: () => { ran = true; },
  });
  assert.equal(ran, false);
  assert.equal(result.available, false);
  assert.match(result.detail, /Windows/);
});
