'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const gate = path.join(root, 'tools', 'check-english.js');

function runGate(folder) {
  return spawnSync(process.execPath, [gate, '--root', folder], { encoding: 'utf8' });
}

test('the gate reads the docs folder and the workflows, not only the three files', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-english-'));
  fs.mkdirSync(path.join(folder, '.github', 'workflows'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'README.md'), '# App\n\nA short English page.\n');
  fs.writeFileSync(path.join(folder, 'docs', 'audit.md'), '# Audit\n\nThe pass applies 70 values on Windows 11.\n');
  fs.writeFileSync(
    path.join(folder, '.github', 'workflows', 'ci.yml'),
    'name: CI\n\non: push\n\njobs:\n  test:\n    # Cada job lleva un timeout.\n    runs-on: ubuntu-latest\n'
  );

  const clean = runGate(folder);
  assert.equal(clean.status, 1, clean.stdout + clean.stderr);
  assert.match(clean.stderr, /ci\.yml:7: Spanish/);

  fs.writeFileSync(path.join(folder, 'docs', 'audit.md'), '# Auditoría\n\nEl pase aplica 70 valores.\n');
  const spanish = runGate(folder);
  assert.equal(spanish.status, 1, spanish.stderr);
  assert.match(spanish.stderr, /docs[\\/]audit\.md:1: Spanish accented text/);

  fs.rmSync(folder, { recursive: true, force: true });
});

test('the gate reads Spanish test names and test comments', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-test-english-'));
  fs.mkdirSync(path.join(folder, 'test'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'README.md'), '# App\n');
  fs.writeFileSync(
    path.join(folder, 'test', 'sample.test.js'),
    "// Comprueba el resultado.\ntest('guarda el valor', () => {});\n"
  );

  const result = runGate(folder);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /sample\.test\.js:1: Spanish test comment/);
  assert.match(result.stderr, /sample\.test\.js:2: Spanish test title/);

  fs.rmSync(folder, { recursive: true, force: true });
});

test('the repository copy is English everywhere the gate reads', () => {
  const result = runGate(root);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /English copy check: \d+ file\(s\) clean/);
});
