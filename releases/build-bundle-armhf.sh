#!/bin/bash
if [ -n "${ZSH_VERSION:-}" ]; then exec /bin/bash "$0" "$@"; fi

# Build WeKan armhf (arm/v7) bundle - Meteor 3 style (no fibers needed).
#
# This script rebuilds only the native Node.js modules for arm/v7 (armhf).
# Note: MongoDB Community Edition has no prebuilt armhf binaries.
# The WeKan snap bundles qemu-x86_64-static to run the MongoDB amd64 binary on armhf.
#
# Run on an armhf machine, or use a QEMU arm/v7 environment.
#
# Usage:
#   ./releases/build-bundle-armhf.sh 8.43

if [ $# -ne 1 ]; then
  echo "Syntax with Wekan version number:"
  echo "  ./releases/build-bundle-armhf.sh 8.43"
  exit 1
fi

VERSION=$1

# Install build dependencies for the detected Linux family.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/ensure-tools.sh"
ensure_build_toolchain

# Remove old files
rm -rf bundle
rm -f wekan-${VERSION}-armhf.zip wekan-${VERSION}-amd64.zip

# Download the amd64 bundle as the base
wget --no-check-certificate \
  https://github.com/wekan/wekan/releases/download/v${VERSION}/wekan-${VERSION}-amd64.zip

# Extract bundle
unzip wekan-${VERSION}-amd64.zip || exit 1
bash "$SCRIPT_DIR/restore-bundle.sh" "wekan-${VERSION}-amd64.zip" || exit 1
# An amd64 dashboard cannot run on the new target.
rm -f bundle/WeKanDesktop
rm -rf bundle/desktop-libs

# Rebuild native Node.js modules for armhf (no fibers needed with Meteor 3)
cd bundle/programs/server
npm rebuild
cd ../../..

# Clean up temporary files
cd bundle
find . -type d -name '*-garbage*' -exec rm -rf {} + 2>/dev/null || true
find . -name '*phantom*' -exec rm -rf {} + 2>/dev/null || true
find . -name '.*.swp' -delete 2>/dev/null || true
find . -name '*.swp' -delete 2>/dev/null || true
cd ..

# Create armhf bundle
python3 "$SCRIPT_DIR/zip_layout.py" "wekan-${VERSION}-armhf.zip" || exit 1

echo "Done: wekan-${VERSION}-armhf.zip"
echo "Note: MongoDB Community has no prebuilt armhf binaries."
echo "      The WeKan snap bundles qemu-x86_64-static to run the MongoDB amd64 binary on armhf."
