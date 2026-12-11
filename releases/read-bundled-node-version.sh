#!/usr/bin/env bash
# Read the exact version from Node's embedded release URLs. Meteor's
# .node_version.txt describes the build toolchain and may predate repacking.
set -euo pipefail

binary="${1:?usage: read-bundled-node-version.sh <node executable>}"
if ! version=$(LC_ALL=C grep -aoE 'nodejs\.org/download/release/v[0-9]+\.[0-9]+\.[0-9]+/' "$binary" |
  sed -E 's#^nodejs\.org/download/release/(v[0-9.]+)/$#\1#' | LC_ALL=C sort -u) ||
  [[ ! "$version" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  printf '::error::Could not determine one Node.js release version from %s.\n' "$binary" >&2
  exit 1
fi
printf '%s\n' "$version"
