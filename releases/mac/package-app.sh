#!/bin/bash
# Wrap a native macOS release bundle in a drag-install disk image.
set -euo pipefail

if [ "$#" -ne 4 ]; then
  echo "Usage: $0 BUNDLE_DIR VERSION arm64|amd64 OUTPUT_DIR" >&2
  exit 2
fi
. "$(dirname "${BASH_SOURCE[0]}")/../tools-env.sh"
source_bundle="$(cd "$1" && pwd -P)"
version="$2"
arch="$3"
output="$4"

[[ "$version" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]] || { echo "Invalid version: $version" >&2; exit 2; }
case "$arch" in arm64) machine=arm64 ;; amd64) machine=x86_64 ;; *) echo "Unsupported Mac architecture: $arch" >&2; exit 2 ;; esac
for file in main.js node ferretdb start-wekan.sh; do
  [ -f "$source_bundle/$file" ] || { echo "Missing bundle/$file" >&2; exit 1; }
done
for file in node ferretdb; do
  [ -x "$source_bundle/$file" ] || { echo "bundle/$file is not executable" >&2; exit 1; }
  lipo -archs "$source_bundle/$file" | grep -Eq "(^| )${machine}( |$)" || {
    echo "bundle/$file does not contain $machine code" >&2; exit 1;
  }
done

python3 "$(dirname "$0")/../check-telemetry.py" --bundle "$source_bundle"

