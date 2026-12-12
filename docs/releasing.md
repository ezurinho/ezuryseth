# Publish a release as ezurinho

The Windows workflow uses `${{ github.token }}`. GitHub treats that token as
`github-actions[bot]`. The bot can upload the installers, but it cannot own the
release as `ezurinho`.

Do this to publish as `ezurinho`:

```bash
gh auth login --hostname github.com --git-protocol https
gh auth status
gh api user --jq .login        # must print ezurinho
```

The classic token needs the `repo` scope. A fine-grained token needs
`Contents: Read and write` and `Metadata: Read`.

Create the release from `main`. This command creates the tag too:

```bash
gh release create v1.38.42 \
  --repo ezurinho/ezuryseth \
  --target main \
  --title "Ezuryseth 1.38.42" \
  --notes-file RELEASE.md \
  "dist/Ezuryseth-Setup-1.38.42.exe" \
  "dist/Ezuryseth-Portable-1.38.42.exe" \
  SHA256SUMS.txt
```

Check the author and every hash:

```bash
gh release view v1.38.42 --repo ezurinho/ezuryseth --json author,assets
gh release download v1.38.42 --repo ezurinho/ezuryseth --dir /tmp/ezuryseth-check
cd /tmp/ezuryseth-check && sha256sum -c SHA256SUMS.txt
```

Do not change the workflow token.
