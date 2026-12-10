#!/usr/bin/env bash
# Add the platform's WinSW and Caddy to an otherwise self-contained bundle.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$root/tools-env.sh"

# Older macOS has no sha256sum; shasum supports the same check format.
command -v sha256sum >/dev/null 2>&1 || sha256sum() { shasum -a 256 "$@"; }

bundle="$(cd "${1:?bundle directory is required}" && pwd -P)"
arch="${2:?Windows architecture is required}"
scratch="$(mktemp -d "$TMPDIR/wekan-windows-launcher.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT

winsw_version=2.14.2
case "$arch" in
  x64) target=win64; winsw_sha=77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448 ;;
  arm64) target=win-arm64; winsw_sha=064557d9dc462d74b4e95cda12e0ceceb4be88a8d964723137b703433302a903 ;;
  x86) target=win32; winsw_sha=819daf6145ce1fbc41c035476518b78ddd097c4556b19ec437abb5615f02e467 ;;
  *) echo "Unsupported Windows architecture: $arch" >&2; exit 2 ;;
esac

bash "$root/fetch.sh" -o "$scratch/WinSW.exe" \
  "https://github.com/winsw/winsw/releases/download/v$winsw_version/WinSW-$arch.exe"
echo "$winsw_sha  $scratch/WinSW.exe" | sha256sum -c -
bash "$root/fetch.sh" -o "$bundle/WinSW-LICENSE.txt" \
  "https://raw.githubusercontent.com/winsw/winsw/v$winsw_version/LICENSE.txt"

bash "$root/add-standalone-launcher.sh" "$bundle" "$target"
cp "$scratch/WinSW.exe" "$root/windows/windows-service.ps1" "$bundle/"
