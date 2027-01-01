#!/bin/sh
# After unpacking a verified release for another build, restore the original
# internal layout. Older releases already extracted directly into bundle/.
set -eu
root=$(basename "$1" .zip)
cd "${2:-.}"
if [ -d "$root/bundle" ]; then
  [ ! -e bundle ] || { echo "Refusing to overwrite bundle" >&2; exit 1; }
  mv "$root/bundle" bundle
  for gui in WeKanDesktop WeKanDesktop.exe; do
    if [ -f "$root/$gui" ]; then mv "$root/$gui" bundle/; fi
  done
fi
test -d bundle
