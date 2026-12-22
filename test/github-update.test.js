'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const updater = require('../src/github-update');

function sandbox(name) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `ezuryseth-${name}-`));
  return root;
}

function release(assets) {
  return { tag_name: 'v1.38.25', assets };
}

function asset(name, digest, url = `https://github.com/ezurinho/ezuryseth/releases/download/v1.38.25/${name}`) {
  return { name, digest, size: 3, download_count: 17, browser_download_url: url };
}

test('compares release versions without a leading v', () => {
  assert.deepEqual(updater.parseVersion('v1.38.24'), [1, 38, 24]);
  assert.equal(updater.parseVersion('1.38'), null);
  assert.equal(updater.isNewer('v1.38.25', '1.38.24'), true);
  assert.equal(updater.isNewer('1.38.24', '1.38.24'), false);
  assert.equal(updater.isNewer('1.37.99', '1.38.0'), false);
  assert.equal(updater.isNewer('nonsense', '1.38.24'), false);
});

test('selects the setup or portable asset and reads its SHA-256 digest', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const assets = [
    asset('Ezuryseth-Setup-1.38.25.exe', digest),
    asset('Ezuryseth-Portable-1.38.25.exe', digest),
  ];
  assert.equal(updater.releaseAsset(release(assets), false).name, 'Ezuryseth-Setup-1.38.25.exe');
  assert.equal(updater.releaseAsset(release(assets), true).name, 'Ezuryseth-Portable-1.38.25.exe');
  assert.equal(updater.releaseAsset(release(assets), true).digest, 'a'.repeat(64));
});

test('rejects an asset that belongs to another release version', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const stale = {
    tag_name: 'v1.38.32',
    assets: [asset('Ezuryseth-Setup-1.38.31.exe', digest)],
  };
  assert.throws(() => updater.releaseAsset(stale, false), /does not match release 1.38.32/);
});

test('rejects a release with no usable exe, digest or HTTPS URL', () => {
  assert.throws(() => updater.releaseAsset(release([]), false), /no setup executable/);
  assert.throws(() => updater.releaseAsset(release([asset('Ezuryseth-Setup-1.38.25.exe', '')]), false), /no SHA-256/);
  assert.throws(() => updater.releaseAsset(release([asset('Ezuryseth-Setup-1.38.25.exe', 'sha256:xyz')]), false), /no SHA-256/);
  assert.throws(
    () => updater.releaseAsset(release([asset('Ezuryseth-Setup-1.38.25.exe', `sha256:${'a'.repeat(64)}`, 'http://x/y.exe')]), false),
    /no HTTPS/
  );
});

test('downloads a file, reports progress and verifies the digest', async () => {
  const root = sandbox('download');
  const target = path.join(root, 'update.exe');
  const payload = Buffer.from('new build');
  const expected = crypto.createHash('sha256').update(payload).digest('hex');
  let progress = 0;

  await updater.downloadFile('https://example.test/update.exe', target, {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => String(payload.length) },
      body: Readable.toWeb(Readable.from([payload])),
    }),
    onProgress: (value) => { progress = value; },
  });

  assert.equal(fs.readFileSync(target, 'utf8'), 'new build');
  assert.equal(progress, 100);
  assert.equal(await updater.verifySha256(target, expected), expected);
  await assert.rejects(updater.verifySha256(target, 'b'.repeat(64)), /SHA-256/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a failed HTTP download leaves no partial file', async () => {
  const root = sandbox('http');
  const target = path.join(root, 'update.exe');
  await assert.rejects(
    updater.downloadFile('https://example.test/update.exe', target, {
      fetchImpl: async () => ({ ok: false, status: 503, headers: { get: () => null }, body: null }),
    }),
    /HTTP 503/
  );
  assert.equal(fs.existsSync(target), false);
  fs.rmSync(root, { recursive: true, force: true });
});

function streamResponse(status, chunks, headers = {}) {
  const body = chunks && typeof chunks.pipe === 'function' ? chunks : Readable.from(chunks || []);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    body: Readable.toWeb(body),
  };
}

