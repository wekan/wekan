#!/bin/bash
# macOS dependency setup only. Leave existing profile content intact, including
# other nvm installations. A version upgrade changes the link, never this line.
set -eu
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bin="$root/.tools/nvm/current/bin"
if [ ! -x "$bin/node" ] || [ ! "$bin/node" -ef "$(command -v node)" ]; then
  echo "WeKan: nvm's current link does not match the selected Node.js." >&2
  exit 1
fi

rc="${ZDOTDIR:-$HOME}/.zshrc"
# Quote the checkout path as data. Do not source checkout scripts on login.
printf -v quoted '%q' "$bin"
line="if [[ -x $quoted/node && \${path[1]-} != $quoted ]]; then export PATH=$quoted:\$PATH; fi # WeKan Node.js"
if [ -e "$rc" ] && { [ ! -f "$rc" ] || [ ! -r "$rc" ]; }; then
  echo "WeKan: cannot read $rc as a regular file." >&2
  exit 1
fi
if [ ! -f "$rc" ] || ! grep -Fxq -- "$line" "$rc"; then
  printf '\n%s\n' "$line" >> "$rc"
  echo "Configured WeKan Node.js in $rc"
fi
if [ "${WEKAN_FROM_ZSH:-}" != 1 ] && [ "${1:-}" != "$bin" ]; then
  echo "Activate this version in your current zsh once with:"
  echo "  export PATH=$quoted:\$PATH"
  echo "Future upgrades take effect automatically. You can also run: source ./build.sh"
fi
