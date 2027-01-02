#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
. "$root/releases/tools-env.sh"   # temporary files and downloads go to .tools/tmp
: "${TARGET:?}"
if [[ "${1:-}" != --compile-only ]]; then
  : "${RELEASE_TAG:?}"
fi

bundle_dir=${BUNDLE_DIR:-bundle}
output_dir=${OUTPUT_DIR:-dist}
if [[ "$TARGET" == windows-* ]]; then
  bun="$bundle_dir/bun.exe"
else
  bun="$bundle_dir/bun"
fi
test -s "$bun"
inputs=$(node releases/bun/aot-entry.mjs "$bundle_dir")
driver=${inputs%%$'\n'*}

(
  cd "$bundle_dir/programs/server"
  trap 'rm -f bunaot-entry.mjs' EXIT
  # The first argument is the bootstrap. Bun embeds the remaining entry
  # points under the same virtual root, preserving Meteor's load order.
  files=()
  if [[ "$TARGET" == windows-* ]]; then
    files+=("--windows-icon=$(cygpath -aw "$root/public/favicon.ico")")
  fi
  while IFS= read -r file; do files+=("./$file"); done <<< "${inputs#*$'\n'}"
  "../../$(basename "$bun")" build --compile --aot --aot-allow-code-from-disk \
    ./bunaot-entry.mjs "${files[@]}" --outfile ../../bunaot
)

if [[ "$TARGET" != windows-* ]]; then
  chmod +x "$bundle_dir/bunaot"
fi

# A dynamic disk import must fail the smoke gate. Restore all JIT files
# before packaging, including when a later rename or the smoke test fails.
(
  restore() {
    for file in "$@"; do mv "$file.hidden" "$file"; done
  }
  hidden=()
  for file in "$bundle_dir/$driver" "$bundle_dir/programs/server/packages" "$bundle_dir/programs/server/app"; do
    test ! -e "$file.hidden"
    mv "$file" "$file.hidden"
    hidden+=("$file")
    trap 'restore "${hidden[@]}"' EXIT
  done
  if [[ -n "${BUN_SMOKE_MONGO_URL:-}" ]]; then
    node releases/bun/wait-mongo.mjs "$BUN_SMOKE_MONGO_URL" 60
    node releases/bun/live-smoke.mjs "$bundle_dir" --aot
  else
    node releases/bun/aot-smoke.mjs "$bundle_dir"
  fi
)

# Sandstorm packs the tested executable with its own grain launcher.
if [[ "${1:-}" == --compile-only ]]; then
  exit 0
fi
if [[ -n "${BUN_SMOKE_MONGO_URL:-}" ]]; then
  node releases/bun/live-smoke.mjs "$bundle_dir" --aot --sqlite
fi
cp releases/bun/start-wekan-bunaot.sh "$bundle_dir/"
cp releases/bun/start-wekan-bunaot.cmd "$bundle_dir/"
cp releases/bun/README-bunaot.md "$bundle_dir/"
chmod +x "$bundle_dir/start-wekan-bunaot.sh"

python3 releases/bun/assets.py aot-package "$RELEASE_TAG" "$TARGET" "$bundle_dir" "$output_dir"
