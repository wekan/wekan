#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/../tools-env.sh"   # temporary files and downloads go to .tools/tmp
root=$(pwd)
export TMPDIR="$root/.tools/tmp"
mkdir -p "$TMPDIR"
: "${TARGET:?}" "${TARGET_PLATFORM:?}" "${TARGET_ARCH:?}" "${RELEASE_TAG:?}"
node releases/bun/rebuild.mjs bundle
# Native builds are complete. Trim before all smoke gates and archive creation.
node releases/prune-build-only-modules.mjs bundle
node releases/bump-bundle-npm-deps.mjs bundle
node releases/bundle-trim.mjs bundle --keep-maps --trim-prebuilds --native-rebuilt \
  --platform "$TARGET_PLATFORM" --arch "$TARGET_ARCH"
node releases/bun/run-native-check.mjs "$root/bundle" "$TARGET_PLATFORM" "$TARGET_ARCH"
if [ -n "${BUN_SMOKE_MONGO_URL:-}" ]; then
  # The database was up when the workflow started it, a minute of building
  # ago. Make sure it still is, so a database that died is reported as that
  # and not as WeKan failing to start ("Topology is closed", v12.56).
  # It holds nothing but this smoke test's data, so a database that is gone is
  # replaced once - after its log is shown - rather than failing the bundle.
  if ! node releases/bun/wait-mongo.mjs "$BUN_SMOKE_MONGO_URL" 30; then
    command -v docker >/dev/null 2>&1 || exit 1
    docker ps -a --filter name=bun-smoke-mongo || true
    docker logs bun-smoke-mongo 2>&1 | tail -n 80 || true
    echo "::warning::the smoke-test MongoDB was gone; starting a new one once."
    mongo_image="${BUN_SMOKE_MONGO_IMAGE:-}"
    if [ -z "$mongo_image" ]; then
      mongo_image="$(docker inspect --format '{{.Config.Image}}' bun-smoke-mongo)" || exit 1
    fi
    docker rm -f bun-smoke-mongo >/dev/null 2>&1 || true
    docker run -d --name bun-smoke-mongo -p 127.0.0.1:27019:27017 "$mongo_image"
    node releases/bun/wait-mongo.mjs "$BUN_SMOKE_MONGO_URL" 60 || exit 1
  fi
  node releases/bun/live-smoke.mjs bundle
  node releases/bun/live-smoke.mjs bundle --sqlite
else
  node releases/bun/smoke.mjs bundle
fi
# stage.sh already installed the launchers on the host. Termux can read
# and execute them but cannot chmod files owned by the Actions runner.
test -x bundle/start-wekan.sh
test -s bundle/start-wekan.cmd
cp releases/bun/README.md bundle/README-bun.md
python3 releases/bun/assets.py package "$RELEASE_TAG" "$TARGET"
