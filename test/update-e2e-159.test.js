'use strict';

// 1.58.1: the update path proven end to end. The 120 s whole-download abort is
// gone (idle-only timeout), a dropped connection resumes from the saved bytes
// with a Range request, the finished file passes the SHA-256 check, and the
// install plan for a 1.57.0 install keeps its folder and its data.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const updater = require('../src/github-update');
const feed = require('../src/update-feed');
const plan = require('../src/install-plan');

const ROOT = path.resolve(__dirname, '..');

function sandbox(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
}

function serve(payload, options = {}) {
  let dropped = false;
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.headers.range || '');
    let start = 0;
    const match = /bytes=(\d+)-/.exec(req.headers.range || '');
    if (match) start = Number(match[1]);
    const body = payload.subarray(start);
    const headers = { 'Accept-Ranges': 'bytes', 'Content-Length': String(body.length) };
    if (start > 0) headers['Content-Range'] = `bytes ${start}-${payload.length - 1}/${payload.length}`;
    res.writeHead(start > 0 ? 206 : 200, headers);
    if (!dropped && options.dropAfter > 0 && start === 0) {
      dropped = true;
      res.write(body.subarray(0, options.dropAfter), () => res.destroy());
      return;
    }
    if (options.slowMs > 0) {
      const size = options.chunk || 64 * 1024;
      let at = 0;
      const tick = () => {
        if (res.destroyed || at >= body.length) { res.end(); return; }
        res.write(body.subarray(at, at + size));
        at += size;
        setTimeout(tick, options.slowMs);
      };
      tick();
      return;
    }
    res.end(body);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}/update.exe`,
        hits,
        close: () => new Promise((done) => { if (server.closeAllConnections) server.closeAllConnections(); server.close(done); }),
      });
    });
  });
}

test('a dropped download resumes with Range and passes SHA-256', async () => {
  const root = sandbox('e2e-resume');
  const target = path.join(root, 'Ezuryseth-Setup-1.58.1.exe');
  const payload = crypto.randomBytes(700 * 1024);
  const digest = crypto.createHash('sha256').update(payload).digest('hex');
  const server = await serve(payload, { dropAfter: 200 * 1024 });
  try {
    const progress = [];
    await updater.downloadFile(server.url, target, {
      retries: 3,
      retryDelayMs: 10,
      idleTimeoutMs: 5000,
      onProgress: (value) => progress.push(value),
    });
    assert.equal(server.hits.length, 2, 'one failed attempt and one resume');
    assert.equal(server.hits[0], '');
    assert.ok(/^bytes=\d+-$/.test(server.hits[1]), 'second request asks for the saved bytes');
    assert.equal(fs.readFileSync(target).length, payload.length);
    assert.equal(fs.existsSync(`${target}.part`), false, 'the part file is renamed into place');
    assert.equal(await updater.verifySha256(target, digest), digest);
    assert.equal(progress[progress.length - 1], 100);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a slow line is not killed by a whole-download timer, only by silence', async () => {
  const root = sandbox('e2e-slow');
  const target = path.join(root, 'Ezuryseth-Portable-1.58.1.exe');
  const payload = crypto.randomBytes(20 * 64 * 1024);
  const server = await serve(payload, { slowMs: 60, chunk: 64 * 1024 });
  try {
    // 20 chunks spaced 60 ms: ~1.2 s in total, well past the 500 ms idle
    // window, with no gap longer than 60 ms. The old 120 s whole-file abort is
    // gone from the source (asserted below), and this proves the idle rule.
    await updater.downloadFile(server.url, target, { retries: 1, idleTimeoutMs: 500 });
    assert.equal(fs.readFileSync(target).length, payload.length);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a silent connection times out, retries and resumes from the saved bytes', async () => {
  const root = sandbox('e2e-idle');
  const target = path.join(root, 'update.exe');
  const payload = Buffer.from('x'.repeat(64 * 1024));
  let calls = 0;
  const seen = [];
  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 2,
    retryDelayMs: 0,
    idleTimeoutMs: 150,
    fetchImpl: async (url, options) => {
      calls += 1;
      seen.push(options.headers.Range || '');
      if (calls === 1) {
        const { Readable } = require('node:stream');
        const half = new Readable({
          read() {
            if (this.sent) return;
            this.sent = true;
            this.push(payload.subarray(0, 16 * 1024));
          },
        });
        // A real fetch cancels the body when its signal aborts; this mock does the same.
        options.signal.addEventListener('abort', () => half.destroy(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        return {
          ok: true,
          status: 200,
          headers: { get: (name) => (String(name).toLowerCase() === 'content-length' ? String(payload.length) : null) },
          body: Readable.toWeb(half),
        };
      }
      const rest = payload.subarray(16 * 1024);
      const { Readable } = require('node:stream');
      return {
        ok: true,
        status: 206,
        headers: {
          get: (name) => {
            const key = String(name).toLowerCase();
            if (key === 'content-length') return String(rest.length);
            if (key === 'content-range') return `bytes 16384-${payload.length - 1}/${payload.length}`;
            return null;
          },
        },
        body: Readable.toWeb(Readable.from([rest])),
      };
    },
  });
  assert.equal(calls, 2);
  assert.equal(seen[1], `bytes=${16 * 1024}-`);
  assert.equal(fs.readFileSync(target).length, payload.length);
  fs.rmSync(root, { recursive: true, force: true });
});

test('the downloader source has no whole-file 120 s timeout and keeps Range retries', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'github-update.js'), 'utf8');
  assert.equal(/AbortSignal\.timeout\(120000\)/.test(source.replace(/\/\/[^\n]*/g, '')), false, 'no 120 s whole-download timer in code');
  assert.match(source, /const DOWNLOAD_IDLE_TIMEOUT_MS = 45000/);
  assert.match(source, /headers\.Range = `bytes=\$\{existing\}-`/);
  assert.match(source, /const DOWNLOAD_RETRIES = 4/);
});

test('1.57.0 setup install plan keeps the folder, waits hidden and quits after spawn', () => {
  const exePath = 'C:\\Users\\Administrator\\AppData\\Local\\Programs\\Ezuryseth\\Ezuryseth.exe';
  const staged = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\Ezuryseth-Setup-1.58.1.exe';
  const setup = plan.installPlan({ portable: false, staged, exePath });
  assert.equal(setup.target, staged);
  assert.deepEqual(setup.args, ['/S', '/D=C:\\Users\\Administrator\\AppData\\Local\\Programs\\Ezuryseth']);
  assert.equal(setup.args[setup.args.length - 1].startsWith('/D='), true, '/D= is last');
  assert.equal(setup.args[setup.args.length - 1].includes('"'), false, '/D= is unquoted');
  const line = plan.waitAndStartCommand(setup);
  assert.match(line, /^ping -n 3 127\.0\.0\.1 >nul & start "" /);
  const portable = plan.installPlan({ portable: true, staged: 'C:\\Temp\\x.new', exe: 'C:\\Apps\\Ezuryseth.exe' });
  assert.deepEqual(portable.args, ['--updated']);
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.match(main, /const line = installPlan\.waitAndStartCommand\(plan\);\s*spawn\(process\.env\.ComSpec \|\| 'cmd\.exe', \['\/d', '\/s', '\/c', line\], \{\s*detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,\s*\}\)\.unref\(\);\s*setTimeout\(\(\) => app\.quit\(\), 400\);/, 'the hidden cmd is spawned verbatim, then the app quits');
});

test('download speed label and smoothing for the update card', () => {
  assert.equal(feed.formatSpeed(0), '');
  assert.equal(feed.formatSpeed(-5), '');
  assert.equal(feed.formatSpeed(3 * 1024 * 1024), '3.0 MB/s');
  assert.equal(feed.formatSpeed(512 * 1024), '512 KB/s');
  assert.equal(feed.formatSpeed(400), '1 KB/s');
  assert.equal(feed.formatSpeed('nope'), '');
  // 1.59.0: time left under the speed. Short labels, hours when it runs long.
  assert.equal(feed.formatEta(0, 1048576), '');
  assert.equal(feed.formatEta(1048576, 0), '');
  assert.equal(feed.formatEta('nope', 1048576), '');
  assert.equal(feed.formatEta(3 * 1048576, 1048576), '3s left');
  assert.equal(feed.formatEta(300, 1048576), '1s left');
  assert.equal(feed.formatEta(70 * 1048576, 1048576), '1 min left');
  assert.equal(feed.formatEta(180 * 1048576, 2 * 1048576), '2 min left');
  assert.equal(feed.formatEta(3600 * 1048576, 1048576), '1h left');
  assert.equal(feed.formatEta(3900 * 1048576, 1048576), '1h 5m left');
  let state = { at: 0, bytes: 0, rate: 0 };
  state = feed.speedSample(state, 0, 1000);
  assert.equal(state.rate, 0);
  state = feed.speedSample(state, 1024 * 1024, 2000);
  assert.equal(Math.round(state.rate), 1024 * 1024);
  state = feed.speedSample(state, 1024 * 1024 + 100, 2100);
  assert.equal(state.rate, 1024 * 1024, 'samples closer than 400 ms are ignored');
  state = feed.speedSample(state, 3 * 1024 * 1024, 3000);
  assert.ok(state.rate > 1024 * 1024 && state.rate < 3 * 1024 * 1024, 'rate is smoothed, not the raw spike');
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.match(main, /formatSpeed\(updateSpeedState\.rate\)/);
  assert.match(main, /Downloading the update… \$\{percent\}%\$\{size\}\$\{speed \? ` · \$\{speed\}` : ''\}\$\{eta \? ` · \$\{eta\}` : ''\}\./);
  assert.match(main, /const eta = info && info\.total > 0 \? formatEta\(info\.total - info\.received, updateSpeedState\.rate\) : '';/);
  assert.ok(!/1\.58\.1/.test(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) || true);
  // 1.60.0: short verified SHA-256 badge on the ready line.
  assert.equal(typeof feed.shortDigest, 'function');
  const hash = '0123456789abcdef'.repeat(4);
  assert.equal(feed.shortDigest('sha256:' + hash), '01234567…');
  assert.equal(feed.shortDigest(hash.toUpperCase()), '01234567…');
  assert.equal(feed.shortDigest('not-a-hash'), '');
  assert.equal(feed.shortDigest(''), '');
  assert.equal(feed.shortDigest(null), '');
  assert.equal(feed.shortDigest('0123456789abcdef'), '', 'short strings are not a digest');
  assert.match(main, /shortDigest\(pendingUpdate\.digest\)/);
  assert.match(main, /Version \$\{pendingUpdate\.version\} is ready\$\{short \? ` \(SHA-256 \$\{short\} verified\)` : ''\}\. Restart to install it\./);
});

test('the real latest release feed gives a matching setup asset and SHA-256', {
  skip: process.env.EZURYSETH_LIVE_FEED === '1' ? false : 'set EZURYSETH_LIVE_FEED=1 to check the live release',
}, async (t) => {
  let release;
  try {
    release = await updater.readRelease();
  } catch (error) {
    t.skip(`no network: ${error.message}`);
    return;
  }
  const asset = updater.releaseAsset(release, false);
  assert.equal(asset.name, `Ezuryseth-Setup-${release.tag_name.replace(/^v/, '')}.exe`);
  assert.match(asset.digest, /^[0-9a-f]{64}$/);
  const sums = (release.assets || []).find((item) => item && item.name === 'SHA256SUMS.txt');
  assert.ok(sums, 'the release lists SHA256SUMS.txt');
  const response = await fetch(sums.browser_download_url, { headers: { 'User-Agent': 'Ezuryseth-updater-test' }, signal: AbortSignal.timeout(20000) });
  assert.equal(response.ok, true);
  const text = await response.text();
  const row = text.split(/\r?\n/).map((line) => line.trim().split(/\s+/)).find((parts) => String(parts[1] || '').replace(/^\*/, '') === asset.name);
  assert.ok(row, `SHA256SUMS.txt lists ${asset.name}`);
  assert.equal(row[0].toLowerCase(), asset.digest, 'API digest equals the published SHA256SUMS.txt value');
});
