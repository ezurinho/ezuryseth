# Publish a release as ezurinho

The Windows workflow has `contents: read`. It builds and tests the installers,
then uploads `ezuryseth-release-vX.Y.Z` as a workflow artifact. The workflow
cannot create a release. Edward creates the release locally, so the author is
`ezurinho`.

## 1. Push the tag

```bash
git push origin main
git tag vX.Y.Z
git push origin vX.Y.Z
```

## 2. Wait for the artifact

```bash
gh run list --repo ezurinho/ezuryseth \
  --workflow windows-release.yml --limit 1
gh run watch <run-id> --repo ezurinho/ezuryseth
```

The run must finish green. It uploads `ezuryseth-release-vX.Y.Z`.

## 3. Download the artifact

```bash
mkdir -p /tmp/ezuryseth-release
gh run download <run-id> --repo ezurinho/ezuryseth \
  --name ezuryseth-release-vX.Y.Z --dir /tmp/ezuryseth-release
cd /tmp/ezuryseth-release
sha256sum -c dist/SHA256SUMS.txt
```

## 4. Create the release

Log in as Edward. Do not set `GH_TOKEN` to the workflow token.

```bash
gh auth status
gh api user --jq .login        # must print ezurinho
gh release create vX.Y.Z \
  --repo ezurinho/ezuryseth \
  --target "$(git rev-parse vX.Y.Z^{})" \
  --title "Ezuryseth X.Y.Z" \
  --notes-file dist/RELEASE_NOTES.txt \
  dist/Ezuryseth-Setup-X.Y.Z.exe \
  dist/Ezuryseth-Portable-X.Y.Z.exe \
  dist/RELEASE_NOTES.txt dist/SHA256SUMS.txt \
  LICENSE SECURITY.md PRIVACY.md docs/RELEASE.md
```

## 5. Check the author and the files

```bash
gh release view vX.Y.Z --repo ezurinho/ezuryseth --json author,assets
gh release download vX.Y.Z --repo ezurinho/ezuryseth --dir /tmp/ezuryseth-check
cd /tmp/ezuryseth-check && sha256sum -c SHA256SUMS.txt
```

The author must be `ezurinho`. The hashes must match.

## Release ownership

Only `ezurinho` creates a release. Run this step from a local shell with the
owner token. A workflow may build files and attach them to a release that
already exists. A workflow must not create a release with `GITHUB_TOKEN`,
because that author is `github-actions[bot]`.

```bash
gh release create vX.Y.Z --verify-tag --title "PRODUCT X.Y.Z" \
  --notes-file RELEASE_NOTES.txt
```

Then upload the checked assets with `gh release upload`. Verify the author and
every file before you announce the release.

## Attach the Windows files

The Windows workflow builds an artifact. It does not create a release and it
does not attach files. Download the artifact, check `SHA256SUMS.txt`, then
upload the eight files to the release that `ezurinho` created.

```bash
gh run download <run-id> --name ezuryseth-release-main --dir /tmp/ezuryseth
cd /tmp/ezuryseth/dist
sha256sum -c SHA256SUMS.txt
gh release upload vX.Y.Z * --clobber
```

The release author stays `ezurinho`. The workflow token only builds files.
