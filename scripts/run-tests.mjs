import { readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

const tests = readdirSync('test')
  .filter((name) => name.endsWith('.test.js')
    && !name.endsWith('.browser.test.js')
    && name !== 'e2e-packaged.test.js')
  .sort()
  .map((name) => path.join('test', name));

const args = ['--test'];
if (process.argv.includes('--coverage')) {
  args.push(
    '--experimental-test-coverage',
    // main.js is the Electron entry point: it opens the window and wires every
    // handler. The handler test starts it in a child process. Keep the unit
    // thresholds on the modules the unit suite can own.
    '--test-coverage-exclude=main.js',
    '--test-coverage-lines=84',
    '--test-coverage-branches=74',
    '--test-coverage-functions=88'
  );
}
const result = spawnSync(process.execPath, [...args, ...tests], { stdio: 'inherit' });
process.exit(result.status ?? 1);
