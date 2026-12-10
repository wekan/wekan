#!/bin/bash
set -euo pipefail

resources="$(cd "$(dirname "$0")" && pwd -P)"
exec "$resources/launch-wekan.command" --settings
