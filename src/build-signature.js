'use strict';

const { execFile: defaultExecFile } = require('node:child_process');

function unavailable(state, detail) {
  return Object.freeze({
    available: false,
    signed: false,
    trusted: false,
    status: '',
    signer: '',
    hash: '',
    state,
    detail,
  });
}

function summarizeSignature(raw, executable = '') {
  const data = raw && typeof raw === 'object' ? raw : {};
  const status = String(data.status || '').trim();
  const signer = String(data.signer || '').trim();
  const hash = /^[a-f0-9]{64}$/i.test(String(data.hash || '').trim())
    ? String(data.hash).trim().toLowerCase()
    : '';
  const message = String(data.message || '').trim();
  const signed = Boolean(status) && status !== 'NotSigned' && status !== 'HashMismatch';
  const trusted = status === 'Valid';

  let state;
  let detail;
  if (trusted) {
    state = 'Signed';
    detail = signer ? `Signed by ${signer}.` : 'Windows trusts this signature.';
  } else if (signed || status === 'HashMismatch') {
    state = 'Signature problem';
    detail = message || `Windows reports ${status}.`;
  } else if (status === 'NotSigned') {
    state = 'Unsigned';
    detail = 'Windows reports no Authenticode signature. SmartScreen may warn.';
  } else {
    state = 'Unknown';
    detail = message || 'Windows did not return a signature status.';
  }

  return Object.freeze({
    available: true,
    signed,
    trusted,
    status,
    signer,
    hash,
    state,
    detail,
    executable: String(executable || ''),
  });
}

function readBuildSignature({
  platform = process.platform,
  executablePath = process.execPath,
  execFileImpl = defaultExecFile,
  timeoutMs = 8000,
} = {}) {
  if (platform !== 'win32') {
    return Promise.resolve(unavailable('Signature unavailable', 'Build signatures are read on Windows.'));
  }
  if (!executablePath || /[\r\n]/.test(executablePath)) {
    return Promise.resolve(unavailable('Signature unavailable', 'The application path is not valid.'));
  }

  const quoted = String(executablePath).replace(/'/g, "''");
  const script = [
    `$s = Get-AuthenticodeSignature -LiteralPath '${quoted}'`,
    "$signer = ''",
    'if ($s.SignerCertificate) { $signer = $s.SignerCertificate.Subject }',
    "$hash = (Get-FileHash -LiteralPath '${quoted}' -Algorithm SHA256).Hash",
    '[pscustomobject]@{ status = $s.Status.ToString(); signer = $signer; message = $s.StatusMessage; hash = $hash } | ConvertTo-Json -Compress',
  ].join('; ');

  return new Promise((resolve) => {
    execFileImpl(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(unavailable('Signature unavailable', 'Windows did not return the build signature.'));
          return;
        }
        try {
          resolve(summarizeSignature(JSON.parse(String(stdout || '').trim()), executablePath));
        } catch {
          resolve(unavailable('Signature unavailable', 'Could not read the Windows signature result.'));
        }
      }
    );
  });
}

module.exports = {
  readBuildSignature,
  summarizeSignature,
};
