#!/bin/bash
# Wrap a native macOS release bundle in a drag-install disk image.
set -euo pipefail

if [ "$#" -ne 5 ] || [[ "$5" != prepare && "$5" != finish ]]; then
  echo "Usage: $0 BUNDLE_DIR VERSION arm64|amd64 OUTPUT_DIR prepare|finish" >&2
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
# Finish running downloaded build tools before the signing key is imported.
if [ "$5" = prepare ]; then
  resources="$app/Contents/Resources"
  mkdir -p "$resources" "$app/Contents/MacOS"
  sips -s format icns "$(dirname "$0")/../../public/android-chrome-512x512.png" \
    --out "$resources/WeKan.icns" >/dev/null
  cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>WeKan</string>
  <key>CFBundleExecutable</key><string>WeKan</string>
  <key>CFBundleIdentifier</key><string>org.wekan.wekan</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>WeKan.icns</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
  ditto "$source_bundle" "$resources/bundle"
  echo "WeKan-${version}-mac-${arch}.dmg" > "$resources/bundle/wekan-asset.txt"
  rm -f "$resources/bundle/caddy" "$resources/bundle/Caddy-LICENSE.txt" \
    "$resources/bundle/run-wekan.cjs" "$resources/bundle/standalone-service.cjs" \
    "$resources/bundle/standalone-updates.cjs" "$resources/bundle/launcher-release.json"
  cp "$(dirname "$0")/launch-wekan.command" "$resources/"

  if [ ! -x "$resources/bundle/WeKanDesktop" ]; then
    bash "$(dirname "$0")/../desktop/build.sh" "$resources/bundle" "mac-$arch"
  fi
  mv "$resources/bundle/WeKanDesktop" "$app/Contents/MacOS/WeKan"

  ferretdb_version="$("$resources/bundle/ferretdb" --version | awk '$1 == "version:" { print $2 }')"
  FERRET_TAG="$ferretdb_version" VERSION="$version" \
    bash "$(dirname "$0")/../add-standalone-launcher.sh" "$resources" "mac-$arch"
  chmod +x "$resources/launch-wekan.command" "$resources/bundle/start-wekan.sh"
  for executable in "$app/Contents/MacOS/WeKan" "$resources/caddy"; do
    test "$(lipo -archs "$executable")" = "$machine"
  done
  plutil -lint "$app/Contents/Info.plist"

  # The Applications shortcut gives Finder a drop target inside the disk image.
  ln -s /Applications "$scratch/layout/Applications"
  # DiskImageMounter opens the volume on current macOS. The Finder layout is
  # generated without a GUI session or deprecated bless commands.
  python3 "$(dirname "$0")/dmg-layout.py" "$scratch/layout"
  test ! -e "$output/layout"
  mv "$scratch/layout" "$output/layout"
  exit 0
fi

mv "$output/layout" "$scratch/layout"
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
mv -f "$scratch/$name.dmg" "$output/"
echo "$output/$name.dmg"
