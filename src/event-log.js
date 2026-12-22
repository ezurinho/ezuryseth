'use strict';

// Small read-only helper for the Windows event log. It runs wevtutil.exe
// directly, with no shell and no PowerShell, and reads the XML it prints.
// The XML field names are the same on every Windows language, so the parser
// does not depend on the display language.

const path = require('node:path');
const { execFile } = require('node:child_process');

const QUERY_TIMEOUT_MS = 15000;
const MAX_BUFFER = 4 * 1024 * 1024;

function wevtutilPath() {
  return path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wevtutil.exe');
}

function runWevtutil(args, { timeoutMs = QUERY_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      wevtutilPath(),
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: MAX_BUFFER },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || '').replace(/\s+/g, ' ').trim();
          reject(new Error(detail || 'wevtutil failed'));
          return;
        }
        resolve(String(stdout || ''));
      }
    );
  });
}

function decodeXml(text) {
  return String(text == null ? '' : text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

function attribute(tag, name) {
  const match = String(tag || '').match(new RegExp(`\\b${name}=(?:'([^']*)'|"([^"]*)")`));
  if (!match) return '';
  return decodeXml(match[1] !== undefined ? match[1] : match[2]);
}

function parseEventBlocks(xml) {
  const blocks = String(xml || '').match(/<Event\b[\s\S]*?<\/Event>/g) || [];
  return blocks.map((block) => {
    const system = (block.match(/<System>[\s\S]*?<\/System>/) || [''])[0];
    const providerTag = (system.match(/<Provider\b[^>]*>/) || [''])[0];
    const eventId = system.match(/<EventID[^>]*>(\d+)<\/EventID>/);
    const time = system.match(/<TimeCreated\b[^>]*SystemTime=(?:'([^']*)'|"([^"]*)")/);
    const level = system.match(/<Level>(\d+)<\/Level>/);
    const data = {};
    const pattern = /<Data\s+Name=(?:'([^']*)'|"([^"]*)")>([\s\S]*?)<\/Data>/g;
    let match;
    while ((match = pattern.exec(block)) !== null) {
      const name = match[1] !== undefined ? match[1] : match[2];
      data[name] = decodeXml(match[3]);
    }
    return {
      provider: attribute(providerTag, 'Name'),
      source: attribute(providerTag, 'EventSourceName'),
      id: eventId ? Number(eventId[1]) : 0,
      level: level ? Number(level[1]) : 0,
      at: time ? (time[1] || time[2] || '') : '',
      data,
    };
  });
}

module.exports = {
  QUERY_TIMEOUT_MS,
  wevtutilPath,
  runWevtutil,
  decodeXml,
  attribute,
  parseEventBlocks,
};
