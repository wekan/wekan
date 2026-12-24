#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
. "$root/releases/tools-env.sh"   # temporary files and downloads go to .tools/tmp
: "${TARGET:?}" "${RELEASE_TAG:?}"

bundle_dir=${BUNDLE_DIR:-bundle}
output_dir=${OUTPUT_DIR:-dist}
if [[ "$TARGET" == windows-* ]]; then
  bun="$bundle_dir/bun.exe"
else
  bun="$bundle_dir/bun"
fi
test -s "$bun"
driver=$(node releases/bun/aot-entry.mjs "$bundle_dir")

(
  cd "$bundle_dir"
  trap 'rm -f programs/server/bunaot-entry.mjs' EXIT
  "./$(basename "$bun")" build --compile --aot --aot-allow-code-from-disk \
    ./programs/server/bunaot-entry.mjs --outfile ./bunaot
)

if [[ "$TARGET" != windows-* ]]; then
  chmod +x "$bundle_dir/bunaot"
fi

cp releases/bun/start-wekan-bunaot.sh "$bundle_dir/"
cp releases/bun/start-wekan-bunaot.cmd "$bundle_dir/"
cp releases/bun/README-bunaot.md "$bundle_dir/"
chmod +x "$bundle_dir/start-wekan-bunaot.sh"

# Prove the compiled executable can boot without the driver's disk entry.
# Restore it for the ordinary Bun launcher before packaging, even on failure.
(
  driver="$bundle_dir/$driver"
  test ! -e "$driver.hidden"
  mv "$driver" "$driver.hidden"
  trap 'mv "$driver.hidden" "$driver"' EXIT
  if [[ -n "${BUN_SMOKE_MONGO_URL:-}" ]]; then
    node releases/bun/wait-mongo.mjs "$BUN_SMOKE_MONGO_URL" 60
    node releases/bun/live-smoke.mjs "$bundle_dir" --aot
  else
    node releases/bun/aot-smoke.mjs "$bundle_dir"
  fi
)
python3 releases/bun/assets.py aot-package "$RELEASE_TAG" "$TARGET" "$bundle_dir" "$output_dir"
