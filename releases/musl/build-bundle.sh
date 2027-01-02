#!/usr/bin/env bash
# Rebuild a published Linux bundle for musl (Alpine and the other musl
# systems), inside Alpine, on a runner of the same CPU
# (.github/workflows/musl.yml). Like the BSD bundles (releases/bsd/), the
# bundle's JavaScript is the release's own; what changes is everything that
# was built for glibc:
#
#   - bundle/node becomes the musl Node.js of the same version, already
#     downloaded and checked against its SHASUMS256 into musl-tools/;
#   - bundle/node-runtime, the glibc libraries Node.js needed, goes, and
#     holds Alpine's libstdc++ and libgcc_s instead, which the musl Node.js
#     needs and a bare Alpine lacks;
#   - npm reinstalls programs/server here, so every native addon Meteor's own
#     server packages build is compiled against musl;
#   - the application's packages (programs/server/npm/node_modules) are not
#     what that install touches: their platform packages are swapped by
#     releases/platform-native-packages.mjs --libc musl, which removes the
#     glibc ones (sharp's @img/sharp-linux-*, @napi-rs/canvas-linux-*-gnu)
#     and adds sharp's @img/sharp-linuxmusl-* and canvas's -musl package,
#     sha512-checked. (v12.41-v12.44 removed the glibc ones from the wrong
#     directory and never added the musl ones, so sharp did not load.)
#   - check-addon-arch.mjs then reads every .node header, and the bundle is
#     started as a user starts it and must answer HTTP 200.
#
# FerretDB and the MongoDB Database Tools are static Go programs and stay.
#
#   bash releases/musl/build-bundle.sh <x64|arm64>
set -euo pipefail
arch="${1:?usage: build-bundle.sh <x64|arm64>}"
root="$PWD"
mkdir -p "$root/.tools/tmp"
export TMPDIR="$root/.tools/tmp"
export PATH="$root/musl-tools/bin:$PATH"
export DO_NOT_TRACK=1 npm_config_update_notifier=false

npm_config_prefix="$root/musl-tools" bash "$root/releases/use-release-npm.sh"
echo "Node.js on $(cat /etc/alpine-release 2>/dev/null || uname -sr) $(uname -m): $(node --version), npm $(npm --version)"
# This Node.js must be a musl one: glibcVersionRuntime is set only on glibc.
node -e 'const h = process.report.getReport().header; if (h.glibcVersionRuntime) { console.error(`glibc ${h.glibcVersionRuntime}: not a musl Node.js`); process.exit(1); }'
node -e 'if (process.arch !== process.argv[1]) { console.error(`node says ${process.arch}, expected ${process.argv[1]}`); process.exit(1); }' "$arch"

server="$root/bundle/programs/server"
bcrypt="$server/npm/node_modules/meteor/accounts-password/node_modules/bcrypt"
if [ -d "$bcrypt" ]; then
  (cd "$bcrypt" && npm install --omit=dev --no-save node-addon-api@^8 >/dev/null 2>&1 || true)
fi
node "$root/releases/prepare-bundle-npm.mjs" "$root/bundle"
(cd "$server" && bash "$root/releases/npm-retry.sh" npm install)
node "$root/releases/prune-build-only-modules.mjs" "$root/bundle"
node "$root/releases/bump-bundle-npm-deps.mjs" "$root/bundle"
node "$root/releases/bundle-trim.mjs" "$root/bundle" --transport sockjs --drop-legacy-client
node "$root/releases/prune-unreachable-npm.mjs" "$root/bundle"

rm -rf "$root/bundle/node-runtime"
cp "$root/musl-tools/bin/node" "$root/bundle/node"
# The musl Node.js is a C++ program linked against GCC's libstdc++ and
# libgcc_s, which a bare Alpine does not have (Error relocating ... node:
# _ZTVN10__cxxabiv117__class_type_infoE: symbol not found - every musl
# AppImage of v12.51). Keep these libraries private to the musl loader.
# Not a fixed pair: every library this Node.js names as NEEDED, except musl's
# own libc. The x86-64 one also needs libatomic, which g++ brought into the
# build container - so the bundle's smoke test passed here - and a bare
# Alpine lacks: "Error loading shared library libatomic.so.1" (every
# x86_64 musl AppImage of v12.53).
runtime="$root/bundle/node-runtime"
mkdir -p "$runtime"
# The desktop can run on Ubuntu even when /lib/ld-musl-* is absent.
loader=$(readelf -lW "$root/bundle/node" | sed -n 's/.*Requesting program interpreter: \(.*\)\]/\1/p')
case "$loader" in
  /lib/ld-musl-*.so.1) cp -L "$loader" "$runtime/ld-musl" ;;
  *) echo "Unexpected musl Node interpreter: $loader" >&2; exit 1 ;;
esac
cp "$root/releases/musl/"{run-node,exec-path.cjs,COPYRIGHT-musl} "$runtime/"
chmod +x "$runtime/run-node" "$runtime/ld-musl"
# The source ZIP can predate the portable musl launcher.
cp "$root/releases/ferretdb/start-wekan.sh" "$root/bundle/start-wekan.sh"
needed="$(readelf -dW "$root/bundle/node" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p')"
[ -n "$needed" ] || { echo "::error::readelf found no NEEDED libraries in bundle/node."; exit 1; }
gcc_libs=""
for lib in libstdc++.so.6 libgcc_s.so.1 $needed; do
  case "$lib" in libc.musl-*|ld-musl-*|libc.so) continue ;; esac
  [ -f "$runtime/$lib" ] && continue
  src="$(readlink -f "/usr/lib/$lib" 2>/dev/null || true)"
  [ -f "$src" ] || { echo "::error::this Alpine has no /usr/lib/$lib, which bundle/node needs (apk add libstdc++ libgcc libatomic)."; exit 1; }
  cp "$src" "$runtime/$lib"
  gcc_libs="$gcc_libs $lib"
done
echo "node-runtime:$gcc_libs"
{
  echo "${gcc_libs# } are GCC's runtime libraries, copied from"
  echo "Alpine Linux $(cat /etc/alpine-release 2>/dev/null || echo '(unknown)') packages:"
  apk info -v libstdc++ libgcc libatomic 2>/dev/null | sed 's/^/  /' || true
  echo
  echo "License: GPL-3.0-or-later WITH GCC-exception-3.1"
  echo "  https://www.gnu.org/licenses/gpl-3.0.txt"
  echo "  https://www.gnu.org/licenses/gcc-exception-3.1.txt"
  echo "Source: https://gitlab.alpinelinux.org/alpine/aports/-/tree/master/main/gcc"
  echo "  and https://gcc.gnu.org/"
} > "$runtime/NOTICE-libstdc++-libgcc.txt"
chmod +x "$root/bundle/node" "$root/bundle/ferretdb"
touch "$root/bundle/.ferretdb-default"

node "$root/releases/platform-native-packages.mjs" "$root/bundle" linux "$arch" --libc musl
node "$root/releases/check-addon-arch.mjs" "$root/bundle" "$arch" --platform linux --libc musl
# sharp must load here, with its musl package: thumbnails depend on it. It is
# an application package, so it resolves from programs/server/npm.
(cd "$server/npm" && "$root/bundle/node" -e 'require("sharp"); console.log("sharp loads on musl")')
bash "$root/releases/bsd/smoke.sh" "$root/bundle"
