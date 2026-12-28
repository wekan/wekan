#!/bin/bash
# Only sign trusted local inputs. An empty profile means no upload to Apple.
set -euo pipefail
if [[ $# == 0 ]]; then
  read -r -p "WeKan DMG, bundle ZIP or Mach-O binary path: " input
  read -r -p "Apple notarytool profile (blank to sign only): " profile
elif [[ $# == 1 || $# == 2 ]]; then
  input=$1
  profile=${2:-}
else
  echo "Usage: ./build.sh sign-mac FILE [NOTARY_PROFILE]" >&2
  exit 2
fi
[[ "$(uname -s)" == Darwin ]] || { echo "Requires macOS." >&2; exit 1; }
[[ "$input" == /* ]] || input="$PWD/$input"
[[ -s "$input" && -f "$input" ]] || { echo "Expected a nonempty file." >&2; exit 2; }
name=${input##*/}
[[ "$name" != -* && "$name" != *$'\n'* ]] || exit 2
case "$name" in
  WeKan-*-mac-*.dmg)
    [[ "$name" =~ ^WeKan-([0-9]+\.[0-9]+(\.[0-9]+)?)-mac-(arm64|amd64)\.dmg$ ]] || exit 2
    export VERSION="${BASH_REMATCH[1]}" MAC_ARCH="${BASH_REMATCH[3]}"
    mode=dmg ;;
  *.zip) mode=zip ;;
  *) file -b "$input" | grep -q 'Mach-O' || { echo "Expected WeKan-VERSION-mac-arm64.dmg, WeKan-VERSION-mac-amd64.dmg, bundle ZIP or Mach-O." >&2; exit 2; }
     mode=single ;;
esac
cd "$(dirname "$0")/../.."
identity=$(security find-identity -v -p codesigning |
  awk -v team="${APPLE_TEAM_ID:-}" '/"Developer ID Application: / && (!team || index($0, "(" team ")")) {print $2}')
[[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || {
  echo "Expected one valid Developer ID Application certificate. Select a team with APPLE_TEAM_ID." >&2
  exit 1
}
export MAC_SIGN_IDENTITY="$identity" MAC_NOTARY_PROFILE="$profile"
mkdir -p .tools/tmp .tools/mac-signed
export TMPDIR="$PWD/.tools/tmp"
work=$(mktemp -d "$TMPDIR/local-sign.XXXXXX")
mounted=false
cleanup() {
  if $mounted; then
    hdiutil detach "$work/volume" || { echo "Still mounted at $work/volume" >&2; return 1; }
  fi
  rm -rf "$work"
}
trap cleanup EXIT
extract_app() {
  mkdir "$work/volume" "$work/layout"
  hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$work/volume" "$input"
  mounted=true
  local app="$work/volume/$1.app"
  [[ -d "$app" && ! -L "$app" ]] || { echo "Missing $1.app" >&2; exit 1; }
  ditto "$app" "$work/layout/$1.app"
  if [[ -f "$work/volume/.DS_Store" && ! -L "$work/volume/.DS_Store" ]]; then
    cp "$work/volume/.DS_Store" "$work/layout/"
  fi
  hdiutil detach "$work/volume"
  mounted=false
}
if [[ "$mode" == dmg ]]; then
  extract_app WeKan
  ln -s /Applications "$work/layout/Applications"
  export LOCAL_OUTPUT="$work" LOCAL_BUNDLE="$work/layout/WeKan.app/Contents/Resources/bundle"
  bash .github/scripts/sign-mac.sh --local dmg
else
  cp -p "$input" "$work/$name"
  bash .github/scripts/sign-mac.sh --local "$mode" "$work/$name"
fi
out=$(mktemp -d "$PWD/.tools/mac-signed/sign.XXXXXX")
mv "$work/$name" "$work/$name.sha256sum" "$out/"
echo "Signed file: $out/$name"
if [[ -z "$profile" ]]; then echo "Signed only. No Apple notarization requested."; fi
