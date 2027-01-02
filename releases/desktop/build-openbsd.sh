#!/usr/bin/env bash
# Called inside the OpenBSD VM. The X11 dashboard uses only base X sets.
set -euo pipefail
out=$1
work=$2
x=/usr/X11R6
if [[ ! -f $x/include/X11/Xaw/AsciiText.h ]] || ! compgen -G "$x/lib/libXaw.so.*" >/dev/null; then
  # Verify the optional X sets with the release key before unpacking
  # them into the build scratch directory of a minimal VM.
  version=$(uname -r)
  release=$(echo "$version" | tr -d .)
  base="https://cdn.openbsd.org/pub/OpenBSD/$version/$(machine)"
  (
    cd "$work"
    for file in SHA256.sig "xbase$release.tgz" "xshare$release.tgz"; do
      curl -fsSL --retry 3 "$base/$file" -o "$file"
    done
    signify -C -p "/etc/signify/openbsd-$release-base.pub" -x SHA256.sig \
      "xbase$release.tgz" "xshare$release.tgz"
    tar -xzf "xbase$release.tgz" ./usr/X11R6/lib
    tar -xzf "xshare$release.tgz" ./usr/X11R6/include
  )
  x="$work/usr/X11R6"
fi
python=${PYTHON:-python3}
if ! command -v "$python" >/dev/null; then
  for candidate in /usr/local/bin/python3.[0-9]*; do
    if [[ -x $candidate ]]; then python=$candidate; break; fi
  done
fi
"$python" -B openbsd-header.py > "$work/openbsd.h"
cc -I"$work" -O2 -Wall -Wextra -I"$x/include" -L"$x/lib" -Wl,-rpath,/usr/X11R6/lib \
  openbsd.c -o "$out/WeKanDesktop" -lXaw -lXt -lX11
# Exercise the dynamic loader and the path lookup from outside the ZIP.
mkdir -p "$work/layout/scripts"
cp "$out/WeKanDesktop" "$work/layout/"
printf '%s\n' '#!/bin/sh' 'echo "desktop-ok $WRITABLE_PATH"' > "$work/layout/scripts/start-wekan.sh"
chmod +x "$work/layout/scripts/start-wekan.sh"
LD_LIBRARY_PATH="$x/lib" "$work/layout/WeKanDesktop" --check

result=$(LD_LIBRARY_PATH="$x/lib" WEKAN_NO_UI=1 WRITABLE_PATH="$work/layout/files" "$work/layout/WeKanDesktop")
[[ "$result" = "desktop-ok $work/layout/files" ]] || exit 1
