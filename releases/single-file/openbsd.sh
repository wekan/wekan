#!/bin/sh
# The payload is a gzip-compressed tar archive after this script.
set -eu
umask 077
exe=$(realpath "$0")
base=$(dirname "$exe")
data=$base/files
if [ -d "$base/wekan-files" ]; then data=$base/wekan-files; fi
case "${WRITABLE_PATH:-}" in
  '') ;;
  /*) data=${WRITABLE_PATH:-} ;;
  *) data=$base/${WRITABLE_PATH:-} ;;
esac
mkdir -p "$data"
data=$(realpath "$data")
case "$data" in */files|*/wekan-files) ;; *) data=$data/files ;; esac
export WRITABLE_PATH="$data" WEKAN_SINGLE_FILE_EXE="$exe"
digest=@DIGEST@
cache=$data/bin/openbsd-$digest
if [ ! -d "$cache" ]; then
  mkdir -p "$data/bin"
  stage=$(mktemp -d "$data/bin/.openbsd.XXXXXXXX")
  trap 'rm -rf "$stage"' EXIT
  trap 'exit 1' HUP INT TERM
  tail -n +@LINE@ "$exe" > "$stage/app.tgz"
  if [ "$(sha256 -q "$stage/app.tgz")" != "$digest" ]; then
    echo 'Invalid WeKan archive checksum' >&2
    exit 1
  fi
  mkdir "$stage/openbsd-$digest"
  (cd "$stage/openbsd-$digest" && tar -xzf "$stage/app.tgz")
  # Publish a complete tree atomically, even with concurrent first launches.
  mv "$stage/openbsd-$digest" "$data/bin/" || test -x "$cache/bin/node"
  rm -rf "$stage"
  trap - EXIT HUP INT TERM
fi
case " ${NODE_OPTIONS:-} " in
  *" --jitless "*) ;;
  *) export NODE_OPTIONS="--jitless ${NODE_OPTIONS:-}" ;;
esac
if [ "$#" -eq 0 ] && [ -n "${DISPLAY:-}" ] && [ "${WEKAN_NO_UI:-}" != 1 ] && [ -x "$cache/bundle/WeKanDesktop" ]; then
  set -- --desktop
fi
exec "$cache/bin/node" "$cache/releases/single-file/launcher.cjs" "$@"
exit 1
