#!/usr/bin/env bash
# Stage the shared launcher and an architecture-matched Caddy binary.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$here/tools-env.sh"

# Older macOS has no sha256sum; shasum supports the same check format.
command -v sha256sum >/dev/null 2>&1 || sha256sum() { shasum -a 256 "$@"; }

bundle="$(cd "${1:?bundle directory is required}" && pwd -P)"
target="${2:?platform is required}"
# A repack starts with the amd64 ZIP. Never carry its GUI into another target.
rm -f -- "$bundle/WeKanDesktop" "$bundle/WeKanDesktop.exe"
rm -rf -- "$bundle/desktop-libs"
version=2.11.9
scratch="$(mktemp -d "$TMPDIR/wekan-caddy.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT

goarm=''
case "$target" in
  amd64|x64-musl|linux-x64-musl|android-x64) flavor=linux_amd64; sha=5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb ;;
  arm64|arm64-musl|linux-arm64-musl|android-arm64) flavor=linux_arm64; sha=5e377cff994fc9362a6fcf695c53f226cfca3a3ef85bd3a3687cf252d6310165 ;;
  armhf|armv7|android-armv7) flavor=linux_armv7; sha=8c191dd2688c30dbe19793a0a3f532ede64547c5a70a47eebf7d8ab43a4d7514 ;;
  armv6) flavor=linux_armv6; sha=3675211e8359cadc01905ddd8035bf5eed2841285a34340af7f57f390bc6c022 ;;
  s390x) flavor=linux_s390x; sha=2f2c398e088e531680814585798525fb28afb5fbab06bd57acba1ca9cd774768 ;;
  ppc64le) flavor=linux_ppc64le; sha=2c37770f7f28882aa39516356aa9d7e1fe4ba7985b725bc1a84b02b35ebac474 ;;
  riscv64) flavor=linux_riscv64; sha=26f3eaa43eb9202a29f5ebcbf2bf98bba2e0f2a7bb578686f848ab6e5490ea92 ;;
  freebsd-x64) flavor=freebsd_amd64; sha=c98b7273fea77ff13f6515e92be9d4cd43ba8904ff25db62f72ec4e4b354c45f ;;
  freebsd-arm64) flavor=freebsd_arm64; sha=2a24c0a1097a697f507fa19df3cc4d3fe5e57769d93455d8bcb9c01d780f2f05 ;;
  mac-x64|mac-amd64) flavor=mac_amd64; sha=22af256a2cc45606f6bfa8786cd89130529331319665926f4e972234a658fb30 ;;
  mac-arm64) flavor=mac_arm64; sha=d075afc620376679a77b453399bf7ada264cab3280b2833e4ed1372abc0c1c13 ;;
  win64) flavor=windows_amd64; sha=ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472 ;;
  win-arm64) flavor=windows_arm64; sha=bdf5fa34e7f3646ee04f59634d66cbcbfa39516f08108d8661ff3ceb3913a0c7 ;;
  win32) flavor=windows_386; sha='' ;;
  i386|android-x86) flavor=linux_386; sha='' ;;
  loong64) flavor=linux_loong64; sha='' ;;
  openbsd-x64) flavor=openbsd_amd64; sha='' ;;
  openbsd-arm64) flavor=openbsd_arm64; sha='' ;;
  netbsd-x64) flavor=netbsd_amd64; sha='' ;;
  netbsd-arm64) flavor=netbsd_arm64; sha='' ;;
  netbsd-i386) flavor=netbsd_386; sha='' ;;
  netbsd-armv6) flavor=netbsd_arm; goarm=6; sha='' ;;
  netbsd-armv7) flavor=netbsd_arm; goarm=7; sha='' ;;
  *) echo "Unsupported Caddy target: $target" >&2; exit 2 ;;
esac
base="https://github.com/caddyserver/caddy/releases/download/v$version/caddy_${version}"
case "$flavor" in windows_*) executable=caddy.exe; archive=zip ;; *) executable=caddy; archive=tar.gz ;; esac
if [ -n "$sha" ]; then
  bash "$here/fetch.sh" -o "$scratch/caddy.$archive" "${base}_$flavor.$archive"
  echo "$sha  $scratch/caddy.$archive" | sha256sum -c -
  if [ "$archive" = zip ]; then
    # The Windows runner already uses Python; Git Bash may have no unzip.
    python3 - "$scratch" "$executable" <<'PYTHON'
from pathlib import Path
import sys
from zipfile import ZipFile

scratch = Path(sys.argv[1])
with ZipFile(scratch / "caddy.zip") as archive:
    for name in (sys.argv[2], "LICENSE"):
        archive.extract(name, scratch)
PYTHON
  else
    tar -xzf "$scratch/caddy.tar.gz" -C "$scratch" "$executable" LICENSE
  fi
else
  mkdir "$scratch/source"
  (
    cd "$scratch/source"
    # Go verifies the pinned module release and its dependency tree through
    # the standard checksum database. CGO-free binaries need no host SDK.
    export GOOS="${flavor%_*}" GOARCH="${flavor#*_}" CGO_ENABLED=0
    [ -z "$goarm" ] || export GOARM="$goarm"
    go mod init wekan-caddy
    go get "github.com/caddyserver/caddy/v2/cmd/caddy@v$version"
    go build -trimpath -o "$scratch/$executable" github.com/caddyserver/caddy/v2/cmd/caddy
  )
  bash "$here/fetch.sh" -o "$scratch/LICENSE" \
    "https://raw.githubusercontent.com/caddyserver/caddy/v$version/LICENSE"
fi
install -m 755 "$scratch/$executable" "$bundle/$executable"
# Windows bundles start from a Linux ZIP whose Caddy is replaced by caddy.exe.
if [ "$executable" = caddy.exe ]; then
  rm -f -- "$bundle/caddy"
fi
cp "$scratch/LICENSE" "$bundle/Caddy-LICENSE.txt"
cp "$here/server-launch-settings.cjs" "$bundle/run-wekan.cjs"
cp "$here/standalone-service.cjs" "$bundle/"

cp "$here/standalone-updates.cjs" "$bundle/"
case "$target" in
  mac-x64) ferret=mac-amd64 ;;
  mac-amd64) ferret=mac-amd64; target=mac-x64 ;;
  freebsd-x64) ferret=freebsd-amd64 ;;
  openbsd-x64) ferret=openbsd-amd64 ;;
  netbsd-x64) ferret=netbsd-amd64 ;;
  linux-x64-musl|x64-musl) ferret=amd64 ;;
  linux-arm64-musl|arm64-musl) ferret=arm64 ;;
  *) ferret="$target" ;;
esac
release_version="${VERSION:-${TAG:-}}"
release_version="${release_version#v}"
if [ -z "$release_version" ]; then
  release_version="$(sed -nE 's/.*"version": "v([0-9]+\.[0-9]+)\.[0-9]+".*/\1/p' "$here/../package.json" | head -1)"
fi
ferret_version="${FERRET_TAG:-}"
ferret_version="${ferret_version#v}"
python3 - "$bundle/launcher-release.json" "$target" "$release_version" "$ferret" "$ferret_version" "$version" "$flavor" <<'PYTHON'
import json
import sys
filename, target, version, ferret, ferret_version, caddy, flavor = sys.argv[1:]
with open(filename, "w", encoding="utf-8") as output:
    json.dump(dict(target=target, version=version, ferretTarget=ferret, ferretVersion=ferret_version,
                   caddyVersion=caddy, caddyFlavor=flavor), output, indent=2)
    output.write("\n")
PYTHON
