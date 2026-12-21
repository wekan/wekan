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

cat > "$bundle_dir/bunaot-entry.mjs" <<'ENTRY'
import { boot } from './programs/server/esm-loader.mjs';
import path from 'node:path';

await boot(path.join(process.cwd(), 'programs', 'server'));
ENTRY
(
  cd "$bundle_dir"
  "./$(basename "$bun")" build --compile --aot --aot-allow-code-from-disk \
    ./bunaot-entry.mjs --outfile ./bunaot
)
rm "$bundle_dir/bunaot-entry.mjs"

if [[ "$TARGET" != windows-* ]]; then
  chmod +x "$bundle_dir/bunaot"
fi

cp releases/bun/start-wekan-bunaot.sh "$bundle_dir/"
cp releases/bun/start-wekan-bunaot.cmd "$bundle_dir/"
cp releases/bun/README-bunaot.md "$bundle_dir/"
chmod +x "$bundle_dir/start-wekan-bunaot.sh"

node releases/bun/aot-smoke.mjs "$bundle_dir"
python3 releases/bun/assets.py aot-package "$RELEASE_TAG" "$TARGET" "$bundle_dir" "$output_dir"
