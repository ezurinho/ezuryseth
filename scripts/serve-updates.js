'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.resolve(__dirname, '..', 'dist', 'internal-release');
const port = Number(process.env.FPSBOOSTER_FEED_PORT || 8788);

const contentTypes = {
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.exe': 'application/octet-stream',
  '.blockmap': 'application/octet-stream',
  '.cer': 'application/x-x509-ca-cert',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveFile(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(String(requestUrl || '/').split('?')[0]);
  } catch {
    return null;
  }
  const file = path.resolve(root, `.${pathname}`);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) return null;
  try {
    const stat = fs.statSync(file);
    return stat.isFile() ? { file, stat } : null;
  } catch {
    return null;
  }
}

function createServer() {
  return http.createServer((request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' });
      response.end('Method not allowed');
      return;
    }

    const found = resolveFile(request.url);
    if (!found) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    const extension = path.extname(found.file).toLowerCase();
    const cacheControl =
      extension === '.yml' || extension === '.yaml'
        ? 'no-store'
        : 'public, max-age=60';
    response.writeHead(200, {
      'Content-Type': contentTypes[extension] || 'application/octet-stream',
      'Content-Length': found.stat.size,
      'Cache-Control': cacheControl,
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    fs.createReadStream(found.file).pipe(response);
  });
}

if (require.main === module) {
  if (!fs.existsSync(root)) {
    console.error(`[updates] Missing local feed directory: ${root}`);
    process.exit(1);
  }
  const server = createServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`[updates] Serving ${root} at http://127.0.0.1:${port}`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = { createServer };
