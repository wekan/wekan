#!/bin/bash
# CI imports a temporary identity. Only the explicit local entry uses the login keychain.
set -euo pipefail
if [[ "${1:-}" == --local ]]; then
  shift
  local_signing=yes
  identity="${MAC_SIGN_IDENTITY:?Missing local signing identity}"
  [[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || exit 2
  sign=(codesign --force --sign "$identity" --timestamp)
else
  local_signing=no
  unset LOCAL_OUTPUT LOCAL_BUNDLE
  : "${APPLE_CERTIFICATE_BASE64:?Missing signing certificate}" "${APPLE_CERTIFICATE_PASSWORD:?Missing certificate password}"
  : "${APPLE_ID:?Missing Apple ID}" "${APPLE_TEAM_ID:?Missing Team ID}" "${APPLE_APP_SPECIFIC_PASSWORD:?Missing app-specific password}"
  # Keep credentials out of child environments.
  export -n APPLE_CERTIFICATE_BASE64 APPLE_CERTIFICATE_PASSWORD APPLE_ID APPLE_TEAM_ID APPLE_APP_SPECIFIC_PASSWORD
fi
mkdir -p .tools/tmp
export TMPDIR="$PWD/.tools/tmp"
private="$(mktemp -d "$TMPDIR/mac-sign.XXXXXX")"
keychain="$private/sign.keychain-db"
restore_search=no
cleanup() {
  if [[ "$restore_search" == yes ]]; then
    security list-keychains -d user -s "${original_keychains[@]}" || echo "::warning::Could not restore keychain search list"
  fi
  if [ -f "$keychain" ]; then security delete-keychain "$keychain" || true; fi
  rm -rf "$private"
}
trap cleanup EXIT
if [[ "$local_signing" == no ]]; then
  password="$(openssl rand -hex 32)"
  printf '%s' "$APPLE_CERTIFICATE_BASE64" | base64 -D > "$private/sign.p12"
  # codesign also resolves the private key through the user search list.
  # Preserve paths with spaces and restore the runner's list on every exit.
  security list-keychains -d user > "$private/search-list"
  original_keychains=()
  while IFS='"' read -r prefix path suffix; do
    if [[ -n "$path" ]]; then original_keychains+=("$path"); fi
  done < "$private/search-list"
  [[ ${#original_keychains[@]} -gt 0 ]] || { echo "::error::Missing runner keychain search list"; exit 1; }
  restore_search=yes
  security create-keychain -p "$password" "$keychain"
  security list-keychains -d user -s "$keychain" "${original_keychains[@]}"
  security set-keychain-settings -lut 21600 "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  security import "$private/sign.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
  rm "$private/sign.p12"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
  identity="$(security find-identity -v -p codesigning "$keychain" |
    awk -v team="($APPLE_TEAM_ID)" '/"Developer ID Application: / && index($0, team) {print $2}')"
  [[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || { echo "::error::Expected one valid Developer ID Application identity for this team"; exit 1; }
  sign=(codesign --force --keychain "$keychain" --sign "$identity" --timestamp)
fi
jit="$(dirname "$0")/jit.plist"

sign_native() {
  local executable="$1"
  local options=(--options runtime)
  case "${executable##*/}" in
    node|bun|bunaot|*-single-file) options+=(--entitlements "$jit") ;;
  esac
  echo "Signing ${executable##*/}"
  "${sign[@]}" "${options[@]}" "$executable"
  codesign --verify --strict "$executable"
}

sign_tree() {
  # Include native npm modules with no executable bit. Avoid following links
  # or treating Java classes (same prefix as universal binaries) as Mach-O.
  python3 -I - "$1" > "$private/native" <<'PYTHON'
import os, subprocess, sys
magic = {bytes.fromhex(m) for m in (
    'feedface', 'feedfacf', 'cafebabe', 'cafebabf',
    'cefaedfe', 'cffaedfe', 'bebafeca', 'bfbafeca')}
def fail(error):
    raise error
for root, _, files in os.walk(sys.argv[1], onerror=fail):
    for name in files:
        path = os.path.join(root, name)
        if os.path.islink(path):
            continue
        with open(path, 'rb') as binary:
            if binary.read(4) not in magic:
                continue
        kind = subprocess.check_output(['/usr/bin/file', '-b', path])
        if b'Mach-O' in kind:
            sys.stdout.buffer.write(os.fsencode(path) + b'\0')
PYTHON
  test -s "$private/native"
  while IFS= read -r -d '' executable; do
    sign_native "$executable"
  done < "$private/native"
}

case "$1" in
  dmg)
    output="${LOCAL_OUTPUT:-dist}"
    app="$output/layout/WeKan.app"
    sign_tree "$app/Contents/Resources"
    sign_native "$app"
    codesign --verify --deep --strict "$app"
    bash releases/mac/package-app.sh "${LOCAL_BUNDLE:-payload/bundle}" "$VERSION" "$MAC_ARCH" "$output" finish
    asset="$output/WeKan-$VERSION-mac-$MAC_ARCH.dmg"
    "${sign[@]}" "$asset"
    codesign --verify --strict "$asset"
    submission="$asset"
    ;;
  zip)
    # Work from the exact archive produced by each platform's packager.
    [ "$#" = 2 ]
    asset="$2"
    ditto -x -k "$asset" "$private/unpacked"
    folder="$(basename "$asset" .zip)"
    if [ ! -d "$private/unpacked/$folder/bundle" ]; then folder=bundle; fi
    sign_tree "$private/unpacked/$folder"
    (cd "$private/unpacked" && zip -qr "$private/signed.zip" "$folder")
    mv "$private/signed.zip" "$asset"
    submission="$asset"
    ;;
  single)
    asset="$2"
    sign_native "$asset"
    submission="$private/single.zip"
    zip -qj "$submission" "$asset"
    ;;
  *) exit 2 ;;
esac
if [[ "$local_signing" == yes ]]; then
  auth=(--keychain-profile "${MAC_NOTARY_PROFILE:-}")
else
  auth=(--apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_APP_SPECIFIC_PASSWORD")
fi
if [[ "$local_signing" != yes || -n "${MAC_NOTARY_PROFILE:-}" ]]; then
  result="$private/submission.json"
  rc=0
  xcrun notarytool submit "$submission" "${auth[@]}" --wait --output-format json > "$result" || rc=$?
  id="$(plutil -extract id raw "$result")"
  echo "Apple submission $id"
  if [ "$rc" != 0 ] || [ "$(plutil -extract status raw "$result")" != Accepted ]; then
    xcrun notarytool log "$id" "${auth[@]}"
    exit 1
  fi
  # Apple can staple a disk image, but not a ZIP or a raw executable.
  if [ "$1" = dmg ]; then
    xcrun stapler staple "$asset"
    xcrun stapler validate "$asset"
    codesign --verify --strict "$asset"
  fi
fi
name="$(basename "$asset")"
(cd "$(dirname "$asset")" && shasum -a 256 "$name" > "$name.sha256sum")