mkdir -p "$output"
output="$(cd "$output" && pwd -P)"
name="WeKan-${version}-mac-${arch}"
scratch="$(mktemp -d "$TMPDIR/wekan-mac-dmg.XXXXXX")"
volume="$scratch/volume"
mounted=false
# Use the full retry budget before conversion. Previously three more attempts
# ran only in the EXIT trap, where a successful eject could not save the DMG.
detach_attempts=0
# Disk Arbitration can finish detaching after hdiutil reports a timeout.
# Confirm the image is gone before converting it or deleting the scratch tree.
detach_volume() {
  local target="$volume" device
  while [ "$detach_attempts" -lt 6 ]; do
    detach_attempts=$((detach_attempts + 1))
    # Intel runners can time out on every ordinary eject. After two
    # attempts, force only the whole disk matched to our scratch image
    # by the preceding plist check. Never force an unknown mount point.
    if [ "$detach_attempts" -gt 2 ] && [ "$target" != "$volume" ]; then
      if hdiutil detach -force "$target"; then
        return 0
      fi
    elif hdiutil detach "$target"; then
      return 0
    fi
    echo "DMG detach attempt $detach_attempts/6 failed for $target; checking image state" >&2
    sleep 2
    if [ "$detach_attempts" -eq 2 ]; then sync; fi
    # A timeout can unmount HFS+ but leave the backing disk attached.
    # Resolve the current whole device from this image before retrying.
    if device="$(hdiutil info -plist | python3 -c '
import os, plistlib, re, sys
images = plistlib.loads(sys.stdin.buffer.read())["images"]
image, volume = sys.argv[1:]
for entry in images:
    if os.path.realpath(entry["image-path"]) != os.path.realpath(image):
        continue
    for entity in entry.get("system-entities", []):
        device = entity.get("dev-entry", "")
        if re.fullmatch(r"/dev/disk[0-9]+", device):
            print(device)
            sys.exit(0)
    sys.exit(1)
sys.exit(os.path.ismount(volume))
' "$scratch/writable.dmg" "$volume")"; then
      [ -n "$device" ] || return 0
      target="$device"
    else
      target="$volume"
    fi
  done
  return 1
}
cleanup() {
  if $mounted; then
    detach_volume || { echo "Could not detach $volume; leaving $scratch intact" >&2; return 1; }
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT
app="$scratch/layout/WeKan.app"
mkdir -p "$scratch/layout" "$scratch/platypus"
fetch="$(dirname "$0")/../fetch.sh"

platypus_version=5.5.0
platypus_archive="$scratch/platypus.zip"
bash "$fetch" -o "$platypus_archive" \
  "https://github.com/sveinbjornt/Platypus/releases/download/v$platypus_version/platypus$platypus_version.zip"
echo "2fad132e717e6543b41e5e7aeb357e8846baf8c9f3b3cb2919dc0f5eec3de415  $platypus_archive" | shasum -a 256 -c -
ditto -x -k "$platypus_archive" "$scratch/platypus"
platypus="$scratch/platypus/Platypus.app/Contents/Resources"
base64 -D -i "$platypus/ScriptExec.b64" -o "$scratch/ScriptExec"
lipo -thin "$machine" "$scratch/ScriptExec" -output "$scratch/WeKanLauncher"
chmod +x "$scratch/WeKanLauncher"
sips -s format icns "$(dirname "$0")/../../public/android-chrome-512x512.png" \
  --out "$scratch/WeKan.icns" >/dev/null
"$platypus/platypus_clt" -a WeKan -V "$version" -u WeKan -I org.wekan.wekan \
  -o 'Text Window' -p /bin/bash -i "$scratch/WeKan.icns" \
  -e "$scratch/WeKanLauncher" -E "$platypus/MainMenu.nib" \
  "$(dirname "$0")/app-entry.sh" "$app"
resources="$app/Contents/Resources"
ditto "$source_bundle" "$resources/bundle"
rm -f "$resources/bundle/caddy" "$resources/bundle/Caddy-LICENSE.txt" \
  "$resources/bundle/run-wekan.cjs" "$resources/bundle/standalone-service.cjs" \
  "$resources/bundle/standalone-updates.cjs" "$resources/bundle/launcher-release.json"
cp "$(dirname "$0")/launch-wekan.command" "$resources/"

cp "$platypus/License.html" "$resources/Platypus-License.html"

ferretdb_version="$("$resources/bundle/ferretdb" --version | awk '$1 == "version:" { print $2 }')"
FERRET_TAG="$ferretdb_version" VERSION="$version" \
  bash "$(dirname "$0")/../add-standalone-launcher.sh" "$resources" "mac-$arch"
chmod +x "$resources/launch-wekan.command" "$resources/bundle/start-wekan.sh"
for executable in "$app/Contents/MacOS/WeKan" "$resources/caddy"; do
  test "$(lipo -archs "$executable")" = "$machine"
  codesign --force --sign - --timestamp=none "$executable"
done
plutil -lint "$app/Contents/Info.plist"

# Ad hoc signing keeps the app structurally valid on Apple Silicon. A public
# download still needs Developer ID signing and notarization to avoid Gatekeeper.
codesign --force --sign - --timestamp=none "$app"
codesign --verify --strict "$app"

# The Applications shortcut gives Finder a drop target inside the disk image.
ln -s /Applications "$scratch/layout/Applications"
# DiskImageMounter opens the volume on current macOS. The Finder layout is
# generated without a GUI session or deprecated bless commands.
python3 "$(dirname "$0")/dmg-layout.py" "$scratch/layout"
# Creating from a folder mounts under /Volumes, which can be unwritable
# on a build host. Keep each writable image on its own private mount point.
# Allow for HFS+ allocation, catalog entries and the journal.
size_kib="$(du -sk "$scratch/layout" | awk '{print $1}')"
size_mib=$((size_kib * 5 / 4096 + 128))
mkdir "$volume"
hdiutil create -quiet -size "${size_mib}m" -fs HFS+ -volname WeKan "$scratch/writable.dmg"
hdiutil attach -quiet -nobrowse -noautoopen -mountpoint "$volume" "$scratch/writable.dmg"
mounted=true
ditto "$scratch/layout" "$volume"
detach_volume
mounted=false
hdiutil convert -quiet "$scratch/writable.dmg" -format UDZO -o "$scratch/$name.dmg"
hdiutil verify -quiet "$scratch/$name.dmg"
( cd "$scratch" && shasum -a 256 "$name.dmg" > "$name.dmg.sha256sum" )
mv -f "$scratch/$name.dmg" "$scratch/$name.dmg.sha256sum" "$output/"
echo "$output/$name.dmg"
