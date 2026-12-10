import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

// The packaged check needs a screen. Check that first: on a headless machine
// the gate must skip with a clear line, not fail, and it must not spend a
// minute building an app it cannot open. `xvfb-run -a npm run check` sets
// DISPLAY, so the same command runs the check for real.
if (process.platform === 'linux' && !process.env.DISPLAY) {
  process.stdout.write(
    'skip: no DISPLAY. The packaged check needs a screen. ' +
      'Run "xvfb-run -a npm run check:e2e" on this machine.\n'
  );
  process.exit(0);
}

// The packaged check needs a built app. Build it only when it is missing, so a
// second run costs the test time and not the one-minute package time.
const executable = process.platform === 'win32'
  ? path.join('dist', 'win-unpacked', 'Ezuryseth.exe')
  : path.join('dist', 'linux-unpacked', 'ezuryseth');

if (!existsSync(executable)) {
  process.stdout.write(`No packaged app at ${executable}. Building it first.\n`);
  const icon = spawnSync(process.execPath, ['scripts/make-icon.js'], { stdio: 'inherit' });
  if (icon.status !== 0) process.exit(icon.status ?? 1);
  const build = spawnSync('npx', ['electron-builder', '--dir'], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const result = spawnSync(process.execPath, ['--test', 'test/e2e-packaged.test.js'], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
