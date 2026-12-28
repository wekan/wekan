#!/bin/bash
#
# expected-assets.sh <version> - every asset a complete WeKan release carries.
#
# Prints one line per PRIMARY asset:
#
#   <kind> <selector> <asset-name> <sums|bothsums|nosums>
#
# `kind` says WHICH build makes it, and that is the interesting part here,
# because only ONE of them runs Meteor:
#
#   meteor     wekan-<v>-amd64.zip. The Meteor build. Everything else below is
#              this bundle, repacked.
#   repack     ARM64, Windows and macOS - the amd64 bundle with a different
#              Node.js and its native modules rebuilt, each on its own runner.
#   extra      the six architectures nobody else builds for, repacked under
#              QEMU by releases/repack-bundle-for-arch.sh.
#   appimage   AppImage.yml
#   android    android.yml
#   musl       musl.yml
#   mac        mac.yml
#   windows    windows.yml
#   flatpak    Flatpak.yml
#   sbom       CycloneDX inventory from the tagged npm manifests
#   sandstorm  the standard and Bun AOT packages
#   snap       the wekan snaps; variant the wekan-ondra
#              snaps (see the end)
#
# `selector` is what the matching workflow's `only` input filters its matrix on.
#
# CHECKSUMS are derived, not listed: every bundle is published with a
# `<name>.sha256sum` beside it, so `sums` means "and that as well", and an asset
# counts as present only when both are there. AppImage and Flatpak use
# `bothsums` to require the MD5 sidecar as well. A bundle whose checksum upload
# failed is a half-published release.
#
# `nosums` is for the Sandstorm .spk, which is signed rather than checksummed,
# for the snaps, which the Snap Store verifies, and for the standalone SBOM.
#
# NOTE ON OLD RELEASES: the .sha256sum files were added during v10.58's
# development, so v10.57 and earlier carry none. Asking this about one of those
# will report every bundle missing, which is true as stated - they are missing
# their checksums - but it is not a reason to rebuild them. Point it at the
# release being built.

set -euo pipefail

v="${1:?usage: expected-assets.sh <version> [--published-assets [owner/repo]]   e.g. 10.58}"

version_at_least() {
    [ "$(printf '%s\n%s\n' "$1" "$v" | sort -V | head -n1)" = "$1" ]
}

echo "meteor amd64 wekan-${v}-amd64.zip sums"

# release-all.yml: build-arm64, build-win64, build-win-arm64, build-mac-arm64.
# Each starts from
# the amd64 bundle and runs on its own kind of runner, so they are not the
# emulated repack below and cannot be built by it.
echo "repack arm64 wekan-${v}-arm64.zip sums"
echo "repack win64 wekan-${v}-win64.zip sums"
echo "repack win-arm64 wekan-${v}-win-arm64.zip sums"
echo "repack mac-arm64 wekan-${v}-mac-arm64.zip sums"

# release-all.yml: build-extra-arches. The matrix, and it must match that job's
# - if an architecture is added there and not here, this will not notice it is
# missing.
for arch in s390x ppc64le riscv64 i386 armv6 armhf loong64; do
    echo "extra ${arch} wekan-${v}-${arch}.zip sums"
done

# AppImage.yml / Flatpak.yml. WeKan-, not wekan-: those two name their assets
# with the display capitalisation.
appimage_arches="x86_64 aarch64"
if version_at_least 10.78; then
    appimage_arches="$appimage_arches i686 armhf"
fi
if version_at_least 12.41; then
    appimage_arches="$appimage_arches x86_64-musl aarch64-musl"
fi
for arch in $appimage_arches; do
    echo "appimage ${arch} WeKan-${v}-${arch}.AppImage bothsums"
done
for arch in arm64 amd64; do
    echo "mac ${arch} WeKan-${v}-mac-${arch}.dmg sums"
done
for arch in x86_64 aarch64; do
    echo "flatpak ${arch} WeKan-${v}-${arch}.flatpak bothsums"
done

# The single EXE is the win64 launcher with the win64 ZIP appended, so it
# exists exactly when that ZIP does. Windows ARM64 has no single EXE: the
# launcher is compiled for x64 only.
echo "windows win64 WeKan-${v}-win64.exe sums"

