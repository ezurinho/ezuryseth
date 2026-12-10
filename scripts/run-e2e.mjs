import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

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

// The tests read the display. On a machine without one, run them under xvfb-run.
if (process.platform === 'linux' && !process.env.DISPLAY) {
  process.stderr.write('No DISPLAY. Run this under xvfb-run, for example: xvfb-run -a npm run check:e2e\n');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', 'test/e2e-packaged.test.js'], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