test('a stalled download resumes from the saved bytes with a Range request', async () => {
  const root = sandbox('resume');
  const target = path.join(root, 'update.exe');
  const seen = [];
  const progress = [];
  const payload = Buffer.from('helloworld');

  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 3,
    retryDelayMs: 0,
    idleTimeoutMs: 2000,
    onProgress: (value) => progress.push(value),
    fetchImpl: async (url, options) => {
      seen.push(options.headers.Range || '');
      if (seen.length === 1) {
        const partial = new Readable({
          read() {
            if (this.sent) return;
            this.sent = true;
            this.push(payload.subarray(0, 5));
            setTimeout(() => this.destroy(new Error('socket hang up')), 10);
          },
        });
        return streamResponse(200, partial, { 'content-length': '10' });
      }
      return streamResponse(206, [payload.subarray(5)], {
        'content-length': '5',
        'content-range': 'bytes 5-9/10',
      });
    },
  });

  assert.equal(fs.readFileSync(target, 'utf8'), 'helloworld');
  assert.deepEqual(seen, ['', 'bytes=5-'], 'the second attempt asks for the missing bytes only');
  assert.equal(progress[progress.length - 1], 100);
  assert.equal(fs.existsSync(`${target}.part`), false, 'the part file is renamed to the target');
  fs.rmSync(root, { recursive: true, force: true });
});

test('a server that ignores the Range header restarts the file from zero', async () => {
  const root = sandbox('range-ignored');
  const target = path.join(root, 'update.exe');
  fs.writeFileSync(`${target}.part`, 'hello');
  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 1,
    fetchImpl: async (url, options) => {
      assert.equal(options.headers.Range, 'bytes=5-');
      return streamResponse(200, [Buffer.from('helloworld')], { 'content-length': '10' });
    },
  });
  assert.equal(fs.readFileSync(target, 'utf8'), 'helloworld');
  fs.rmSync(root, { recursive: true, force: true });
});

test('a 503 answer is retried and the second try succeeds', async () => {
  const root = sandbox('retry');
  const target = path.join(root, 'update.exe');
  let calls = 0;
  const retries = [];
  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 3,
    retryDelayMs: 0,
    onRetry: (info) => retries.push(info.attempt),
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 503, headers: { get: () => null }, body: null };
      return streamResponse(200, [Buffer.from('ok')], { 'content-length': '2' });
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(retries, [1]);
  assert.equal(fs.readFileSync(target, 'utf8'), 'ok');
  fs.rmSync(root, { recursive: true, force: true });
});

test('a slow download that keeps sending is not killed by a total timeout', async () => {
  const root = sandbox('slow');
  const target = path.join(root, 'update.exe');
  const chunks = ['a', 'b', 'c', 'd', 'e', 'f'];
  async function* slow() {
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      yield Buffer.from(chunk);
    }
  }
  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 1,
    idleTimeoutMs: 60,
    fetchImpl: async () => streamResponse(200, Readable.from(slow()), { 'content-length': '6' }),
  });
  assert.equal(fs.readFileSync(target, 'utf8'), 'abcdef');
  fs.rmSync(root, { recursive: true, force: true });
});

test('a silent stream is aborted after the idle timeout and reported as stalled', async () => {
  const root = sandbox('stall');
  const target = path.join(root, 'update.exe');
  const silent = new Readable({ read() {} });
  await assert.rejects(
    updater.downloadFile('https://example.test/update.exe', target, {
      retries: 1,
      idleTimeoutMs: 40,
      fetchImpl: async (url, options) => {
        // A real fetch cancels the body when its signal aborts.
        options.signal.addEventListener('abort', () => silent.destroy(new Error('aborted')));
        return streamResponse(200, silent, { 'content-length': '10' });
      },
    }),
    /stalled/
  );
  assert.equal(fs.existsSync(target), false);
  silent.destroy();
  fs.rmSync(root, { recursive: true, force: true });
});

test('an empty or short body is retried instead of being saved as complete', async () => {
  const root = sandbox('short');
  const target = path.join(root, 'update.exe');
  let calls = 0;
  await updater.downloadFile('https://example.test/update.exe', target, {
    retries: 3,
    retryDelayMs: 0,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return streamResponse(200, [Buffer.from('ab')], { 'content-length': '6' });
      return streamResponse(200, [Buffer.from('abcdef')], { 'content-length': '6' });
    },
  });
  assert.equal(calls, 2);
  assert.equal(fs.readFileSync(target, 'utf8'), 'abcdef');
  fs.rmSync(root, { recursive: true, force: true });
});