echo "sandstorm sandstorm wekan-${v}-sandstorm.spk nosums"
# Earlier tags lack both the AOT build and its grain launcher.
if version_at_least 14.09; then
    echo "sandstorm aot wekan-${v}-sandstorm-aot.spk nosums"
fi

if version_at_least 13.31; then
    echo "sbom cyclonedx wekan-${v}-sbom.cdx.json nosums"
fi

# The snaps. A snap is not checksummed beside it; the store verifies it.
#   snap     wekan, from release-all.yml's snap-native (amd64, arm64) and
#            snap-launchpad (the other four). Not built here: "Release all
#            missing" retries those jobs of the release (its recover job).
#   variant  wekan-ondra on EVERY architecture wekan has (wekan-gantt-gpl
#            is no longer published: its users moved to the wekan snap):
#            snap-variants builds amd64 and arm64, each snap-launchpad
#            leg makes the other four from its wekan snap. Buildable here: the
#            release's own wekan snap renamed (releases/snap-rename.sh). The
#            selector is <name>:<arch>.
#
#            From v13.30, the first release whose snap-launchpad makes them.
#            NOT for the releases before it: "Release all missing" would then
#            upload, say, wekan-ondra 13.20 for armhf AFTER 13.29 - a newer
#            revision NUMBER of an older version - and "Push Snap to Store"
#            releases the highest revision of each architecture, so stable
#            would go back to 13.20 there.
snap_arches="amd64 arm64 armhf ppc64el s390x riscv64"
variant_arches="amd64 arm64"
if version_at_least 13.30; then
    variant_arches=$snap_arches
fi
for arch in $snap_arches; do
    echo "snap wekan:${arch} wekan_${v}_${arch}.snap nosums"
done
for name in wekan-ondra; do
    for arch in $variant_arches; do
        echo "variant ${name}:${arch} ${name}_${v}_${arch}.snap nosums"
    done
done

# Bun has a separate ESM build; its catalog is also the workflow matrix.
python3 - "$v" "$(dirname "$0")/bun/targets.json" <<'PYBUN'
import json, sys
for item in json.load(open(sys.argv[2])):
    target = item['target']
    print(f'bun {target} wekan-{sys.argv[1]}-bun-{target}.zip sums')
PYBUN
python3 "$(dirname "$0")/bun/assets.py" aot-expected "v$v"
# These releases have an exact Node.js build staged for FreeBSD ARM64.
# Their hosted jobs skipped this target before that runtime was available.
staged_freebsd_arm64=false
case "$v" in
    13.56|13.57|13.58|13.62|13.63|13.64|13.65|13.66|13.67|13.68)
        staged_freebsd_arm64=true
        ;;
esac

