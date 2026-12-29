#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
. "$root/releases/tools-env.sh"   # temporary files and downloads go to .tools/tmp

case "$(uname -s)" in
  Darwin) platform=macos ;;
  Linux)
    platform=linux
    if [[ -e /etc/alpine-release ]] || ldd --version 2>&1 | grep -qi musl; then
      libc=musl
    fi
    ;;
  MINGW*|MSYS*|CYGWIN*) platform=windows ;;
  *)
    echo "Unsupported local Bun AOT platform: $(uname -s)" >&2
    exit 1
    ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *)
    echo "Unsupported local Bun AOT architecture: $(uname -m)" >&2
    exit 1
    ;;
esac
host_target="$platform-$arch"
[[ "${libc:-}" == musl ]] && host_target="$host_target-musl"
target=${1:-$host_target}
if [[ "$target" != "$host_target" ]]; then
  echo "Target '$target' does not match this host's Bun AOT target '$host_target'." >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Install Python 3 before building a local Bun AOT bundle." >&2
  exit 1
fi

repository=${GITHUB_REPOSITORY:-wekan/wekan}
work=$(mktemp -d "$TMPDIR/bunaot-local.XXXXXX")
trap 'rm -rf "$work"' EXIT
release_tag=$(python3 releases/bun/assets.py aot-fetch "$target" "$work/bundle" '' "$repository")
bash releases/bun/stage.sh "$target" "$work/bundle"
assets=$(python3 releases/bun/assets.py aot-names "$release_tag" "$target")
output_asset=$(printf '%s\n' "$assets" | sed -n '2p')

OUTPUT_DIR="$root/.tools/bun-aot" \
BUNDLE_DIR="$work/bundle" \
RELEASE_TAG="$release_tag" \
TARGET="$target" \
  bash releases/bun/build-aot-target.sh
printf 'Created %s/%s and its SHA-256 file.\n' "$root/.tools/bun-aot" "$output_asset"
