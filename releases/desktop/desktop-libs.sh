#!/usr/bin/env bash
# Run in the target Ubuntu userspace. Keep the desktop libraries private
# to this executable so Node, FerretDB and the user's browser are unaffected.
set -euo pipefail
gui="$1/WeKanDesktop"
libs="$1/desktop-libs"
mkdir -p "$libs"
dependencies=$(ldd "$gui")
if grep -F 'not found' <<< "$dependencies"; then exit 1; fi
while read -r name arrow file rest; do
  [[ $arrow == '=>' && $file == /* ]] || continue
  # The host provides its loader and matching glibc.
  case "$name" in
    libc.so.*|libm.so.*|libdl.so.*|libpthread.so.*|librt.so.*|libresolv.so.*|libutil.so.*) continue ;;
  esac
  cp -L "$file" "$libs/$name"
  package=$(dpkg-query -S "$(readlink -f "$file")" | head -1 | cut -d: -f1)
  if [[ -f /usr/share/doc/$package/copyright ]]; then
    cp -L "/usr/share/doc/$package/copyright" "$libs/$package.copyright"
  fi
done <<< "$dependencies"
test -s "$libs/libgdk-x11-2.0.so.0"
test -s "$libs/libgtk-x11-2.0.so.0"
# RPATH also covers indirect dependencies. A Bun ZIP places the dashboard
# above bundle/ while AppImage and single-file extraction keep it inside.
patchelf --force-rpath --set-rpath '$ORIGIN/desktop-libs:$ORIGIN/bundle/desktop-libs' "$gui"
ldd "$gui" | grep 'desktop-libs/libgdk-x11-2.0.so.0'
