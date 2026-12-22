'use strict';

// One place for byte sizes. Two styles:
// - formatBytes: short text for clipboard lines (1.5 KB, 1.95 KB, 700 MB).
// - formatBytesWhole: whole numbers with commas for the pass and app cards
//   (2 KB, 700 MB, 1 GB). It steps up at 1023.5 so 1,048,575 bytes reads 1 MB.

const numberFormat = new Intl.NumberFormat('en-US');

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const digits = size >= 100 ? 0 : size >= 10 ? 1 : 2;
  return `${String(parseFloat(size.toFixed(digits)))} ${units[index]}`;
}

function formatBytesWhole(bytes) {
  const value = Math.round(Number(bytes) || 0);
  if (value < 1024) return `${numberFormat.format(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let scaled = value / 1024;
  let index = 0;
  while (scaled >= 1023.5 && index < units.length - 1) {
    scaled /= 1024;
    index += 1;
  }
  return `${numberFormat.format(Math.round(scaled))} ${units[index]}`;
}

module.exports = { formatBytes, formatBytesWhole };
