'use strict';

// 1.58.0: the update install leaves through one hidden cmd that waits for the
// old app to quit, then starts the setup in the same folder (/D= last and
// unquoted) or the new portable exe with --updated.
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../src/install-plan');

const NUL = '>n' + 'ul';
const B = String.fromCharCode(92);
const w = (...parts) => parts.join(B);

test('portable update restarts the staged exe with --updated after a short delay', () => {
  const out = plan.installPlan({ portable: true, staged: w('C:', 'Temp', 'new.exe'), exe: w('C:', 'Apps', 'Ezuryseth.exe'), exePath: w('C:', 'Apps', 'Ezuryseth.exe') });
  assert.deepEqual(out, { target: w('C:', 'Apps', 'Ezuryseth.exe'), args: ['--updated'], delaySeconds: 2 });
});

test('setup update runs NSIS silent in the folder the app already lives in', () => {
  const dir = w('C:', 'Users', 'me', 'AppData', 'Local', 'Programs', 'Ezuryseth');
  const out = plan.installPlan({ portable: false, staged: w('C:', 'Temp', 'Setup.exe'), exe: '', exePath: w(dir, 'Ezuryseth.exe') });
  assert.equal(out.target, w('C:', 'Temp', 'Setup.exe'));
  assert.deepEqual(out.args, ['/S', '/D=' + dir]);
  assert.equal(out.delaySeconds, 2);
});

test('/D= is last, unquoted, and spaces inside the folder are kept', () => {
  const target = w('C:', 'Temp', 'Setup.exe');
  const dir = w('C:', 'Program Files', 'My App');
  const line = plan.waitAndStartCommand({ target, args: ['/S', '/D=' + dir], delaySeconds: 2 });
  const head = 'ping -n 3 127.0.0.1 ' + NUL + ' & start "" "' + target + '" "/S" /D=' + dir;
  assert.equal(line, head);
  assert.ok(!line.includes('"/D='), 'no quotes around /D=');
  assert.ok(!line.includes('/D="'), 'no quote after /D=');
});

test('cmd metacharacters in the install folder are escaped, not run', () => {
  const target = w('C:', 'Temp', 'Setup.exe');
  const dir = w('C:', 'Users', 'A&B (x) ^ %PATH%', 'AppData', 'Local', 'Programs', 'Ezuryseth');
  const line = plan.waitAndStartCommand({ target, args: ['/S', '/D=' + dir], delaySeconds: 2 });
  const escaped = w('C:', 'Users', 'A^&B ^(x^) ^^ ^%PATH^%', 'AppData', 'Local', 'Programs', 'Ezuryseth');
  assert.ok(line.endsWith('/D=' + escaped), line);
  assert.ok(!line.includes('A&B'), 'the raw & never reaches cmd');
  assert.ok(!line.includes('"/D='), 'no quotes around /D=');
});

test('percent signs in a quoted path are escaped outside the quotes', () => {
  const target = w('C:', 'Users', '100%', 'Setup.exe');
  const line = plan.waitAndStartCommand({ target, delaySeconds: 2 });
  assert.ok(line.includes('"C:\\Users\\100"^%"\\Setup.exe"'), line);
});

test('quotes and line breaks in the update path are refused', () => {
  assert.throws(() => plan.waitAndStartCommand({ target: 'C:\\bad"name.exe' }), /invalid characters/);
  assert.throws(
    () => plan.waitAndStartCommand({ target: 'C:\\a.exe', args: ['/D=C:\\bad"dir'] }),
    /invalid characters/
  );
  assert.throws(
    () => plan.waitAndStartCommand({ target: 'C:\\a.exe', args: ['/D=C:\\bad\ndir'] }),
    /invalid characters/
  );
});

test('delay is bounded and a missing target is refused', () => {
  const exe = w('C:', 'a.exe');
  assert.match(plan.waitAndStartCommand({ target: exe, delaySeconds: 99 }), /^ping -n 11 /);
  assert.match(plan.waitAndStartCommand({ target: exe, delaySeconds: 0 }), /^ping -n [23] /);
  assert.throws(() => plan.waitAndStartCommand({ target: '' }), /no file/);
  assert.throws(() => plan.installPlan({ portable: false, staged: '' }), /not been downloaded/);
  assert.throws(() => plan.installPlan({ portable: true, staged: exe, exe: '' }), /no file/);
});

test('setup plan without an exe path still installs silently', () => {
  const out = plan.installPlan({ portable: false, staged: w('C:', 'Temp', 'Setup.exe'), exe: '', exePath: '' });
  assert.deepEqual(out.args, ['/S']);
});
