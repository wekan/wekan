#!/usr/bin/env bash
# Which of the newest releases are missing something.
#
#   releases/release-missing-scan.sh <owner/repo> [how-many]
#
# prints "<version> <missing-count>" for every one of the <how-many> newest
# GitHub Releases (1 by default) that lacks an asset releases/expected-assets.sh
# says a complete release carries - a bundle without its .sha256sum counts as
# missing, as in release-all-missing.yml's plan. "Release all missing", run
# with no version, starts recovery only for the newest release.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/tools-env.sh"   # temporary files go to .tools/tmp

repo=${1:?usage: release-missing-scan.sh <owner/repo> [how-many]}
count=${2:-1}
case "$count" in ''|*[!0-9]*) echo "how-many must be a number, not '$count'" >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)

. "$here/list-release-assets.sh"

# Finish the inventory before printing any counts. A partial response cannot
# establish which release is newest or whether all of its assets are present.
tags=$(gh release list --repo "$repo" --limit "$count" --exclude-drafts --exclude-pre-releases --json tagName --jq '.[].tagName')
results=()
while read -r tag; do
  case "$tag" in v[0-9]*.[0-9]*) ;; *) continue ;; esac
  version=${tag#v}
  if existing=$(list_release_assets "$repo" "$tag"); then
    :
  else
    if [ "$?" -eq 3 ]; then echo "::error::Release $tag disappeared while scanning $repo." >&2; fi
    exit 1
  fi
  expected=$(bash "$here/expected-assets.sh" "$version" --published-assets "$repo" <<< "$existing")
  missing=0
  while read -r kind selector asset sums; do
    need=("$asset")
    [ "$sums" = "nosums" ] || need+=("${asset}.sha256sum")
    [ "$sums" != "bothsums" ] || need+=("${asset}.md5sum")
    for n in "${need[@]}"; do
      if ! grep -qxF "$n" <<< "$existing"; then missing=$((missing + 1)); break; fi
    done
  done <<< "$expected"
  if [ "$missing" -gt 0 ]; then results+=("$version $missing"); fi
done <<< "$tags"
if [ "${#results[@]}" -gt 0 ]; then printf '%s\n' "${results[@]}"; fi
