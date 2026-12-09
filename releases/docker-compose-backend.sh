#!/usr/bin/env bash
# Apply a database preset to the unified Compose file.
set -euo pipefail

backend="${1:?Usage: docker-compose-backend.sh BACKEND COMPOSE_COMMAND [ARGS...]}"
shift
cd "$(dirname "${BASH_SOURCE[0]}")/.."

compose=()
if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  compose=(docker-compose)
elif command -v flatpak-spawn >/dev/null 2>&1 &&
     flatpak-spawn --host docker compose version >/dev/null 2>&1; then
  compose=(flatpak-spawn --host docker compose)
else
  echo "Docker Compose v2 is required." >&2
  exit 1
fi

targets=()
case "$backend" in
  sqlite) ;;
  postgresql|yugabytedb)
    export FERRETDB_HANDLER=postgresql FERRETDB_STORAGE_SERVICE="$backend" ;;
  mysql|mariadb|percona|tidb|dolt)
    export FERRETDB_HANDLER=mysql FERRETDB_STORAGE_SERVICE="$backend" ;;
  sap-hana)
    export FERRETDB_HANDLER="${FERRETDB_HANDLER:-hana}" FERRETDB_STORAGE_SERVICE="$backend" ;;
  oracle|sqlserver|firebird)
    export FERRETDB_HANDLER="$backend" FERRETDB_STORAGE_SERVICE="$backend" ;;
  mongodb)
    export FERRETDB_REPLICAS=0
    export WEKAN_MONGO_URL="${WEKAN_MONGO_URL:-mongodb://wekandb:27017/wekan?replicaSet=rs0}"
    export WEKAN_REACTIVITY="${WEKAN_REACTIVITY:-changeStreams,oplog,polling}"
    export WEKAN_MONGO_OPLOG_URL="${WEKAN_MONGO_OPLOG_URL:-mongodb://wekandb:27017/local?replicaSet=rs0}"
    ;;
  ferretdb2)
    export FERRETDB_REPLICAS=0
    export WEKAN_MONGO_URL="${WEKAN_MONGO_URL:-mongodb://ferretdb:${FERRETDB_POSTGRES_PASSWORD:-ferretdb_secret}@ferretdb2:27017/wekan?authMechanism=PLAIN}"
    targets=(wekan ferretdb2)
    ;;
  multitenancy) targets=(wekan-tenant1 wekan-tenant2) ;;
  *)
    echo "Unknown database preset: $backend" >&2
    exit 2 ;;
esac

if [ "$backend" != sqlite ]; then
  compose+=(--profile "$backend")
fi
if [ "${1:-}" = up ]; then
  set -- "$@" "${targets[@]}"
fi
exec "${compose[@]}" -f docker-compose.yml "$@"
