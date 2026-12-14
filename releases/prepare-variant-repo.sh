#!/usr/bin/env bash

# Replace a variant repository's working tree with WeKan while retaining the
# package identity by which users install that variant.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/tools-env.sh"   # temporary files and downloads go to .tools/tmp

if [ "$#" -ne 4 ]; then
  echo "Usage: $0 SOURCE_DIR TARGET_DIR VARIANT_NAME VARIANT_TITLE" >&2
  exit 2
fi

SOURCE_DIR="${1%/}"
TARGET_DIR="${2%/}"
VARIANT_NAME="$3"
VARIANT_TITLE="$4"

case "$VARIANT_NAME" in
  wekan-ondra) ;;
  *)
    echo "Unsupported variant: $VARIANT_NAME" >&2
    exit 2
    ;;
esac

[ -d "$SOURCE_DIR" ] || { echo "Source directory does not exist: $SOURCE_DIR" >&2; exit 2; }
[ -d "$TARGET_DIR/.git" ] || { echo "Target is not a Git checkout: $TARGET_DIR" >&2; exit 2; }

# A variant owns its Actions workflows.  Besides preventing the variants from
# running WeKan's release pipeline, retaining them means the ordinary Contents
# token can update source without GitHub requiring the additional `workflow`
# PAT scope merely because WeKan changed a workflow file.
WORKFLOWS_BACKUP="$(mktemp -d "$TMPDIR/wekan.XXXXXX")"
trap 'rm -rf "$WORKFLOWS_BACKUP"' EXIT
HAD_VARIANT_WORKFLOWS=false
if [ -d "$TARGET_DIR/.github/workflows" ]; then
  HAD_VARIANT_WORKFLOWS=true
  cp -a "$TARGET_DIR/.github/workflows/." "$WORKFLOWS_BACKUP/"
fi

# Copy exactly the committed source tree: no .git directory, ignored build
# output, local caches or other workspace-only files can leak into a variant.
# Removing through Git is recoverable until the sync commit is created.
if [ -n "$(git -C "$TARGET_DIR" status --porcelain)" ]; then
  echo "Target checkout has local changes: $TARGET_DIR" >&2
  exit 2
fi
git -C "$TARGET_DIR" rm -r -q --ignore-unmatch -- .
git -C "$SOURCE_DIR" archive --format=tar HEAD | tar -C "$TARGET_DIR" -xf -
rm -rf "$TARGET_DIR/.github/workflows"
if [ "$HAD_VARIANT_WORKFLOWS" = true ]; then
  mkdir -p "$TARGET_DIR/.github/workflows"
  cp -a "$WORKFLOWS_BACKUP/." "$TARGET_DIR/.github/workflows/"
fi

# These repositories are release mirrors, not independent dependency owners.
# Dependency changes are reviewed and tested in wekan/wekan, then arrive here
# through this sync. Copying the configuration creates duplicate, stale PRs.
rm -f "$TARGET_DIR/.github/dependabot.yml" "$TARGET_DIR/.github/dependabot.yaml"

cd "$TARGET_DIR"

# BSD sed (macOS) and GNU sed both accept a named backup suffix.
sed_compat() {
  local expression="$1" file
  shift
  sed -i.wekan-sed-backup "$expression" "$@"
  for file in "$@"; do rm -f "$file.wekan-sed-backup"; done
}

# Snap Store identity. Both bases must keep the variant name.
for file in snapcraft.yaml snapcraft-core26.yaml; do
  [ -f "$file" ] || continue
  sed_compat "s/^name: wekan$/name: $VARIANT_NAME/" "$file"
  sed_compat "s/^title: Wekan$/title: $VARIANT_TITLE/" "$file"
  sed_compat "s|^source-code: https://github.com/wekan/wekan$|source-code: https://github.com/wekan/$VARIANT_NAME|" "$file"
done

if [ -f snap/gui/wekan.desktop ]; then
  sed_compat "s/^Exec=wekan\\.open$/Exec=$VARIANT_NAME.open/" snap/gui/wekan.desktop
fi

# npm package identity. Only the root package carries this exact name in these
# files; dependency names such as @wekan/... remain untouched.
sed_compat "s/\"name\": \"wekan\"/\"name\": \"$VARIANT_NAME\"/g" package.json package-lock.json
sed_compat "s#github.com/wekan/wekan.git#github.com/wekan/$VARIANT_NAME.git#g" package.json

# Container identity. The Dockerfile still downloads release bundles from the
# canonical wekan/wekan repository, but images built FROM a variant repository
# identify and publish that variant. Compose examples must pull the same name.
sed_compat "s#org.opencontainers.image.source=\"https://github.com/wekan/wekan\"#org.opencontainers.image.source=\"https://github.com/wekan/$VARIANT_NAME\"#" Dockerfile
for file in docker-compose*.yml; do
  [ -f "$file" ] || continue
  sed_compat "s#ghcr.io/wekan/wekan:#ghcr.io/wekan/$VARIANT_NAME:#g" "$file"
  sed_compat "s#quay.io/wekan/wekan:#quay.io/wekan/$VARIANT_NAME:#g" "$file"
  sed_compat "s#wekanteam/wekan:#wekanteam/$VARIANT_NAME:#g" "$file"
done

# Fail closed: a successful sync may never leave a default package identity in
# a file that publishes or installs the variant.
grep -qxF "name: $VARIANT_NAME" snapcraft.yaml
grep -qxF "name: $VARIANT_NAME" snapcraft-core26.yaml
grep -qF "\"name\": \"$VARIANT_NAME\"" package.json
grep -qF "\"name\": \"$VARIANT_NAME\"" package-lock.json
grep -qF "org.opencontainers.image.source=\"https://github.com/wekan/$VARIANT_NAME\"" Dockerfile

echo "Prepared $VARIANT_NAME from $SOURCE_DIR in $TARGET_DIR"
