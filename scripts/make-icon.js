'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, renderPixel) {
  const bytesPerRow = size * 4 + 1;
  const raw = Buffer.alloc(bytesPerRow * size);

  for (let y = 0; y < size; y += 1) {
    raw[y * bytesPerRow] = 0;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = renderPixel(x, y, size);
      const offset = y * bytesPerRow + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Stylised E: a solid spine with three arms cut on a diagonal.
const MARK = [
  [0.27, 0.22],
  [0.75, 0.22],
  [0.67, 0.35],
  [0.41, 0.35],
  [0.41, 0.43],
  [0.62, 0.43],
  [0.55, 0.55],
  [0.41, 0.55],
  [0.41, 0.67],
  [0.70, 0.67],
  [0.62, 0.80],
  [0.27, 0.80],
];

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function roundedRectDistance(x, y, halfWidth, halfHeight, radius) {
  const dx = Math.abs(x) - (halfWidth - radius);
  const dy = Math.abs(y) - (halfHeight - radius);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  return outside + Math.min(Math.max(dx, dy), 0) - radius;
}

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function sample(u, v) {
  const distance = roundedRectDistance(u - 0.5, v - 0.5, 0.48, 0.48, 0.18);
  if (distance > 0) return [0, 0, 0, 0];

  let color = mix([22, 16, 23], [11, 8, 12], Math.min(1, Math.max(0, v)));

  const borderWidth = 0.022;
  if (distance > -borderWidth) {
    const strength = Math.min(1, (distance + borderWidth) / borderWidth) * 0.65;
    color = mix(color, [201, 167, 189], strength);
  }

  if (insidePolygon(u, v, MARK)) color = mix(color, [221, 197, 213], 0.96);

  return [Math.round(color[0]), Math.round(color[1]), Math.round(color[2]), 255];
}

function renderPixel(x, y, size) {
  const samples = 4;
  let r = 0;
  let g = 0;
  let b = 0;
  let alpha = 0;

  for (let sy = 0; sy < samples; sy += 1) {
    for (let sx = 0; sx < samples; sx += 1) {
      const u = (x + (sx + 0.5) / samples) / size;
      const v = (y + (sy + 0.5) / samples) / size;
      const [pr, pg, pb, pa] = sample(u, v);
      const weight = pa / 255;
      r += pr * weight;
      g += pg * weight;
      b += pb * weight;
      alpha += pa;
    }
  }

  const total = samples * samples;
  if (!alpha) return [0, 0, 0, 0];
  return [
    Math.round(r / (alpha / 255)),
    Math.round(g / (alpha / 255)),
    Math.round(b / (alpha / 255)),
    Math.round(alpha / total),
  ];
}

function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;

  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry[0] = image.size >= 256 ? 0 : image.size;
    entry[1] = image.size >= 256 ? 0 : image.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += image.png.length;
  }

  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

function main() {
  const assetsDir = path.join(__dirname, '..', 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = sizes.map((size) => ({ size, png: encodePng(size, renderPixel) }));

  const png256 = encodePng(256, renderPixel);
  fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);
  fs.writeFileSync(path.join(assetsDir, 'icon.ico'), buildIco(images));

  console.log(`icon.png (${png256.length} bytes) and icon.ico (${sizes.join(', ')} px) written to assets/.`);
}

main();
