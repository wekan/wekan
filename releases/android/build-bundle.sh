#!/usr/bin/env bash
# Rebuild a published Linux bundle for Android, inside Termux's own image on a
# runner of the same CPU (.github/workflows/android.yml). Like the musl and
# BSD bundles, the JavaScript is the release's own; what changes:
#
#   - bundle/node becomes wekan/node-patches' node-android-<cpu> (Node.js of
#     the same version, built with the NDK and its C++ library linked in),
#     already downloaded and checked against its SHA256 as android-tools/node;
#   - bundle/node-runtime, glibc libraries, goes;
#   - npm reinstalls programs/server here, run BY that Node.js, so every native
#     addon Meteor's own server packages build is compiled for Node 26 on
#     Android (Bionic);
#   - sharp, an application package (programs/server/npm/node_modules), loses
#     the glibc platform packages it came with and is built from source
#     against Termux's libvips - which a user therefore installs too (pkg
#     install libvips), as for the Bun Android bundle. Should that build fail,
#     sharp runs as WebAssembly (@img/sharp-wasm32, in every bundle) and the
#     log says so. (Until v12.44 the glibc packages were removed from
#     programs/server/node_modules, where they are not, and sharp was never
#     built.)
#   - every addon's architecture is checked, sharp must load, and the bundle
#     must start and answer HTTP 200.
#
# FerretDB and the MongoDB Database Tools are static Go programs and run on
# Android's Linux kernel as they are.
#
#   bash releases/android/build-bundle.sh <arm64|x64|arm|ia32>
set -euo pipefail
arch="${1:?usage: build-bundle.sh <arm64|x64|arm|ia32>}"
root="$PWD"
. "$root/releases/tools-env.sh"
export DO_NOT_TRACK=1 npm_config_update_notifier=false

# Termux has no /usr/bin/env: a `#!/usr/bin/env node` script runs only through
# termux-exec, an LD_PRELOAD library that Termux's `login` exports. The
# workflow starts bash directly, not through login, so bcrypt's install
# script failed: "sh: 1: node-gyp-build: not found" (v12.53). Export it the
# way login does, and keep it only if a program still starts with it.
if [ -z "${LD_PRELOAD:-}" ] && [ -n "${PREFIX:-}" ]; then
  for lib in "$PREFIX/lib/libtermux-exec-ld-preload.so" "$PREFIX/lib/libtermux-exec.so"; do
    if [ -f "$lib" ]; then
      if LD_PRELOAD="$lib" sh -c true >/dev/null 2>&1; then export LD_PRELOAD="$lib"; fi
      break
    fi
  done
fi
echo "termux-exec: ${LD_PRELOAD:-<none>}"

node="$root/android-tools/node"
# The workflow made it executable before Docker; Termux's user does not own
# the bind mount and may not chmod it (v12.43-v12.44 stopped here).
[ -x "$node" ] || chmod +x "$node"
echo "Node.js on Android $(getprop ro.build.version.release 2>/dev/null || uname -sr) $(uname -m): $("$node" --version)"
"$node" -e 'if (process.platform !== "android") { console.error(`node says ${process.platform}, expected android`); process.exit(1); }'
"$node" -e 'if (process.arch !== process.argv[1]) { console.error(`node says ${process.arch}, expected ${process.argv[1]}`); process.exit(1); }' "$arch"

# Bootstrap the pinned npm with Termux's npm running on the target Node.js.
npm_cli="$(dirname "$(readlink -f "$(command -v npm)")")/npm-cli.js"
[ -f "$npm_cli" ] || npm_cli="$PREFIX/lib/node_modules/npm/bin/npm-cli.js"
npm_config_prefix="$root/android-tools" bash "$root/releases/use-release-npm.sh" "$node" "$npm_cli"
npm_cli="$root/android-tools/lib/node_modules/npm/bin/npm-cli.js"
npm() { "$node" "$npm_cli" "$@"; }
export -f npm 2>/dev/null || true
# npm-retry.sh is a new bash: it is given the command itself, "$node"
# "$npm_cli", never the npm function above. The function reaches it through
# export -f, but $node and $npm_cli do not, and under its set -u v13.04's
# Android bundles all died there with "environment: node: unbound variable".

server="$root/bundle/programs/server"
appmods="$server/npm/node_modules"
rm -rf "$appmods/@img/sharp-linux-"* "$appmods/@img/sharp-libvips-linux-"* \
  "$appmods/@napi-rs/canvas-linux-"*
bcrypt="$server/npm/node_modules/meteor/accounts-password/node_modules/bcrypt"
if [ -d "$bcrypt" ]; then
  (cd "$bcrypt" && npm install --omit=dev --no-save node-addon-api@^8 >/dev/null 2>&1 || true)
