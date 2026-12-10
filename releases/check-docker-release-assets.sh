#!/usr/bin/env bash
# Report whether the Dockerfile's amd64 bundle and checksum are published.
set -euo pipefail
VERSION="$(sed -n 's/^ARG VERSION=//p' Dockerfile | head -1)"
asset="wekan-${VERSION}-linux-x64-musl.zip"
# The list is read whole BEFORE matching. `gh … | grep -q` lets grep exit
# at the first match while gh is still writing; gh gets SIGPIPE, pipefail
# makes the pipeline fail, and a PUBLISHED asset was reported missing - the
# v12.39 Mac apps were skipped that way, with the bundles already attached.
for attempt in 1 2 3; do
  if assets="$(gh release view "v${VERSION}" --repo "${GITHUB_CTX_REPOSITORY}" \
       --json assets --jq '.assets[].name' 2>&1)"; then
    break
  fi
  case "$assets" in
    "release not found"|*"HTTP 404"*) assets=""; break ;;
  esac
  printf '%s\n' "$assets" >&2
  if [ "$attempt" -eq 3 ]; then
    echo "::error::Could not check the v${VERSION} release after three attempts."
    exit 1
  fi
  sleep "$attempt"
done
if grep -Fqx "$asset" <<< "$assets" && grep -Fqx "$asset.sha256sum" <<< "$assets"; then
  echo "build=yes" >> "$GITHUB_OUTPUT"
  echo "OK: $asset is on the v${VERSION} release; building the image."
else
  echo "build=no" >> "$GITHUB_OUTPUT"
  echo "::notice::$asset or its checksum is not on the v${VERSION} release yet - skipping. release-all.yml builds the image once the release is published."
fi