test('the portable swap keeps the old file until the next start', () => {
  const root = sandbox('swap');
  const exe = path.join(root, 'Ezuryseth-Portable.exe');
  const staged = path.join(root, 'Ezuryseth-Portable.exe.new');
  fs.writeFileSync(exe, 'old');
  fs.writeFileSync(staged, 'new');

  updater.stagePortable(exe, staged);
  assert.equal(fs.readFileSync(exe, 'utf8'), 'new');
  assert.equal(fs.readFileSync(`${exe}.old`, 'utf8'), 'old');
  assert.equal(fs.existsSync(staged), false);
  assert.equal(updater.removeOldApp(exe), true);
  assert.equal(fs.existsSync(`${exe}.old`), false);
  assert.equal(updater.removeOldApp(exe), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('lists recent builds with their setup digest', async () => {
  const seen = [];
  const releases = await updater.listReleases(async (url, options) => {
    seen.push([url, options]);
    return {
      ok: true,
      status: 200,
      json: async () => ([
        {
          tag_name: 'v1.38.38',
          name: '1.38.38',
          published_at: '2026-12-12T07:00:00Z',
          assets: [
            asset('Ezuryseth-Setup-1.38.38.exe', `sha256:${'a'.repeat(64)}`),
            asset('Ezuryseth-Portable-1.38.38.exe', `sha256:${'b'.repeat(64)}`),
          ],
        },
        {
          tag_name: 'v1.38.37',
          published_at: '2026-12-11T07:00:00Z',
          assets: [asset('Ezuryseth-Portable-1.38.37.exe', `sha256:${'c'.repeat(64)}`)],
        },
        { tag_name: 'not-a-version', assets: [] },
      ]),
    };
  }, 2);

  assert.equal(releases.length, 2);
  assert.equal(releases[0].version, '1.38.38');
  assert.equal(releases[0].setup.digest, 'a'.repeat(64));
  assert.equal(releases[0].setup.downloads, 17);
  assert.equal(releases[0].setup.bytes, 3);
  assert.equal(releases[0].portable.digest, 'b'.repeat(64));
  assert.equal(releases[1].setup, null);
  assert.equal(releases[1].portable.name, 'Ezuryseth-Portable-1.38.37.exe');
  assert.match(seen[0][0], /releases\?per_page=2$/);
  assert.match(seen[0][1].headers['User-Agent'], /Ezuryseth/);
});

test('release history does not label an older asset as the new version', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  assert.equal(
    updater.buildFromRelease({
      tag_name: 'v1.38.32',
      assets: [asset('Ezuryseth-Setup-1.38.31.exe', digest)],
    }),
    null
  );
  assert.equal(
    updater.buildFromRelease({
      tag_name: 'v1.38.32',
      assets: [asset('Ezuryseth-Setup-1.38.32.exe', digest)],
    }).setup.name,
    'Ezuryseth-Setup-1.38.32.exe'
  );
});

test('a broken release history is an error, not an empty list', async () => {
  await assert.rejects(
    updater.listReleases(async () => ({ ok: false, status: 503, json: async () => ([]) })),
    /HTTP 503/
  );
  await assert.rejects(
    updater.listReleases(async () => ({ ok: true, status: 200, json: async () => ({}) })),
    /no list/
  );
});

test('reads the latest release from the GitHub API', async () => {
  const seen = [];
  const result = await updater.readRelease(async (url, options) => {
    seen.push([url, options]);
    return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.38.25' }) };
  });
  assert.equal(result.tag_name, 'v1.38.25');
  assert.equal(seen[0][0], updater.RELEASE_API);
  assert.match(seen[0][1].headers['User-Agent'], /Ezuryseth/);
  await assert.rejects(
    updater.readRelease(async () => ({ ok: false, status: 403, json: async () => ({}) })),
    /HTTP 403/
  );
});

test('releaseVersion accepts v-prefixed versions and rejects broken tags', () => {
  assert.equal(updater.releaseVersion({ tag_name: 'v1.66.0' }), '1.66.0');
  assert.equal(updater.releaseVersion({ tag_name: '1.66.0' }), '1.66.0');
  assert.throws(() => updater.releaseVersion({ tag_name: 'v1.66' }), /not a valid version/);
  assert.throws(() => updater.releaseVersion({ tag_name: 'vv1.66.0' }), /not a valid version/);
  assert.throws(() => updater.releaseVersion({ tag_name: '' }), /not a valid version/);
  assert.throws(() => updater.releaseVersion(null), /not a valid version/);
});

test('releaseAsset rejects an asset that is not uploaded, has no size or lives off GitHub', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const base = {
    name: 'Ezuryseth-Setup-1.66.0.exe',
    size: 10,
    state: 'uploaded',
    digest,
    browser_download_url: 'https://github.com/ezurinho/ezuryseth/releases/download/v1.66.0/Ezuryseth-Setup-1.66.0.exe',
  };
  const make = (patch) => ({ tag_name: 'v1.66.0', assets: [{ ...base, ...patch }] });
  assert.equal(updater.releaseAsset(make({}), false).bytes, 10);
  assert.throws(() => updater.releaseAsset(make({ state: 'starter' }), false), /not uploaded/);
  assert.throws(() => updater.releaseAsset(make({ size: 0 }), false), /no size/);
  assert.throws(() => updater.releaseAsset(make({ size: undefined }), false), /no size/);
  assert.throws(
    () => updater.releaseAsset(make({ browser_download_url: 'https://example.test/Ezuryseth-Setup-1.66.0.exe' }), false),
    /not hosted on this GitHub repository/
  );
  assert.throws(
    () => updater.releaseAsset(make({ browser_download_url: 'https://github.com/other/repo/releases/download/v1.66.0/Ezuryseth-Setup-1.66.0.exe' }), false),
    /not hosted on this GitHub repository/
  );
  assert.throws(
    () => updater.releaseAsset(make({ browser_download_url: `${base.browser_download_url}?token=1` }), false),
    /extra parts/
  );
  assert.throws(
    () => updater.releaseAsset(make({ browser_download_url: 'https://user:pass@github.com/ezurinho/ezuryseth/releases/download/v1.66.0/Ezuryseth-Setup-1.66.0.exe' }), false),
    /no HTTPS/
  );
});

test('readRelease rejects a draft or a pre-release', async () => {
  await assert.rejects(
    updater.readRelease(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v1.66.0', draft: true }) })),
    /draft/
  );
  await assert.rejects(
    updater.readRelease(async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v1.66.0', prerelease: true }) })),
    /pre-release/
  );
});

test('isSecureDownloadUrl allows HTTPS and local test servers only', () => {
  assert.equal(updater.isSecureDownloadUrl('https://github.com/ezurinho/ezuryseth/releases/download/v1.66.0/a.exe'), true);
  assert.equal(updater.isSecureDownloadUrl('http://127.0.0.1:8788/a.exe'), true);
  assert.equal(updater.isSecureDownloadUrl('http://localhost:8788/a.exe'), true);
  assert.equal(updater.isSecureDownloadUrl('http://example.test/a.exe'), false);
  assert.equal(updater.isSecureDownloadUrl('https://user:pass@github.com/a.exe'), false);
  assert.equal(updater.isSecureDownloadUrl('not a url'), false);
});

test('a download that redirects off HTTPS is refused', async () => {
  const root = sandbox('downgrade');
  const target = path.join(root, 'update.exe');
  await assert.rejects(
    updater.downloadFile('https://github.com/ezurinho/ezuryseth/releases/download/v1.66.0/a.exe', target, {
      retries: 1,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'http://example.test/a.exe',
        headers: { get: () => '2' },
        body: Readable.toWeb(Readable.from([Buffer.from('ok')])),
      }),
    }),
    /left HTTPS/
  );
  assert.equal(fs.existsSync(target), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('maxBytes refuses an oversized or mismatched file and drops the part', async () => {
  const root = sandbox('max-bytes');
  const target = path.join(root, 'update.exe');
  await assert.rejects(
    updater.downloadFile('https://example.test/update.exe', target, {
      retries: 1,
      maxBytes: 4,
      fetchImpl: async () => streamResponse(200, [Buffer.from('abcdef')], { 'content-length': '6' }),
    }),
    /size does not match the release/
  );
  assert.equal(fs.existsSync(target), false);
  assert.equal(fs.existsSync(`${target}.part`), false, 'a wrong-size part is not kept for resume');

  await assert.rejects(
    updater.downloadFile('https://example.test/update.exe', target, {
      retries: 1,
      maxBytes: 4,
      fetchImpl: async () => streamResponse(200, [Buffer.from('abc'), Buffer.from('def')]),
    }),
    /larger than expected/
  );
  assert.equal(fs.existsSync(target), false);
  assert.equal(fs.existsSync(`${target}.part`), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a complete part file is promoted without a network call', async () => {
  const root = sandbox('complete-part');
  const target = path.join(root, 'update.exe');
  fs.writeFileSync(`${target}.part`, 'done');
  let calls = 0;
  await updater.downloadFile('https://example.test/update.exe', target, {
    maxBytes: 4,
    fetchImpl: async () => { calls += 1; throw new Error('should not fetch'); },
  });
  assert.equal(calls, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), 'done');
  assert.equal(fs.existsSync(`${target}.part`), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('verifySha256 checks the size when the release gives one', async () => {
  const root = sandbox('size-check');
  const file = path.join(root, 'update.exe');
  fs.writeFileSync(file, 'hello');
  const digest = crypto.createHash('sha256').update('hello').digest('hex');
  assert.equal(await updater.verifySha256(file, digest, 5), digest);
  await assert.rejects(updater.verifySha256(file, digest, 6), /size check/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('removeOldApp leaves a folder named .old alone', () => {
  const root = sandbox('old-dir');
  const exe = path.join(root, 'Ezuryseth.exe');
  fs.mkdirSync(`${exe}.old`);
  assert.equal(updater.removeOldApp(exe), false);
  assert.equal(fs.existsSync(`${exe}.old`), true);
  fs.rmSync(root, { recursive: true, force: true });
});
