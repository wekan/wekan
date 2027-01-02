#!/usr/bin/env bash
# Collect in the target userspace, never from a cross-build host.
set -euo pipefail
gui="$1/WeKanDesktop"
libs="$1/desktop-libs"
target=${2:-}
test -x "$gui"
mkdir -p "$libs"
# Lazarus Gtk2Extra opens the unversioned GDK name at runtime. Falling
# through to a host development library loads GDK twice and registers
# GdkScreen twice. A symlink would become a second copy in ZIPs that
# dereference links. Forward symbol lookups to the already loaded SONAME.
link_gdk() (
  cd "$libs"
  local name=libgdk-x11-2.0.so
  if [[ -s $name ]]; then return; fi
  local versions=("$name".*)
  [[ -f ${versions[0]} ]] || { echo "Missing desktop GDK library" >&2; exit 1; }
  ld -shared --no-as-needed -o "$name" "${versions[0]}"
)

# Also support repacking a verified ZIP that already carries its own GTK.
if [[ $target == --link-gdk ]]; then
  link_gdk
  exit
fi
# QEMU can reject ldd's --verify probe for a valid foreign executable.
# Ask the target's own ELF interpreter for the dependency graph directly.
list_dependencies() {
  # Under armhf emulation the loader can reject the executable as a
  # shared object when invoked directly. Let the kernel load it as the
  # main executable instead. glibc trace mode exits before program entry.
  case "$target" in
    armhf|armv6|armv7) env LD_TRACE_LOADED_OBJECTS=1 "$gui" ;;
    *) "$loader" --list "$gui" ;;
  esac
}
case "$target" in
  *bsd-*) dependencies=$(ldd "$gui") ;;
  *) loader=$(patchelf --print-interpreter "$gui")
     dependencies=$(list_dependencies) ;;
esac
if grep -Ei 'not found|cannot find' <<< "$dependencies"; then exit 1; fi

# BSD ports live outside the base system. ldd on OpenBSD and NetBSD
# prints a table instead of Linux's "soname => path" format.
case "$target" in
  *bsd-*)
    while read -r file; do
      cp -L "$file" "$libs/"
    done < <(awk '{for(i=1;i<=NF;i++) if ($i ~ /^\/usr\/(local|pkg|X11R6)\/.*\.so/) print $i}' <<< "$dependencies")
    link_gdk
    compgen -G "$libs/libgtk-x11-2.0.so*" >/dev/null
    ;;
  *)
    # Keep glibc and its loader paired. On ordinary Linux the system
    # supplies both. On Alpine only the dashboard uses this private pair.
    while read -r name arrow file rest; do
      [[ $arrow == '=>' && $file == /* ]] || continue
      case "$name" in
        libc.so.*|libm.so.*|libdl.so.*|libpthread.so.*|librt.so.*|libresolv.so.*|libutil.so.*)
          [[ $target == *-musl ]] || continue ;;
      esac
      cp -L "$file" "$libs/$name"
      command -v dpkg-query >/dev/null || continue
      package=$(dpkg-query -S "$(readlink -f "$file")" 2>/dev/null | sed -n '1s/:.*//p' || true)
      if [[ -z "$package" ]]; then
        package=$(dpkg-query -S "$file" 2>/dev/null | sed -n '1s/:.*//p' || true)
      fi
      if [[ -n $package && -f /usr/share/doc/$package/copyright ]]; then
        cp -L "/usr/share/doc/$package/copyright" "$libs/$package.copyright"
      fi
    done <<< "$dependencies"
    test -s "$libs/libgdk-x11-2.0.so.0"
    test -s "$libs/libgtk-x11-2.0.so.0"
    link_gdk
    if [[ $target != *-musl ]]; then
      patchelf --force-rpath --set-rpath '$ORIGIN/desktop-libs:$ORIGIN/bundle/desktop-libs' "$gui"
      list_dependencies | grep 'desktop-libs/libgdk-x11-2.0.so.0'
      exit 0
    fi
    cp -L "$loader" "$libs/loader"
    # FPC loads libpthread at runtime even when ldd omits it.
    libc=$(awk '$1 == "libc.so.6" {print $3}' <<< "$dependencies")
    cp -L "${libc%/*}"/{libpthread.so.0,libdl.so.2,librt.so.1} "$libs/"
    # GTK and FPC use glibc's conversion modules for translated captions.
    mkdir -p "$libs/locale" "$libs/gconv"
    cp -R /usr/lib/locale/C.utf8 "$libs/locale/"
    cp -L "$(dirname "$(readlink -f "$libc")")/gconv"/{gconv-modules,UTF-16.so,UTF-32.so,UNICODE.so} "$libs/gconv/"
    "$libs/loader" --library-path "$libs" --list "$gui" >/dev/null
    ;;
esac

mv "$gui" "$libs/dashboard"
cat > "$gui" <<'LAUNCH'
#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ -d "$base/bundle/desktop-libs" ]; then
  if [ -z "${WRITABLE_PATH:-}" ] && [ -d "$base/wekan-files" ]; then WRITABLE_PATH="$base/wekan-files"; fi
  export WRITABLE_PATH="${WRITABLE_PATH:-$base/files}"
  base="$base/bundle"
fi
libs="$base/desktop-libs"
if [ -x "$libs/loader" ]; then
  export WEKAN_DESKTOP_LOCALE="${LC_ALL:-${LC_MESSAGES:-${LANG:-en}}}"
  export LOCPATH="$libs/locale" GCONV_PATH="$libs/gconv" LC_ALL=C.UTF-8
  exec "$libs/loader" --library-path "$libs" "$libs/dashboard" "$@"
fi
export WEKAN_BSD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}"
export LD_LIBRARY_PATH="$libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$libs/dashboard" "$@"
LAUNCH
chmod 755 "$gui"
