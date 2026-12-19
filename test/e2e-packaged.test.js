'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const test = require('node:test');

const packageInfo = require('../package.json');
const { readPackagedVersion, packagedAsarPath } = require('../scripts/packaged-version');

const ROOT = path.join(__dirname, '..');
const LOCAL_COPY = path.join(os.homedir(), 'Downloads', 'ezuryseth', 'Ezuryseth.exe');
const UNPACKED_COPY = path.join(ROOT, 'dist', 'win-unpacked', 'Ezuryseth.exe');
const LINUX_COPY = path.join(ROOT, 'dist', 'linux-unpacked', 'ezuryseth');
const VERSION = `v${packageInfo.version}`;
const CDP_TIMEOUT_MS = Number(process.env.E2E_CDP_TIMEOUT_MS) || 60000;

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// The packaged check needs a screen. On a headless Linux box the whole file
// skips with a message, so the gate can run on every machine. The skip names
// the screen, not the app, so a reader does not think the package is broken.
const NO_DISPLAY = process.platform === 'linux' && !process.env.DISPLAY
  ? 'no DISPLAY: the packaged check needs a screen (run it under xvfb-run)'
  : false;
const SKIP_WINDOWS = NO_DISPLAY || (process.platform !== 'win32' && 'this check needs Windows');
const SKIP_LINUX = NO_DISPLAY || (process.platform !== 'linux' && 'this check needs Linux');

function resolveExecutable() {
  const candidates = [
    process.env.EZURYSETH_E2E_EXE,
    process.env.FPSBOOSTER_E2E_EXE,
    LOCAL_COPY,
    UNPACKED_COPY,
    LINUX_COPY,
  ].filter(Boolean);
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executable) {
    throw new Error(
      `No packaged executable found. Run "npm run pack" first or set FPSBOOSTER_E2E_EXE.\nTried:\n${candidates.join('\n')}`
    );
  }
  return path.resolve(executable);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitForTarget(port, child, output) {
  const deadline = Date.now() + 30000;
  let lastError = null;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `The packaged app exited before exposing CDP (code ${child.exitCode}).\n${output()}`
      );
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === 'page');
        if (page?.webSocketDebuggerUrl) return page;
      }
    } catch (error) {
      lastError = error;
    }
    await delay(300);
  }

  throw new Error(
    `Timed out waiting for the packaged app CDP endpoint on port ${port}.${
      lastError ? ` ${lastError.message}` : ''
    }\n${output()}`
  );
}

async function waitFor(check, { timeout = 30000, interval = 250, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let lastError = null;

  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(interval);
  }

  throw new Error(`Timed out waiting for ${label}.${lastError ? ` ${lastError.message}` : ''}`);
}

async function waitForExit(child, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (child.exitCode === null && Date.now() < deadline) await delay(200);
  return child.exitCode !== null;
}

