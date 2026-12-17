#!/bin/bash
#
# install-node-for-arch.sh - install a target-CPU Node.js inside the build
# container, rebuild the bundle's native modules with it, and put that Node.js
# into the bundle.
#
# Run INSIDE the emulated container by the build-extra-arches job of
# .github/workflows/release-all.yml, which mounts the repository at /src and the
# bundle at /bundle.
#
# It lives in a file rather than inline in the workflow because it used to be
# inline, as `bash -c '...'`, and it contained apostrophes. A single-quoted
# shell argument cannot hold an apostrophe: the first one ENDED the string, the
# rest of the script became separate words, and ${NODE_ARCH} was left to be
# expanded by the RUNNER's shell instead of the container's - where it does not
# exist. So every one of these jobs asked nodejs.org for
# "node-v24.18.1-linux-.tar.xz", with an empty architecture, and died on the 404.
# A file has no quoting layer to get wrong, and `bash -n` can check it.
#
# Environment (all set by the workflow):
#   NODE_FULL   the exact version, e.g. v26.9.0
#   NODE_ARCH   what Node.js calls this CPU  (x86, armv7l, ppc64le, ...) - used
#               only to name the amd64 npm tarball
#   ARCH        what WeKan calls it          (i386, armhf, ppc64le, ...)
#   NODE_FROM   which source it came from: official (nodejs.org), unofficial
#               (unofficial-builds.nodejs.org) or node-patches
#               (wekan/node-patches) - see releases/resolve-node-source.sh
#   NODE_URL    the exact file to download
#   NODE_KIND   what that file is: tar.xz / tar.gz / binary
#   NODE_MEMBER the path to node inside the archive; empty when kind=binary
#   NODE_SHA256 the SHA256 that source published for the file at NODE_URL
#               All resolved on the HOST by the preflight step, so this does not
#               probe the network over an emulated CPU - and so the URL is right
#               even when the newest build FOR THIS CPU is an older release than
#               the newest release: a CPU can lag a version or two behind.

set -eux
# The caller (repack-bundle-for-arch.sh) mounts this repository's .tools/tmp as
# the container's /tmp and sets TMPDIR: the container's own /tmp is tiny.
: "${TMPDIR:?TMPDIR must be the mounted .tools/tmp}"
# Older macOS has no sha256sum; shasum -a 256 prints the same "hash  file" lines and takes -c.
command -v sha256sum >/dev/null 2>&1 || sha256sum() { shasum -a 256 "$@"; }

export DEBIAN_FRONTEND=noninteractive

bash "$(dirname "$0")/apt-install.sh" build-essential python3 curl xz-utils ca-certificates libatomic1 elfutils

# Only the node BINARY has to be for this CPU. npm is JavaScript, so it runs on
# whatever node executes it: it comes from the official amd64 tarball of the same
# version and drives this arch's node all the same. Only the node WeKan SHIPS is
# the target CPU's; the build-time npm need not be. (node-patches publishes the
# bare binary and no npm at all, which is why npm is fetched separately rather
# than taken from whatever archive the node came in.)
mkdir -p /opt/node/bin

# Download a file and check it against the SHA256 its source published.
#
# All three sources publish one - SHASUMS256.txt at nodejs.org and
# unofficial-builds, a .sha256sum sidecar at node-patches. The preflight read it
# and passed it here as NODE_SHA256, and the download is refused if it does not
# match: a binary this project cannot verify is not one it ships.
#
# A mismatch is retried before it is fatal. The overwhelmingly likely cause is a
# truncated or corrupted transfer - a CDN edge that served a partial file, a
# connection cut mid-stream - and that is fixed by asking again. What retrying
# must NOT do is give up quietly: if the file still does not match after
# DOWNLOAD_ATTEMPTS tries, the build stops, because at that point the file being
# served is not the file that was published and there is no reading of that
# worth continuing on.
DOWNLOAD_ATTEMPTS="${DOWNLOAD_ATTEMPTS:-3}"

download_and_verify() {
    url="$1"
    dest="$2"
    expected="${NODE_SHA256:-}"

    attempt=1
    while :; do
        rm -f "$dest"
        if ! bash "$(dirname "$0")/fetch.sh" -o "$dest" "$url"; then
            if [ "$attempt" -lt "$DOWNLOAD_ATTEMPTS" ]; then
                echo "Download of $(basename "$url") failed (attempt ${attempt}/${DOWNLOAD_ATTEMPTS}); retrying."
                attempt=$((attempt + 1))
                sleep 5
                continue
            fi
            echo "install-node-for-arch.sh: could not download ${url} after ${DOWNLOAD_ATTEMPTS} attempts." >&2
            exit 1
        fi

        if [ -z "$expected" ]; then
            echo "No published SHA256 for $(basename "$url") - ${NODE_FROM} publishes none, so this download is unverified."
            return 0
        fi

        got="$(sha256sum "$dest" | cut -d' ' -f1)"
        if [ "$got" = "$expected" ]; then
            echo "SHA256 verified against ${NODE_FROM}: ${got}"
            return 0
        fi

        echo "SHA256 mismatch on $(basename "$url") (attempt ${attempt}/${DOWNLOAD_ATTEMPTS})." >&2
        echo "  published: ${expected}" >&2
        echo "  got:       ${got}" >&2
        if [ "$attempt" -lt "$DOWNLOAD_ATTEMPTS" ]; then
            echo "  Most likely a truncated transfer; downloading again." >&2
            attempt=$((attempt + 1))
            sleep 5
            continue
        fi
        echo "install-node-for-arch.sh: $(basename "$url") still does not match its published SHA256 after ${DOWNLOAD_ATTEMPTS} attempts. The file being served is not the file that was published. Not building." >&2
        exit 1
    done
}

