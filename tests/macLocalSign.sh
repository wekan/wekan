#!/bin/bash
# Exercise the local path with fake Apple tools, no keys or network.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
scratch=$(mktemp -d "$TMPDIR/sign-test.XXXXXX")
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
export PATH="$scratch:$PATH" APPLE_TEAM_ID=TESTTEAM LOG="$scratch/log"
for tool in uname security codesign file xcrun hdiutil ditto plutil; do
  ln -s fake "$tool"
done
cat > fake <<'SH'
#!/bin/bash
set -eu
echo "${0##*/} $*" >> "$LOG"
case "${0##*/}" in
  uname) echo Darwin ;;
  security) [[ $1 == find-identity ]] || exit 1
    echo '1) 0123456789012345678901234567890123456789 "Developer ID Application: Example (TESTTEAM)"' ;;
  file) echo Mach-O ;;
  codesign) if [[ $1 == -dv ]]; then echo TeamIdentifier=TESTTEAM; fi ;;
  hdiutil)
    case "$1" in
      attach) mkdir -p "$7/WeKan.app/Contents/Frameworks"; touch "$7/WeKan.app/Contents/Frameworks/test.dylib" ;;
      create) echo image > "${!#}" ;;
    esac ;;
  ditto) cp -R "$1" "$2"; mkdir -p "$2/Contents/Resources/bundle"
    cp /usr/bin/true "$2/Contents/Resources/bundle/node" ;;
  xcrun)
    case "$2" in
      submit) [[ "$*" == *"--keychain-profile test-profile"* ]]; echo fixture ;;
      staple) echo stapled >> "$3" ;;
    esac ;;
  plutil) if [[ $2 == id ]]; then echo id; else echo "$STATUS"; fi ;;
esac
SH
chmod +x fake
mkdir -p releases/mac .github/scripts
for f in releases/mac/sign-local.sh .github/scripts/sign-mac.sh; do cp "$root/$f" "$f"; done
[[ "$(/usr/bin/uname -s)" == Darwin ]] || exit 0
echo 'echo image > "$4/WeKan-$2-mac-$3.dmg"' > releases/mac/package-app.sh
input="WeKan-14.10.0-mac-arm64.dmg"
echo original > "$input"
if APPLE_TEAM_ID=WRONG bash releases/mac/sign-local.sh "$input"; then exit 1; fi
bash releases/mac/sign-local.sh "$input"
if grep -q '^xcrun ' log; then exit 1; fi
if STATUS=Invalid bash releases/mac/sign-local.sh "$input" test-profile; then exit 1; fi
STATUS=Accepted bash releases/mac/sign-local.sh "$input" test-profile
[[ "$(cat "$input")" == original ]]
set -- .tools/mac-signed/sign.*
[[ $# == 2 ]]
for output in "$@"; do (cd "$output" && shasum -a 256 -c *.sha256sum); done
grep -q 'codesign .*--options runtime .*WeKan.app' log
grep -q '^stapled' .tools/mac-signed/*/*.dmg