# The scan, plan and final check run from the recovery checkout. Only the
# release tag tells us whether the staged FreeBSD runtime fits this bundle.
# Standalone inventory generation stays offline when no repo is supplied.
if [ "${2:-}" = --published-assets ] && [ -n "${3:-}" ] && version_at_least 13.67; then
    [[ "$v" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]] || exit 2
    dockerfile=$(gh api "repos/$3/contents/Dockerfile?ref=v$v" -H 'Accept: application/vnd.github.raw+json')
    node_version=$(sed -nE 's/^[[:space:]]*(ENV[[:space:]]+)?NODE_VERSION=v([0-9]+\.[0-9]+\.[0-9]+)([[:space:]].*)?$/\2/p' <<< "$dockerfile")
    if ! [[ "$node_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        echo "::error::Cannot determine the Node.js version for v$v from its Dockerfile." >&2
        exit 1
    fi
    staged_freebsd_arm64=false
    if [ "$node_version" = 26.15.0 ]; then
        staged_freebsd_arm64=true
    fi
fi
if [ "$staged_freebsd_arm64" = true ]; then
    echo "bsd freebsd-arm64 wekan-${v}-freebsd-arm64.zip sums"
    echo "single-file freebsd-arm64 wekan-${v}-freebsd-arm64-single-file sums"
fi

# When the caller supplies the published inventory on stdin, include the
# single-file outputs with published inputs, published sidecars or known
# staged recovery builds.
published=""
if [ "${2:-}" = --published-assets ]; then
    published=$(cat)
fi
if [ "${2:-}" = --published-assets ] || [ "$v" = 13.56 ] || [ "$v" = 13.67 ]; then
    python3 "$(dirname "$0")/bun/assets.py" single-file-expected "v$v" <<< "$published"
fi
if [ "${2:-}" = --published-assets ] || [ "$v" = 13.67 ]; then
    # BSD builds may be skipped when their Node.js is unavailable. An
    # already published ZIP or SEA sidecar establishes the ZIP is expected.
    printf '%s\n' "$published" | python3 -c '
import json
import sys

version, catalog, staged_freebsd_arm64 = sys.argv[1:]
published = set(sys.stdin.read().splitlines())
with open(catalog, encoding="utf-8") as source:
    for row in json.load(source):
        target = row["target"]
        if staged_freebsd_arm64 == "true" and target == "freebsd-arm64":
            continue
        prefix = f"wekan-{version}-{target}"
        archive = prefix + ".zip"
        executable = prefix + "-single-file"
        names = {archive, executable, archive + ".sha256sum", executable + ".sha256sum"}
        staged = version == "13.67" and target in {"freebsd-x64", "openbsd-x64", "netbsd-x64"}
        if staged or names & published:
            print(f"bsd {target} {archive} sums")
' "$v" "$(dirname "$0")/bsd/targets.json" "$staged_freebsd_arm64"

    # Node SEA builds may be skipped for an unsupported binary. Count a
    # published single file or checksum as a commitment to publish its pair.
    # v13.58 built all three Windows targets, then failed their smoke gates.
    # A verified input pair for those targets also makes recovery actionable.
    printf '%s\n' "$published" | python3 -c '
import json
import sys

version, catalog, staged_freebsd_arm64 = sys.argv[1:]
published = set(sys.stdin.read().splitlines())
with open(catalog, encoding="utf-8") as source:
    for row in json.load(source):
        target = row["target"]
        extension = ".exe" if target.startswith("win") else ""
        name = f"wekan-{version}-{target}-single-file{extension}"
        if staged_freebsd_arm64 == "true" and target == "freebsd-arm64":
            continue
        archive = row["zip"].format(version=version)
        # The cancelled v13.67 run left these verified builds staged locally.
        staged = version == "13.67" and target in {
            "amd64", "arm64", "mac-arm64", "mac-x64",
            "riscv64", "ppc64le", "s390x", "win64", "win-arm64",
            "armhf", "armv6", "armv7", "i386", "win32",
            "loong64", "android-arm64", "android-x64",
            "freebsd-x64", "netbsd-x64", "openbsd-x64",
        }
        # These native jobs can skip unavailable runtimes. A partial upload
        # or a published executable establishes that the ZIP was built.
        if target in {"mac-x64", "win32", "armv7"} and (version == "13.67" or published.intersection(
            {archive, archive + ".sha256sum", name, name + ".sha256sum"}
        )):
            kind = "extra" if target == "armv7" else "repack"
            print(f"{kind} {target} {archive} sums")
        windows_recovery = (
            version == "13.58"
            and target in {"win64", "win-arm64", "win32"}
            and {archive, archive + ".sha256sum"} <= published
        )
        if staged or windows_recovery or name in published or name + ".sha256sum" in published:
            print(f"single-file {target} {name} sums")
' "$v" "$(dirname "$0")/single-file/targets.json" "$staged_freebsd_arm64"
fi

# Termux and musl bundles use the same target catalogs as their workflows.
if version_at_least 12.41; then
    for kind in android musl; do
        python3 - "$v" "$kind" "$(dirname "$0")/$kind/targets.json" <<'PYTARGETS'
import json, sys
version, kind, path = sys.argv[1:]
with open(path) as catalog:
    for item in json.load(catalog):
        target = item['target']
        print(f'{kind} {target} wekan-{version}-{target}.zip sums')
PYTARGETS
    done
fi
