#!/bin/bash
set -euo pipefail

resources="$(cd "$(dirname "$0")" && pwd -P)"
bundle="$resources/bundle"

if [ ! -x "$bundle/node" ] || [ ! -x "$bundle/ferretdb" ] || [ ! -x "$bundle/start-wekan.sh" ]; then
  echo "WeKan app is incomplete: Node.js, FerretDB or start-wekan.sh is missing." >&2
  exit 1
fi

exec "$bundle/node" "$resources/run-wekan.cjs" "$@"