fi
# Every rebuild directory declares the reviewed native installers it holds,
# so npm 12 runs their install scripts (releases/prepare-bundle-npm.mjs). A
# bundle released before that was declared blocked them: argon2 and bcrypt
# have no Android prebuild, were never compiled, and WeKan did not start. It
# is idempotent, so a bundle already prepared is left as it is.
"$node" "$root/releases/prepare-bundle-npm.mjs" "$root/bundle"
(cd "$server" && bash "$root/releases/npm-retry.sh" "$node" "$npm_cli" install)
# accounts-password requires both at startup with no fallback. Load them here
# with Android's Node.js, so a missing addon stops the build with its name -
# check-addon-arch below passes Linux prebuilds, which Android does not load.
(cd "$server/npm/node_modules/meteor/accounts-password" && "$node" -e '
for (const name of ["argon2", "bcrypt"]) {
  try { require(name); console.log(`${name} loads on Android`); }
  catch (error) { console.error(`::error::${name} has no Android addon: ${error.message.split("\n")[0]}`); process.exit(1); }
}')
# sharp has no Android prebuilt: built from source against Termux's libvips.
# Sharp declares its build tools as devDependencies. Install them separately
# so npm's --omit=dev leaves them available to Sharp and its gyp subprocesses.
if ! (
  sharp_tools="$(mktemp -d "$TMPDIR/android-sharp.XXXXXX")" || exit 1
  trap 'rm -rf "$sharp_tools"' EXIT
  printf '%s\n' '{"private":true}' > "$sharp_tools/package.json" &&
    bash "$root/releases/npm-retry.sh" "$node" "$npm_cli" install \
      --prefix "$sharp_tools" --no-save --omit=dev --ignore-scripts \
      node-addon-api@8.9.2 node-gyp@13.2.0 &&
    "$node" "$sharp_tools/node_modules/.bin/node-gyp" install --devdir "$sharp_tools/headers" &&
    node_headers="$sharp_tools/headers/$("$node" -p process.versions.node)" &&
    # Like Termux's common.gypi patch, omit the NDK-only cpufeatures include.
    sed -i.bak "s|, '-I<(android_ndk_path)/sources/android/cpufeatures'||" \
      "$node_headers/include/node/common.gypi" &&
    rm "$node_headers/include/node/common.gypi.bak" &&
    # node-addon-api's gyp paths are relative to the build directory. Build
    # outside the bundle so that generated makefiles and objects stay in scratch.
    cp -R "$appmods/sharp" "$sharp_tools/sharp" &&
    cd "$sharp_tools/sharp" &&
    PATH="$root/android-tools:$sharp_tools/node_modules/.bin:$PATH" \
      NODE_PATH="$sharp_tools/node_modules:$appmods${NODE_PATH:+:$NODE_PATH}" \
      npm_package_config_node_gyp_nodedir="$node_headers" \
      "$node" install/build.js &&
    mkdir -p "$appmods/sharp/src/build/Release" &&
    cp src/build/Release/sharp-android-"$arch"-*.node "$appmods/sharp/src/build/Release/"
); then
  echo "::warning::sharp could not be built against Termux's libvips here; it runs as WebAssembly (@img/sharp-wasm32)."
fi
"$node" "$root/releases/prune-build-only-modules.mjs" "$root/bundle"
"$node" "$root/releases/bump-bundle-npm-deps.mjs" "$root/bundle"
"$node" "$root/releases/bundle-trim.mjs" "$root/bundle" --transport sockjs --drop-legacy-client
"$node" "$root/releases/prune-unreachable-npm.mjs" "$root/bundle"

rm -rf "$root/bundle/node-runtime"
cp "$node" "$root/bundle/node"
for f in "$root/bundle/node" "$root/bundle/ferretdb"; do [ -x "$f" ] || chmod +x "$f"; done
touch "$root/bundle/.ferretdb-default"

"$root/bundle/node" "$root/releases/check-addon-arch.mjs" "$root/bundle" "$arch" --platform linux
# An application package: it resolves from programs/server/npm.
(cd "$server/npm" && "$root/bundle/node" <<'NODE'
const assert = require('node:assert/strict');
const sharp = require('sharp');

async function smoke() {
  const input = { create: { width: 4, height: 4, channels: 3, background: '#ff0000' } };
  const { data, info } = await sharp(input).resize(2, 2).png().toBuffer({ resolveWithObject: true });
  assert.equal(info.format, 'png');
  assert.equal(info.width, 2);
  assert.equal(info.height, 2);
  assert.ok(data.length > 0);
  console.log(`sharp resized and encoded a PNG on Android (${sharp.versions.sharp}, libvips ${sharp.versions.vips})`);
}

smoke().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
NODE
)
bash "$root/releases/bsd/smoke.sh" "$root/bundle"
