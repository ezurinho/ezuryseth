# Release signing and updates

This project can build signed NSIS and portable artifacts, but a production
release is **blocked until a trusted code-signing certificate is configured**.
The app updates from public GitHub release assets; there is no separate feed.
No certificate or signing credential is included in the repository.

## 1. Code signing

### What is required

- A trusted Windows code-signing certificate. Use an OV certificate from a
  Microsoft-trusted CA, or a cloud signing service such as Azure Artifact
  Signing (formerly Trusted Signing) where your account is eligible.
- The private key must be protected by the CA's required hardware token, HSM
  or cloud service. Do not create a self-signed certificate for distribution:
  Windows treats it like an unsigned binary.
- A timestamp endpoint. The generated build already uses the DigiCert RFC 3161
  endpoint in `package.json`.

### Environment for the current release script

```powershell
$env:WIN_CSC_LINK = "C:\secure\ezuryseth.pfx"
$env:WIN_CSC_KEY_PASSWORD = "<password>"
$env:FPSBOOSTER_UPDATE_URL = "https://updates.example.com/ezuryseth/"
npm run release:check
npm run dist:release
```

`npm run dist:release` runs the unit tests, builds and signs both Windows
artifacts, then verifies Authenticode with `--strict`. It also checks that
`latest.yml` points to the installer with the correct SHA-512 and that the
embedded `app-update.yml` contains the same generic feed and a non-empty
`publisherName`. If any check fails, the command exits non-zero and the
artifacts must not be uploaded. The signature verifier covers only the current
version's NSIS installer, portable executable and unpacked app; older unsigned
artifacts in `dist` are ignored.

`WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` are read by electron-builder.
`CSC_LINK` and `CSC_KEY_PASSWORD` are accepted as fallbacks. A certificate URL
must use HTTPS. Keep the certificate and password out of the project folder,
terminal history, chat and source control.

If your certificate is token/HSM-backed or uses Azure Artifact Signing, adapt
the electron-builder signing configuration for that provider rather than
exporting the private key. The release must still use `forceCodeSigning` and
must verify the resulting Authenticode signature.

### Verify the result

```powershell
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Get-AuthenticodeSignature ".\dist\Ezuryseth-Setup-$version.exe"
npm run verify:signature -- --strict
npm run verify:release
```

The status must be `Valid`, the signer must be the expected publisher, and all
distributed executables must carry the signature. Never upload an unsigned
installer to the update feed.

### SmartScreen reality

A valid OV or EV signature changes “Unknown publisher” to the verified
publisher name, but Microsoft no longer gives new certificates instant
SmartScreen trust. A new signed file can still show a warning until that
publisher and file build reputation through clean downloads. A self-signed
certificate does not avoid the warning.

## Silent install (headless)

`npm run install:silent` is one command for a Windows machine: it builds
`dist\Ezuryseth-Setup-<version>.exe` when the file is missing (via
`electron-builder --win nsis`), runs it with `/S` and `windowsHide`, and checks
the installed exe afterwards.

```powershell
npm run install:silent
npm run install:silent -- --dir "D:\Apps\Ezuryseth"
npm run install:silent -- --no-build
```

- `/S` turns the assisted NSIS installer silent: no wizard, no console window,
  no popup. The app is not started after install unless `--force-run` is passed
  to the setup itself.
- The default silent install is per-user in
  `%LOCALAPPDATA%\Programs\Ezuryseth\Ezuryseth.exe`, so it needs no admin
  rights and shows no UAC prompt.
- When a per-machine copy of the same app is already installed, NSIS elevates
  once for the silent upgrade, so Windows can show one UAC prompt. Nothing else
  is interactive.
- `--dir <folder>` passes `/D=<folder>` to the setup as the last argument with
  no quotes (the NSIS rule) and checks `<folder>\Ezuryseth.exe` afterwards.
- The same `/S` call is what an installed build uses when it applies an update.

## 2. GitHub release updates

The app reads the latest public release from the GitHub API. An installed build
downloads `Ezuryseth-Setup-<version>.exe`; a portable build downloads
`Ezuryseth-Portable-<version>.exe`. There is no separate feed server and no
`latest.yml`.

The app writes the new file beside the portable exe, or in the system temp
folder for an installed build. Before it downloads anything it checks the
release tag, the exact asset name, the asset size, the SHA-256 digest and the
GitHub download URL. The download stops if the size does not match or if it
leaves HTTPS. It checks the size and SHA-256 digest again right before it runs
the file, including for an update restored after a restart. A file that fails
a check is deleted and never runs. A portable build renames the old exe to
`.old`, puts the new exe in place and starts it with `--updated`; the next start
removes `.old`. An installed build runs the setup silently and quits.

Keep release assets immutable and use a new version for every change. The
release workflow must upload both executables in the same release, because the
app expects an asset with a valid `digest` field and a positive `size`.

## 3. Internal self-signed test build

To validate the signing and feed pipeline without a CA certificate, an internal
1.38.0 test build was produced with a local self-signed certificate:

- Signer: `CN=Ezuryseth Development`; valid until November 8, 2027.
- Status: `UnknownError` (untrusted root), timestamped by DigiCert.
- The PFX and its password are outside the repository under `C:\secure`; the
  private key is not included in the staging folder.
- Signed artifacts and metadata are in `dist/internal-release`:
  `Ezuryseth-Setup-1.38.0.exe`, its `.blockmap`, the portable executable,
  `latest.yml`, `app-update.yml`, `ezuryseth-dev.cer`, `SHA256SUMS.txt` and
  `release.json`.
- The embedded feed is `http://127.0.0.1:8788`. Serve the folder with
  `node scripts/serve-updates.js`; the server binds only to loopback.
- `npm run verify:signature` passes non-strict; `--strict` fails by design
  until the certificate is trusted. `npm run dist:release` remains blocked.

**Do not upload the internal staging folder to a public feed.** Windows does
not trust the self-signed certificate, and new clients will still warn. The
internal feed is local only and does not publish a public release.

## 4. Current local state

At the time of this release:

- No production OV/EV code-signing certificate is configured.
- The app updates from public GitHub releases; there is no separate feed.
- An internal self-signed build exists only for local testing and must not be
  uploaded as a public release.
- `release:check` and `dist:release` remain blocked until a trusted certificate
  and PFX password are provided.

Providing the CA-issued PFX/password remains the step to a signed stable
release. Unsigned previews still update from their GitHub release assets.

## Unsigned Windows preview releases

This repository now publishes working Windows `.exe` assets from
`.github/workflows/windows-release.yml` when a `v*` tag is pushed. They are
marked as GitHub pre-releases and their notes state that they are unsigned.

The workflow runs the unit suite, builds the NSIS installer and portable
executable, checks both files exist and are larger than 1 MB, writes
`SHA256SUMS.txt`, and publishes the result. A tag that does not match the
`package.json` version fails the build rather than publishing a mislabeled file.

This does **not** replace the signed stable release gate above. Never represent
an unsigned artifact as production-ready, and keep the SmartScreen/code-signing
warning visible in the release notes. When a trusted certificate is configured,
use `npm run dist:release` and the signature verification commands instead.
