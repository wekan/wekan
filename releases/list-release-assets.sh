#!/usr/bin/env bash
# Source this file for list_release_assets <owner/repo> <tag>.
# Status 3 means the release was absent. Other errors fail after retrying.
list_release_assets() {
  local repo=$1 tag=$2 attempt response
  for attempt in 1 2 3; do
    if response="$(gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].name' 2>&1)"; then
      if [ -n "$response" ]; then printf '%s\n' "$response"; fi
      return 0
    fi
    case "$response" in
      "release not found"|*"HTTP 404"*) return 3 ;;
    esac
    printf '%s\n' "$response" >&2
    if [ "$attempt" -eq 3 ]; then
      echo "::error::Could not check the $tag release after three attempts." >&2
      return 1
    fi
    sleep "$attempt"
  done
}