function terminate(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return;
  }
  // Electron helper processes go away with the main process.
  try {
    child.kill('SIGTERM');
  } catch {
    // The app may already have exited.
  }
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.events = [];

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
        return;
      }
      this.events.push(message);
    });

    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('The packaged app closed the CDP connection.'));
      }
      this.pending.clear();
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out opening the CDP socket.')), 10000);
      socket.addEventListener(
        'open',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      socket.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new Error('The CDP socket could not be opened.'));
        },
        { once: true }
      );
    });
    return new CdpClient(socket);
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timed out: ${method}`));
      }, CDP_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      const exception = result.exceptionDetails.exception?.description;
      throw new Error(exception || result.exceptionDetails.text || 'Renderer evaluation failed.');
    }
    return result.result.value;
  }

  close() {
    try {
      this.socket.close();
    } catch {
      // The app may already have closed the socket.
    }
  }
}

function simpleLayoutExpression() {
  return `(() => {
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, left: box.left, top: box.top, right: box.right, bottom: box.bottom };
    };
    const action = document.querySelector('#optimizePcBtn');
    const card = document.querySelector('#quickCard');
    const primary = document.querySelector('#simplePrimary');
    const advanced = document.querySelector('#advancedPanel');
    const performanceCard = document.querySelector('#performanceCard');
    const bottleneck = document.querySelector('#bottleneckStrip');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1 || document.body.scrollWidth > innerWidth + 1,
      primary: rect(primary),
      card: rect(card),
      action: {
        rect: rect(action),
        visible: Boolean(action && action.offsetParent !== null),
        disabled: Boolean(action?.disabled),
        label: action?.querySelector('strong')?.textContent?.trim() || '',
        detail: action?.querySelector('small')?.textContent?.trim() || ''
      },
      ctaHidden: (() => {
        const cta = document.querySelector('#optimizeBtn');
        return !cta || cta.offsetParent === null;
      })(),
      visibleLegacySections: [...document.querySelectorAll('.legacy')].filter((element) => element.offsetParent !== null).length,
      advancedOpen: Boolean(advanced?.open),
      performance: {
        card: rect(performanceCard),
        state: performanceCard?.dataset.state || '',
        categories: document.querySelectorAll('.score-category').length
      },
      bottleneck: {
        rect: rect(bottleneck),
        visible: Boolean(bottleneck && bottleneck.offsetParent !== null),
        state: bottleneck?.dataset.state || ''
      }
    };
  })()`;
}

function assertSimpleLayout(layout) {
  assert.equal(layout.horizontalOverflow, false, 'horizontal overflow');
  assert.ok(layout.primary.width > 0, 'primary section has no width');
  assert.ok(layout.primary.right <= layout.viewport.width + 1, 'primary section overflows the viewport');
  assert.ok(layout.card.width > 0, 'optimization card is missing');
  assert.ok(layout.card.right <= layout.viewport.width + 1, 'optimization card overflows the viewport');
  assert.equal(layout.action.visible, true, 'the single action is not visible');
  assert.equal(layout.action.disabled, false, 'the single action is disabled');
  assert.match(layout.action.label, /optimize pc/i);
  assert.match(layout.action.detail, /Windows/i);
  assert.match(layout.action.detail, /RAM/i);
  assert.equal(layout.ctaHidden, true, 'the old CTA is visible');
  assert.equal(layout.visibleLegacySections, 0, 'a legacy dashboard section is visible');
  assert.equal(layout.performance.state, 'ready', 'the PC score is not ready');
  assert.ok(layout.performance.card.width > 0, 'the PC score card is missing');
  assert.equal(layout.performance.categories, 5, 'the PC score categories are missing');
  assert.equal(layout.bottleneck.visible, true, 'the live bottleneck strip is missing');
  assert.ok(layout.bottleneck.rect.width > 0, 'the live bottleneck strip has no width');
}

async function launch(executable, { hidden = false } = {}) {
  const port = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-e2e-'));
  const args = [
    `--remote-debugging-port=${port}`,
    hidden ? '--minimized' : '--test-offscreen',
    `--user-data-dir=${userDataDir}`,
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const child = spawn(
    executable,
    args,
    {
      cwd: path.dirname(executable),
      env: { ...process.env, FPSBOOSTER_DISABLE_UPDATES: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: false,
    }
  );

  let output = '';
  const collect = (chunk) => {
    output = `${output}${chunk.toString()}`.slice(-8000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  const target = await waitForTarget(port, child, () => output);
  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');

  return {
    child,
    client,
    target,
    output: () => output,
    cleanup: async () => {
      client.close();
      terminate(child);
      if (!(await waitForExit(child, 5000))) {
        try {
          child.kill('SIGKILL');
        } catch {
          // The process is already gone.
        }
      }
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      } catch {
        // Chromium may still be releasing the temporary profile.
      }
    },
  };
}

test('the packaged app shows the general optimizer without game profiles',
  { skip: SKIP_WINDOWS, timeout: 240000 },
  async () => {
    const executable = resolveExecutable();
    // The artifact and the source must agree before the window is read: a build
    // made before a version bump would open and show the old number.
    assert.equal(
      readPackagedVersion(packagedAsarPath('win32')),
      packageInfo.version,
      'the packaged build carries another version than package.json'
    );
    const app = await launch(executable);
    const { client } = app;

    try {
      assert.match(app.target.url, /app\.asar\/renderer\/index\.html$/);

      await waitFor(
        () =>
          client
            .evaluate(`(() => ({
              ready: document.readyState,
              version: document.querySelector('#appVersion')?.textContent?.trim() || '',
              action: document.querySelector('#quickActionTitle')?.textContent?.trim() || '',
              score: document.querySelector('#performanceCard')?.dataset.state || ''
            }))()`)
            .then(
              (view) =>
                view.ready === 'complete' &&
                view.version === VERSION &&
                view.action === 'optimize pc' &&
                view.score === 'ready'
            ),
        { label: 'the general optimizer', timeout: 40000 }
      );

      const layout = await client.evaluate(simpleLayoutExpression());
      assertSimpleLayout(layout);

      const removed = await client.evaluate(`(() => ({
        modeSwitch: Boolean(document.querySelector('#modeSwitch')),
        maxGamer: Boolean(document.querySelector('#maxGamerBtn')),
        gameBoost: Boolean(document.querySelector('#gameBoostBtn')),
        pauseBackground: Boolean(document.querySelector('#pauseBackgroundBtn')),
        backgroundControl: Boolean(document.querySelector('#startInBackground')),
        bodyMode: document.body.dataset.mode || ''
      }))()`);
      assert.equal(removed.modeSwitch, false, 'the mode switch is still present');
      assert.equal(removed.maxGamer, false, 'the old full-pass button is still present');
      assert.equal(removed.gameBoost, false, 'the game boost button is still present');
      assert.equal(removed.pauseBackground, false, 'the background pause control is still present');
      assert.equal(removed.backgroundControl, false, 'the old background-start control is still present');
      assert.equal(removed.bodyMode, '', 'the renderer still exposes a game mode');

      const copy = await client.evaluate(
        `[document.querySelector('#quickCard')?.innerText, document.querySelector('#performanceCard')?.innerText].join(' ')`
      );
      assert.doesNotMatch(copy, /\b(game|gaming|fps|anti-cheat)\b/i);

      await client.evaluate(`document.querySelector('#optimizePcBtn').click(); true`);
      await waitFor(
        () => client.evaluate(`Boolean(document.querySelector('#quickDialog')?.open)`),
        { label: 'the full optimization confirmation', timeout: 10000 }
      );
      const fullDialog = await client.evaluate(`(() => ({
        title: document.querySelector('#quickDialogTitle')?.textContent?.trim() || '',
        confirm: document.querySelector('#quickDialogConfirm')?.textContent?.trim() || '',
        profile: document.querySelector('#quickDialogProfileValue')?.textContent?.trim() || '',
        lead: document.querySelector('#quickDialogLeadText')?.textContent?.trim() || '',
        ramHidden: Boolean(document.querySelector('#quickDialogRamRow')?.hidden),
        disabled: Boolean(document.querySelector('#quickDialogConfirm')?.disabled)
      }))()`);
      assert.equal(fullDialog.title, 'full PC optimization');
      assert.equal(fullDialog.confirm, 'apply full optimization');
      assert.equal(fullDialog.profile, 'PC care · full');
      assert.equal(fullDialog.ramHidden, false, 'the RAM row is hidden in the full pass');
      assert.equal(fullDialog.disabled, false, 'the full pass confirmation is disabled');
      assert.doesNotMatch(fullDialog.lead, /\b(game|gaming|fps|anti-cheat)\b/i);
      await client.evaluate(`document.querySelector('#quickDialogCancel').click(); true`);
      await waitFor(
        () => client.evaluate(`!document.querySelector('#quickDialog')?.open`),
        { label: 'the full optimization dialog closed', timeout: 5000 }
      );

      await client.evaluate(`(() => {
        document.querySelector('#advancedPanel').open = true;
        return true;
      })()`);
      await waitFor(
        () => client.evaluate(`!document.querySelector('#standardOptimizeBtn')?.disabled`),
        { label: 'the standard pass button', timeout: 10000 }
      );
      await waitFor(
        () =>
          client.evaluate(`(() => {
            const badge = document.querySelector('#taskbarBadge')?.textContent?.trim();
            return Boolean(document.querySelector('#taskbarTool')) && Boolean(badge) && !/^loading$/i.test(badge) && !/^working/i.test(badge);
          })()`),
        { label: 'the taskbar layout card', timeout: 10000 }
      );
      const taskbar = await client.evaluate(`(() => ({
        present: Boolean(document.querySelector('#taskbarTool')),
        badge: document.querySelector('#taskbarBadge')?.textContent?.trim() || '',
        hasBackupButton: Boolean(document.querySelector('#taskbarBackup')),
        hasRestoreButton: Boolean(document.querySelector('#taskbarRestore')),
        restoreDisabled: Boolean(document.querySelector('#taskbarRestore')?.disabled),
        summary: document.querySelector('#taskbarSummary')?.textContent?.trim() || '',
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1
      }))()`);
      assert.equal(taskbar.present, true, 'the taskbar layout card is missing');
      assert.ok(['Saved', 'No backup', 'Unavailable'].includes(taskbar.badge), taskbar.badge);
      assert.equal(taskbar.hasBackupButton, true, 'the taskbar backup button is missing');
      assert.equal(taskbar.hasRestoreButton, true, 'the taskbar restore button is missing');
      assert.equal(taskbar.restoreDisabled, taskbar.badge !== 'Saved');
      assert.match(taskbar.summary, /taskbar/i);
      assert.equal(taskbar.horizontalOverflow, false, 'the advanced panel overflows the viewport');

      await waitFor(
        () =>
          client.evaluate(`(() => {
            const badge = document.querySelector('#storageBadge')?.textContent?.trim();
            return Boolean(badge) && badge !== 'Scanning' &&
              document.querySelectorAll('#storageResults .network-tile').length > 0;
          })()`),
        { label: 'the storage health scan', timeout: 45000 }
      );
      const storage = await client.evaluate(`(() => ({
        badge: document.querySelector('#storageBadge')?.textContent?.trim() || '',
        tiles: document.querySelectorAll('#storageResults .network-tile').length,
        copy: document.querySelector('#storageResults')?.innerText || '',
        status: document.querySelector('#storageStatus')?.textContent?.trim() || '',
        startupBadge: document.querySelector('#startupBadge')?.textContent?.trim() || '',
        startupRows: document.querySelectorAll('#startupList .startup-item').length,
        startupEmpty: document.querySelector('#startupList .startup-empty')?.textContent?.trim() || ''
      }))()`);
      assert.ok(storage.tiles >= 1, 'the drive health card has no volume tiles');
      assert.match(storage.copy, /healthy|warning|unknown|not reported/i);
      assert.match(storage.badge, /\bNo SSD\b|\b\d+ SSD\b|health warn/i);
      assert.match(storage.status, /Last scan/i, 'the storage card did not show its last scan time');
      assert.ok(storage.startupBadge && !/^loading$/i.test(storage.startupBadge), `the startup list did not finish loading: ${storage.startupBadge}`);
      assert.notEqual(storage.startupBadge, 'Unavailable', 'the startup list could not be read');
      assert.ok(
        storage.startupRows > 0 || /nothing to manage/i.test(storage.startupEmpty),
        'the startup panel rendered neither rows nor its empty state'
      );
      await client.evaluate(`document.querySelector('#standardOptimizeBtn').click(); true`);
      await waitFor(
        () => client.evaluate(`Boolean(document.querySelector('#quickDialog')?.open)`),
        { label: 'the standard confirmation', timeout: 10000 }
      );
      const standardDialog = await client.evaluate(`(() => ({
        title: document.querySelector('#quickDialogTitle')?.textContent?.trim() || '',
        profile: document.querySelector('#quickDialogProfileValue')?.textContent?.trim() || '',
        ramHidden: Boolean(document.querySelector('#quickDialogRamRow')?.hidden)
      }))()`);
      assert.equal(standardDialog.title, 'standard PC optimization');
      assert.equal(standardDialog.profile, 'PC care · standard');
      assert.equal(standardDialog.ramHidden, true, 'the RAM row is visible in the standard pass');
      await client.evaluate(`document.querySelector('#quickDialogCancel').click(); true`);

      await client.evaluate('window.fps.window.close(); true').catch(() => {});
      await waitForExit(app.child, 10000);
    } catch (error) {
      console.error(`Packaged app output:\n${app.output()}`);
      throw error;
    } finally {
      await app.cleanup();
    }
  }
);

test('the test window opens minimized and does not start the Live panel',
  { skip: SKIP_WINDOWS, timeout: 60000 },
  async () => {
    const executable = resolveExecutable();
    const app = await launch(executable, { hidden: true });
    const { client } = app;

    try {
      await waitFor(
        async () =>
          client.evaluate(`document.readyState === 'complete' &&
            typeof window.fps?.window?.minimize === 'function' &&
            Boolean(document.querySelector('#cpuLoad'))`),
        { label: 'renderer ready for the minimized test', timeout: 20000 }
      );

      await waitFor(
        async () => (await client.evaluate('document.visibilityState')) === 'hidden',
        { label: 'hidden test window', timeout: 10000, interval: 100 }
      );

      const initial = await client.evaluate(`(() => {
        window.__minimizedTicks = 0;
        window.__minimizedObserver?.disconnect();
        window.__minimizedObserver = new MutationObserver(() => {
          window.__minimizedTicks += 1;
        });
        window.__minimizedObserver.observe(document.querySelector('#cpuLoad'), {
          childList: true,
          characterData: true,
          subtree: true,
        });
        return {
          visibility: document.visibilityState,
          focused: document.hasFocus(),
        };
      })()`);
      assert.equal(initial.visibility, 'hidden', 'the test window was not minimized');

      await delay(3000);
      const ticks = await client.evaluate('window.__minimizedTicks');
      assert.equal(ticks, 0, `the Live panel polled ${ticks} time(s) while minimized`);

      await client.evaluate('window.fps.window.close(); true').catch(() => {});
      await waitForExit(app.child, 10000);
    } finally {
      await app.cleanup();
    }
  }
);

test('the packaged app passes its own smoke check',
  { skip: NO_DISPLAY || !['linux', 'win32'].includes(process.platform), timeout: 120000 },
  () => {
    const executable = resolveExecutable();
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ezuryseth-smoke-e2e-'));
    const args = ['--smoke-test', `--user-data-dir=${userDataDir}`];
    if (process.platform === 'linux') args.push('--no-sandbox');
    const result = spawnSync(executable, args, {
      cwd: path.dirname(executable),
      timeout: 60000,
      encoding: 'utf8',
      env: { ...process.env, FPSBOOSTER_DISABLE_UPDATES: '1' },
    });
    fs.rmSync(userDataDir, { recursive: true, force: true });
    assert.equal(
      result.status,
      0,
      `smoke exit was ${result.status}\n${result.stdout || ''}\n${result.stderr || ''}`
    );
  }
);

test('the packaged app opens and shows the general optimizer',
  { skip: SKIP_LINUX, timeout: 120000 },
  async () => {
    const executable = resolveExecutable();
    // The artifact and the source must agree before the window is read: a build
    // made before a version bump would open and show the old number.
    assert.equal(
      readPackagedVersion(packagedAsarPath('linux')),
      packageInfo.version,
      'the packaged build carries another version than package.json'
    );
    const app = await launch(executable);
    const { client } = app;

    try {
      assert.match(app.target.url, /app\.asar\/renderer\/index\.html$/);

      const view = await waitFor(
        () =>
          client
            .evaluate(`(() => ({
              ready: document.readyState,
              version: document.querySelector('#appVersion')?.textContent?.trim() || '',
              action: document.querySelector('#quickActionTitle')?.textContent?.trim() || '',
              state: document.querySelector('#performanceCard')?.dataset.state || '',
              categories: document.querySelectorAll('.score-category').length
            }))()`)
            .then((value) => (value.ready === 'complete' && value.state === 'ready' ? value : null)),
        { label: 'the general optimizer', timeout: 40000 }
      );
      assert.equal(view.version, VERSION, 'the window shows another version');
      assert.equal(view.action, 'optimize pc');
      assert.equal(view.categories, 5, 'the PC score categories are missing');

      const layout = await client.evaluate(simpleLayoutExpression());
      const seen = JSON.stringify(layout);
      assert.equal(layout.horizontalOverflow, false, `horizontal overflow ${seen}`);
      assert.ok(layout.primary.width > 0, `the primary section has no width ${seen}`);
      assert.ok(layout.card.width > 0, `the optimization card is missing ${seen}`);
      assert.equal(layout.action.visible, true, `the action is not visible ${seen}`);
      assert.match(layout.action.label, /optimize pc/i);
      assert.equal(layout.ctaHidden, true, `the old CTA is visible ${seen}`);
      assert.equal(layout.visibleLegacySections, 0, `a legacy section is visible ${seen}`);
      assert.equal(layout.performance.state, 'ready', `the score is not ready ${seen}`);
      assert.equal(layout.performance.categories, 5, `the score categories are missing ${seen}`);
      assert.equal(layout.bottleneck.visible, true, `the bottleneck strip is missing ${seen}`);

      // This build runs on Linux: the full pass must stay locked, and the card
      // must say which check is missing instead of pretending the pass can run.
      assert.equal(layout.action.disabled, true, `the action is not locked ${seen}`);
      assert.match(layout.action.detail, /unavailable/i, `the action does not name the gap ${seen}`);

      const copy = await client.evaluate(
        `[document.querySelector('#quickCard')?.innerText, document.querySelector('#performanceCard')?.innerText].join(' ')`
      );
      assert.doesNotMatch(copy, /\b(game|gaming|fps|anti-cheat)\b/i);
    } catch (error) {
      console.error(`Packaged app output:\n${app.output()}`);
      throw error;
    } finally {
      await app.cleanup();
    }
  }
);
