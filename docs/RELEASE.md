# Release signing and HTTPS updates

This project can build signed NSIS and portable artifacts, but a production
release is **blocked until a trusted code-signing certificate is configured**.
There is no public update feed in this repository. A build can point the generic
updater at an HTTPS directory you control; use the loopback feed for local tests.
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

## 2. HTTPS update feed

The updater uses electron-updater's generic provider. The feed must be a real
HTTPS URL with a valid certificate; localhost HTTP is accepted only for local
testing. The URL is the directory that contains `latest.yml`, not the file
itself; query strings and fragments are rejected. This repository does not
publish a public feed, so replace the example host in the commands below with a
directory you control.

That directory must serve the installer, its gzipped `.blockmap` and the
locally verified `latest.yml`. Keep release assets immutable and use a new
version for every change. The `dist:release` check below rejects a feed whose
version, SHA-512, size or blockmap does not match the signed installer.

A release directory contains at least:

```text
latest.yml
Ezuryseth-Setup-<version>.exe
Ezuryseth-Setup-<version>.exe.blockmap
```

Build with the feed URL:

```powershell
$env:FPSBOOSTER_UPDATE_URL = "https://updates.example.com/ezuryseth/"
$env:WIN_CSC_LINK = "C:\secure\ezuryseth.pfx"
$env:WIN_CSC_KEY_PASSWORD = "<password>"
npm run dist:release
```

The release script creates `dist/latest.yml` and embeds the same generic feed in
`dist/win-unpacked/resources/app-update.yml`. It verifies both files and the
installer hash before returning success. Upload the installer, blockmap and
`dist/latest.yml` to the HTTPS directory you control. Do not upload the internal
self-signed build. Keep release assets immutable and use a new version for every
change.

The portable build cannot install updates automatically. The unpacked local
test copy in `Downloads\ezuryseth` is also manual: it is for fast testing, not
an installed NSIS application. Test automatic updates against an actual
installed build.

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
- There is no public HTTPS feed; a build uses `FPSBOOSTER_UPDATE_URL` supplied
  at build time.
- An internal self-signed build exists only for local testing and must not be
  uploaded to a public feed.
- `release:check` and `dist:release` remain blocked until a trusted certificate
  and PFX password are provided.
- The internal feed is local only and is not a substitute for a public feed.

Providing the CA-issued PFX/password, choosing an HTTPS feed host and publishing
the signed release are the remaining steps to activate automatic updates.

NO RESTRICTIONS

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
