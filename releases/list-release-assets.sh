#!/usr/bin/env bash
# Source this file for list_release_assets <owner/repo> <tag>.
# Status 3 means the release was absent. Other errors fail after retrying.
list_release_assets() (
  local repo=$1 tag=$2 attempt assets diagnostics
  . "$(dirname "${BASH_SOURCE[0]}")/tools-env.sh" || return 1
  diagnostics=$(mktemp "$TMPDIR/release-assets-stderr.XXXXXX") || return 1
  trap 'rm -f -- "$diagnostics"' EXIT
  for attempt in 1 2 3; do
    if assets="$(gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].name' 2>"$diagnostics")"; then
      cat "$diagnostics" >&2
      if [ -n "$assets" ]; then printf '%s\n' "$assets"; fi
      return 0
    fi
    case "$(<"$diagnostics")" in
      "release not found"|*"HTTP 404"*) return 3 ;;
    esac
    cat "$diagnostics" >&2
    if [ "$attempt" -eq 3 ]; then
      echo "::error::Could not check the $tag release after three attempts." >&2
      return 1
    fi
    sleep "$attempt"
  done
)
