# Security policy

## Supported versions

The current 1.38.x line receives security fixes. Older builds may not be
updated, especially if they were signed with a development certificate.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Contact the
repository owner privately through the hosting platform's private security
advisory channel, or through the contact listed on the repository profile.
Include:

- the Ezuryseth version and Windows version;
- clear reproduction steps and the expected impact;
- whether administrator rights are required;
- relevant logs with personal data and secrets removed.

Do not send passwords, private keys, personal data or destructive test data.
Reports are acknowledged on a best-effort basis; a fix and disclosure
timeline is agreed with the reporter.

## Security scope

The relevant boundary is the Electron main process, the preload bridge, the
local renderer, Windows command execution, the rollback/backup files and the
signed update path. The app deliberately does not load remote content and does
not expose Node.js to the renderer.

The current baseline is:

- `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`;
- a restrictive Content Security Policy in `renderer/index.html`;
- IPC calls accepted only from the main frame of the local renderer;
- `execFile` instead of a shell for Windows commands;
- a self-signed certificate only for the internal test build, never for a
  public release;
- no telemetry, no accounts and no cloud sync.

Public builds still require a trusted code-signing certificate. The updater
checks the release tag, the exact asset name, the asset size, the SHA-256
digest and the GitHub download URL before it downloads anything. It checks the
size and digest again right before it runs a new file, and it drops a file
that fails either check. The self-signed internal build is not a public
security claim.

