'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function releaseExecutables({
  distDir = path.join(process.cwd(), 'dist'),
  version = require('../package.json').version,
} = {}) {
  const appVersion = String(version);
  const candidates = [
    path.join(distDir, `Ezuryseth-Setup-${appVersion}.exe`),
    path.join(distDir, `Ezuryseth-Portable-${appVersion}.exe`),
    path.join(distDir, 'win-unpacked', 'Ezuryseth.exe'),
  ];
  return candidates.filter((file) => fs.existsSync(file));
}

function main() {
  const strict = process.argv.includes('--strict');
  const files = releaseExecutables();

  if (!files.length) {
    console.error('[verify] No executables for the current version were found in dist/.');
    process.exit(1);
  }

  const quoted = files.map((file) => `'${file.replace(/'/g, "''")}'`).join(',');
  const script = `
$files = @(${quoted})
$result = @()
foreach ($file in $files) {
  $signature = Get-AuthenticodeSignature -FilePath $file
  $signer = ''
  if ($signature.SignerCertificate) { $signer = $signature.SignerCertificate.Subject }
  $result += [pscustomobject]@{
    file = $file
    status = $signature.Status.ToString()
    signer = $signer
    message = $signature.StatusMessage
  }
}
@($result) | ConvertTo-Json -Compress
`;

  const verification = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
  });

  if (verification.error) {
    console.error(`[verify] Could not run PowerShell: ${verification.error.message}`);
    process.exit(1);
  }
  if (verification.status !== 0) {
    console.error(verification.stderr || '[verify] PowerShell failed.');
    process.exit(1);
  }

  let results;
  try {
    results = JSON.parse(verification.stdout.trim());
  } catch {
    console.error('[verify] Could not parse the PowerShell result.');
    process.exit(1);
  }
  if (!Array.isArray(results)) results = [results];

  let failed = false;
  for (const item of results) {
    const signed = item.status !== 'NotSigned' && item.status !== 'HashMismatch';
    const trusted = item.status === 'Valid';
    console.log(
      `${signed ? '[signed]' : '[unsigned]'} ${path.basename(item.file)} · ${item.status}` +
        `${item.signer ? ` · ${item.signer}` : ''}`
    );
    if (!signed) failed = true;
    if (strict && !trusted) failed = true;
  }

  if (strict && results.some((item) => item.status !== 'Valid')) {
    console.error('[verify] A valid trust chain is required (--strict).');
  }

  process.exit(failed ? 1 : 0);
}

if (require.main === module) main();

module.exports = { releaseExecutables };
