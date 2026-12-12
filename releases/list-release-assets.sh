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

# Download a release asset and its checksum into the current directory.
# Status 3 means the release exists and does not contain the asset.
download_release_asset_pair() (
  local repo=$1 tag=$2 asset=$3 assets attempt stage
  if ! assets="$(list_release_assets "$repo" "$tag")"; then
    echo "::error::Could not read the $tag release inventory." >&2
    return 1
  fi
  if ! grep -qxF "$asset" <<< "$assets"; then return 3; fi
  if ! grep -qxF "$asset.sha256sum" <<< "$assets"; then
    echo "::error::$asset has no published .sha256sum; a bundle is never rebuilt from an unverified one." >&2
    return 1
  fi
  . "$(dirname "${BASH_SOURCE[0]}")/tools-env.sh" || return 1
  stage=$(mktemp -d "$TMPDIR/release-asset-pair.XXXXXX") || return 1
  trap 'rm -rf -- "$stage"' EXIT
  for attempt in 1 2 3; do
    # A previous attempt can leave one of the files behind even when gh fails.
    rm -f -- "$stage/$asset" "$stage/$asset.sha256sum" || return 1
    if gh release download "$tag" --repo "$repo" --dir "$stage" --pattern "$asset" --pattern "$asset.sha256sum" --clobber &&
        [ -s "$stage/$asset" ] && [ -s "$stage/$asset.sha256sum" ]; then
      mv -f -- "$stage/$asset" "$stage/$asset.sha256sum" . || return 1
      return 0
    fi
    if [ "$attempt" -lt 3 ]; then sleep "$attempt"; fi
  done
  echo "::error::Failed to download the published $asset and its checksum after three attempts." >&2
  return 1
)
