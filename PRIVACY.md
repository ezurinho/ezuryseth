# Privacy

Ezuryseth does not require an account and does not collect telemetry,
analytics, advertising identifiers or cloud-synced profiles.

## Data kept on the PC

Settings, history, backups and the Windows rollback snapshot are stored under
`%APPDATA%\Ezuryseth`. They are used only by the app and remain on the PC until
you delete them. The uninstaller does not silently upload or retain a copy.

Startup-folder entries that you disable are moved to
`%APPDATA%\Ezuryseth\startup-disabled` so Enable can put the same file back.
Taskbar backups contain copies of the pinned shortcut files and the per-user
`Taskband` registry export. Neither backup is uploaded.

## Network connections

- The updater contacts only the configured update feed, and only when checking
  for or downloading an update. Public releases must use HTTPS.
- The latency test sends ICMP echo requests to the local gateway and to
  `1.1.1.1`. It does not send game data, account data or a device identifier.
- There is no third-party analytics or crash-upload endpoint.

The app does not read browser cookies, passwords or game account credentials.
Browser cleanup removes cache files only, never cookies, history, passwords,
extensions or profiles.