# The Node.js for THIS CPU, from whichever of the three sources the preflight
# picked, verified against the SHA256 that source published.
#
# The two SHAPES the sources publish are the only difference that reaches this
# script: nodejs.org and unofficial-builds publish a TARBALL of the whole
# distribution, node-patches publishes the BARE binary. NODE_KIND says which and
# NODE_MEMBER names the node inside an archive - both resolved on the host, so
# nothing is guessed from the URL here.
download_and_verify "$NODE_URL" "$TMPDIR/node-download"

case "${NODE_KIND:-binary}" in
    binary)
        cp "$TMPDIR/node-download" /opt/node/bin/node
        ;;
    tar.xz|tar.gz|tar)
        mkdir -p "$TMPDIR/nodedist"
        # -xf and let tar detect the compression: unofficial-builds publishes
        # .tar.gz beside .tar.xz and either may be what was resolved.
        if ! tar -xf "$TMPDIR/node-download" -C "$TMPDIR/nodedist" "${NODE_MEMBER}"; then
            echo "install-node-for-arch.sh: ${NODE_MEMBER} is not in the archive" \
                 "from ${NODE_FROM} (${NODE_URL})." >&2
            exit 1
        fi
        cp "$TMPDIR/nodedist/${NODE_MEMBER}" /opt/node/bin/node
        ;;
    *)
        echo "install-node-for-arch.sh: unknown NODE_KIND '${NODE_KIND}'. The" \
             "preflight (check-arch-binaries.sh) sets it; a kind this script" \
             "does not unpack is a bug there, not something to guess at." >&2
        exit 1
        ;;
esac
chmod +x /opt/node/bin/node
rm -f "$TMPDIR/node-download"
# npm from the official amd64 tarball of the same version - JavaScript, so it runs
# on this arch's node just as well. The tarball is a build-time tool, not what
# WeKan ships; the shipped node is the target CPU's, above.
bash "$(dirname "$0")/fetch.sh" -o "$TMPDIR/npm.tar.xz" \
    "https://nodejs.org/dist/${NODE_FULL}/node-${NODE_FULL}-linux-x64.tar.xz"
mkdir -p "$TMPDIR/npm"
tar -xJf "$TMPDIR/npm.tar.xz" -C "$TMPDIR/npm" --strip-components=1
cp -a "$TMPDIR/npm"/lib /opt/node/
cp -a "$TMPDIR/npm"/bin/npm "$TMPDIR/npm"/bin/npx /opt/node/bin/
# Removed here, in the container: on Linux the host could not, they are root's.
rm -rf "$TMPDIR/nodedist" "$TMPDIR/npm" "$TMPDIR/npm.tar.xz"

export PATH=/opt/node/bin:$PATH

# Under QEMU, LoongArch Node can print its version and then segfault when
# V8 runs JavaScript. Disable JIT compilation for the repack and npm's child
# processes. The release launcher and copied Node binary keep their defaults.
if [ "$ARCH" = loong64 ]; then
    export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--jitless"
fi

# Execute JavaScript before npm so a binary that only prints its version
# cannot silently pass the build's runtime check.
if ! node -p process.version; then
    echo "install-node-for-arch.sh: the Node.js binary for ${ARCH} does not run" \
         "in a ${ARCH} container. It came from ${NODE_FROM}; it is either built" \
         "for the wrong CPU or truncated." >&2
    exit 1
fi

npm_config_prefix=/opt/node bash "$(dirname "$0")/use-release-npm.sh"

node "$(dirname "$0")/prepare-bundle-npm.mjs" /bundle

# In jitless mode node-gyp's HTTP client cannot download headers because it
# needs WebAssembly. Give node-gyp verified headers for the exact Node version.
if [ "$ARCH" = loong64 ]; then
    headers_dir="$(mktemp -d "$TMPDIR/node-headers.XXXXXX")"
    trap 'rm -rf -- "$headers_dir"' EXIT
    headers_archive="node-${NODE_FULL}-headers.tar.gz"
    headers_base="https://nodejs.org/dist/${NODE_FULL}"
    bash "$(dirname "$0")/fetch.sh" -o "$headers_dir/SHASUMS256.txt" "$headers_base/SHASUMS256.txt"
    headers_sha="$(awk -v file="$headers_archive" '$2 == file { print $1 }' "$headers_dir/SHASUMS256.txt")"
    if [[ ! "$headers_sha" =~ ^[0-9a-f]{64}$ ]]; then
        echo "No valid published SHA256 for ${headers_archive}." >&2
        exit 1
    fi
    NODE_FROM=nodejs.org NODE_SHA256="$headers_sha" \
        download_and_verify "$headers_base/$headers_archive" "$headers_dir/$headers_archive"
    tar -xzf "$headers_dir/$headers_archive" -C "$headers_dir" --strip-components=1
    test -f "$headers_dir/include/node/node.h"
    export npm_package_config_node_gyp_nodedir="$headers_dir"
