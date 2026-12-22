'use strict';

// A downloaded update is worth keeping across a restart. The record names the
// file and the digest; a hand-edited record must not point the installer at
// any other executable.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const stagedUpdate = require('../src/update-state');

const DIGEST = 'a'.repeat(64);

function record(patch = {}) {
  return {
    version: '1.38.46',
    digest: DIGEST,
    portable: false,
    name: 'Ezuryseth-Setup-1.38.46.exe',
    ...patch,
  };
}

test('accepts the setup and portable names the release build makes', () => {
  assert.equal(stagedUpdate.isValidStagedUpdate(record()), true);
  assert.equal(stagedUpdate.stagedName('1.38.46', false), 'Ezuryseth-Setup-1.38.46.exe');
  assert.equal(
    stagedUpdate.isValidStagedUpdate(record({
      portable: true,
      name: 'Ezuryseth-Portable-1.38.46.exe',
    })),
    true
  );
  assert.equal(stagedUpdate.stagedName('1.38.46', true), 'Ezuryseth-Portable-1.38.46.exe');
});

test('rejects a name from another version, another folder or another type', () => {
  assert.equal(stagedUpdate.isValidStagedUpdate(record({
    name: 'Ezuryseth-Setup-1.38.45.exe',
  })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({
    name: '../Ezuryseth-Setup-1.38.46.exe',
  })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({
    version: '1.38.46',
    name: 'Ezuryseth-Portable-1.38.46.exe',
  })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({
    digest: 'not-a-digest',
  })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(null), false);
});

test('resolves the file next to the portable exe or in the temp folder', () => {
  const temp = path.join(os.tmpdir(), 'ezuryseth-updates');
  assert.equal(
    stagedUpdate.stagedUpdatePath(record(), { tempDirectory: temp }),
    path.join(temp, 'Ezuryseth-Setup-1.38.46.exe')
  );
  assert.equal(
    stagedUpdate.stagedUpdatePath(record({
      portable: true,
      name: 'Ezuryseth-Portable-1.38.46.exe',
    }), { portableExe: 'C:\\Apps\\Ezuryseth.exe' }),
    'C:\\Apps\\Ezuryseth.exe.new'
  );
  assert.equal(
    stagedUpdate.stagedUpdatePath(record({ portable: true, name: 'Ezuryseth-Portable-1.38.46.exe' }), {}),
    null,
    'a portable record without the exe path is not usable'
  );
  assert.equal(stagedUpdate.stagedUpdatePath(record(), {}), null);
});

test('writes and reads a record, and a torn or corrupt file reads as null', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-update-state-'));
  try {
    const file = path.join(folder, 'update-state.json');
    assert.equal(stagedUpdate.readStagedUpdate(file), null);

    stagedUpdate.writeStagedUpdate(file, record());
    assert.deepEqual(stagedUpdate.readStagedUpdate(file), record());
    assert.equal(fs.existsSync(`${file}.tmp`), false);

    fs.writeFileSync(file, '{"version":', 'utf8');
    assert.equal(stagedUpdate.readStagedUpdate(file), null);

    fs.writeFileSync(file, JSON.stringify(record({ digest: 'b'.repeat(63) })), 'utf8');
    assert.equal(stagedUpdate.readStagedUpdate(file), null);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('a failed write keeps the previous record and leaves no temporary file', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-update-state-'));
  try {
    const file = path.join(folder, 'update-state.json');
    stagedUpdate.writeStagedUpdate(file, record());
    const before = fs.readFileSync(file, 'utf8');

    const realWrite = fs.writeFileSync;
    fs.writeFileSync = (target, ..._rest) => {
      realWrite(target, '{"version":', 'utf8');
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    };
    try {
      assert.throws(() => stagedUpdate.writeStagedUpdate(file, record({ version: '1.38.47' })));
    } finally {
      fs.writeFileSync = realWrite;
    }

    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('clearing a missing record is not an error', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-update-state-'));
  try {
    assert.equal(stagedUpdate.clearStagedUpdate(path.join(folder, 'missing.json')), true);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('accepts an optional byte count and rejects a bad one', () => {
  assert.equal(stagedUpdate.isValidStagedUpdate(record({ bytes: 1234 })), true);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({ bytes: 0 })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({ bytes: -1 })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({ bytes: 1.5 })), false);
  assert.equal(stagedUpdate.isValidStagedUpdate(record({ bytes: '12' })), false);
});

test('writes and reads the optional byte count', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-update-state-'));
  try {
    const file = path.join(folder, 'update-state.json');
    stagedUpdate.writeStagedUpdate(file, record({ bytes: 42 }));
    assert.deepEqual(stagedUpdate.readStagedUpdate(file), record({ bytes: 42 }));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
