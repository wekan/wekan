#!/usr/bin/env bash
# Builds one Bun single file and checks it before it may be published
# (.github/workflows/bun-single-file.yml). Run on the target's own platform:
#   ZIP=<bundle.zip> BUN=<the bundle's own bun> OUT=<file> VERSION=<v> TARGET=<t>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/../../tools-env.sh"   # temporary files and downloads go to .tools/tmp
: "${ZIP:?}" "${BUN:?}" "${OUT:?}" "${VERSION:?}" "${TARGET:?}"

"$BUN" releases/single-file/bun/build.mjs --zip "$ZIP" --target "$TARGET" --version "$VERSION" --out "$OUT"

exe="./$OUT"
cache="$(mktemp -d "$TMPDIR/wekan.XXXXXX")"
trap 'rm -rf "$cache"' EXIT

# It names itself.
"$exe" --version | grep -F "WeKan $VERSION (Bun single file, $TARGET)"

cache_for_exe="$cache"
if [[ "$TARGET" == windows-* ]]; then
  cache_for_exe="$(cygpath -aw "$cache")"
fi

# It must refuse startup for the missing database, and its first extraction
# must use the same disposable cache as the checks that follow.
if refusal="$(env -u MONGO_URL -u ROOT_URL WEKAN_SINGLE_FILE_CACHE="$cache_for_exe" "$exe" 2>&1)"; then
  echo "::error::$TARGET: started without MONGO_URL"; exit 1
fi
if ! grep -Fq 'Set MONGO_URL:' <<< "$refusal"; then
  echo "::error::$TARGET: launcher failed before checking MONGO_URL"
  printf '%s\n' "$refusal"
  exit 1
fi

# It extracts the bundle without a second Bun and reuses the extraction.
extract_bundle() {
  local extracted
  extracted="$(WEKAN_SINGLE_FILE_CACHE="$cache_for_exe" "$exe" --extract-only)" || return
  if [[ "$TARGET" == windows-* ]]; then
    cygpath -u "${extracted%$'\r'}"
  else
    printf '%s\n' "$extracted"
  fi
}
dir="$(extract_bundle)"
[ -f "$dir/index.mjs" ] || { echo "::error::$TARGET: no index.mjs in $dir"; exit 1; }
[ -f "$dir/.extracted" ] || { echo "::error::$TARGET: extraction not marked complete"; exit 1; }
if [ -e "$dir/bun" ] || [ -e "$dir/bun.exe" ]; then echo "::error::$TARGET: the bundle's bun was extracted"; exit 1; fi
again="$(extract_bundle)"
[ "$again" = "$dir" ] || { echo "::error::$TARGET: a second start extracted again"; exit 1; }

# Its native addons load with the embedded Bun: the bundle's own check, as
# bun.yml runs it on the unpacked bundle.
case "$TARGET" in
  linux-*) plat=linux ;; macos-*) plat=darwin ;; windows-*) plat=win32 ;; *) plat= ;;
esac
case "$TARGET" in *-x64*) arch=x64 ;; *-arm64*) arch=arm64 ;; *) arch= ;; esac
if [ -n "$plat" ] && [ -n "$arch" ] && [ -f "$dir/bun-native-packages.json" ]; then
  BUN_BE_BUN=1 "$exe" releases/bun/check-native.mjs "$dir" "$plat" "$arch" \
    || { echo "::error::$TARGET: native addons do not load under the single file"; exit 1; }
fi

# Use the verified build runtime on every target, including Windows Git Bash.
WEKAN_SINGLE_FILE_OUTPUT="$OUT" "$BUN" -e '
  const { createHash } = require("node:crypto");
  const { createReadStream, writeFileSync } = require("node:fs");
  const { basename } = require("node:path");
  const output = process.env.WEKAN_SINGLE_FILE_OUTPUT;
  const hash = createHash("sha256");
  createReadStream(output).on("data", chunk => hash.update(chunk)).on("end", () => {
    writeFileSync(output + ".sha256sum", hash.digest("hex") + "  " + basename(output) + "\n");
  });
'
ls -la "$OUT" "$OUT.sha256sum"