fi

# Retried when the registry or github.com 5xxes: this install is an hour into an
# emulated build, and a network blip here throws that hour away. Real errors are
# not retried - see releases/npm-retry.sh.
bash "$(dirname "$0")/npm-retry.sh" npm install

# That install brought node-gyp's whole tree along to compile native modules,
# and this bundle compiles none - every native module in it is a prebuilt .node.
# Drop it before the .zip is made, so a scan of what was shipped does not report
# npm's `tar` and networking stack as content of a bundle that cannot run them.
node "$(dirname "$0")/prune-build-only-modules.mjs" /bundle
# And put back the one thing that install undoes: meteor-dev-bundle pins
# underscore 1.13.7, which npm reinstalls over the bumped copy the amd64 bundle
# came with. The meteor/ tree it does not touch, so this pass is a small one.
node "$(dirname "$0")/bump-bundle-npm-deps.mjs" /bundle
# And drop what this bundle cannot use: uWebSockets.js (WeKan runs sockjs, and
# ddp-server requires that module only inside the uws transport's setup() - 121M
# of prebuilt binaries for other OS/CPU/ABI combinations), the legacy client
# build, and the source maps only a debugger reads.
trim_args=()
if [ "${1:-}" = --modules-only ]; then
    trim_args=(--trim-prebuilds --platform linux --arch "$NODE_ARCH")
fi
node "$(dirname "$0")/bundle-trim.mjs" /bundle --transport sockjs --drop-legacy-client "${trim_args[@]}"
# And the npm tree rspack cannot tree-shake: only what it can prove is unreachable.
node "$(dirname "$0")/prune-unreachable-npm.mjs" /bundle
# sharp (attachment thumbnails): the amd64 bundle this one came from has only
# @img/sharp-linux-x64, which cannot load here. Add this CPU's package, or keep
# the WebAssembly fallback where sharp publishes none (i386, loong64), and check
# every native addon's header. `process.arch` of THIS node is the name sharp
# itself looks up: arm for armv6/armv7/armhf, ppc64 for ppc64le, ia32 for i386.
node "$(dirname "$0")/platform-native-packages.mjs" /bundle linux "$(node -p process.arch)"

# The native arm64 job embeds and records its own verified runtime on the host.
if [ "${1:-}" = --modules-only ]; then exit 0; fi

# Bundle the target-arch Node.js for the self-contained launcher. /bundle is the
# host's bundle/ directory, mounted by the workflow.
cp /opt/node/bin/node /bundle/node
chmod +x /bundle/node
# Its symbol table and debug data (~33 MB), as for every other bundle. In this
# target container the native strip knows the CPU; eu-strip is used if present.
bash "$(dirname "$0")/strip-node.sh" /bundle/node
python3 "$(dirname "$0")/bundle-node-runtime.py" /bundle/node

# #6458: replace the inherited amd64 qemu-user with this arch's own same-arch
# qemu-user (from the target-arch distribution, so it runs on this arch), used
# by bundle/cpu-exec to emulate CPU features a binary needs but the host CPU
# lacks. Tolerant: if the package is unavailable on this arch, the bundle just
# ships without it - cpu-exec then falls back to a system qemu-user, or reports.
#
# It is the ONE thing here taken from the CONTAINER rather than downloaded built
# for the target, so it is the one thing a container that is not the target's own
# CPU must not contribute. SAME_ARCH_CONTAINER=false says this is such a build:
# the armv6 bundle is assembled in Debian's arm/v7 (armhf) container, because
# Debian publishes no ARMv6 port and the armel one cannot run a hard-float node.
# There `uname -m` is armv7l, so this would drop an ARMv7 qemu-armv7l into an
# ARMv6 bundle - a binary a Raspberry Pi 1 cannot execute, under a name its
# cpu-exec (which looks for qemu-armv6l) would never ask for anyway. Ship
# without it and let cpu-exec fall back, which is what it is written to do.
rm -f /bundle/qemu-x86_64
if [ "${SAME_ARCH_CONTAINER:-true}" != "true" ]; then
    echo "Bundle ${ARCH} is built in a $(uname -m) container that is not its own CPU; no qemu-user is bundled (cpu-exec falls back to the system one)."
elif apt-get install -y -q qemu-user-static >/dev/null 2>&1 &&
   [ -x "/usr/bin/qemu-$(uname -m)-static" ]; then
    cp "/usr/bin/qemu-$(uname -m)-static" "/bundle/qemu-$(uname -m)"
    chmod +x "/bundle/qemu-$(uname -m)"
    echo "Bundled qemu-$(uname -m) for cpu-exec."
else
    echo "qemu-user-static not available for $(uname -m); bundle ships without a bundled qemu-user."
fi
