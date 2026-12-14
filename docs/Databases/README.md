# Databases

WeKan stores its data in MongoDB or through FerretDB, which speaks the
MongoDB wire protocol. FerretDB v1 with embedded SQLite is the default, so
`docker compose up -d` needs no separate database server.

See [Supported databases](Supported.md) for all 16 FerretDB v1 database
families and their passing versions, including SAP HANA Express, and direct
MongoDB coverage.

| Directory | What is in it |
| --- | --- |
| [FerretDB/1/](FerretDB/1/) | FerretDB v1 — the default, with SQLite and [tested external backends](Supported.md#ferretdb-v1-versions-tested-with-wekan) |
| [Amazon DocumentDB 8.0](Supported.md#amazon-documentdb-80) | External AWS cluster via FerretDB v1 proxy mode |
| [Azure Cosmos DB for MongoDB (RU)](Supported.md#azure-cosmos-db-for-mongodb-ru) | External MongoDB-compatible service with a direct connection example |
| [FerretDB/2/](FerretDB/2/) | FerretDB 2 — PostgreSQL with the DocumentDB extension |
| [MongoDB/](MongoDB/) | MongoDB itself: drivers, versions, the OpLog, and old CPUs |
| [Migrations/](Migrations/) | WeKan's own schema migrations and how they are verified |
| [ToroDB/](ToroDB/) | ToroDB — a MongoDB proxy to PostgreSQL. No longer developed |

## FerretDB

- [FerretDB v1 backends](FerretDB/1/) and how to start them
- [FerretDB 2 + PostgreSQL install](FerretDB/2/PostgreSQL.md)
- <https://forums.meteor.com/t/ferretdb-1-18-now-has-oplog-support-trying-replace-mongodb-6-x-with-ferretdb-postgresql-or-ferretdb-sqlite/61092>

## MongoDB

- [Driver-System.md](MongoDB/Driver-System.md) — which Node driver is used for which server version
- [Version-Management.md](MongoDB/Version-Management.md) — detecting the server version and switching binaries
- [Supported.md](Supported.md) — the MongoDB versions tested with current WeKan: 6, 7, 8 and 9
- [Compatibility-Guide.md](MongoDB/Compatibility-Guide.md) — fixes from the Meteor 2.14 era, MongoDB 3.0 … 8.0
- [Oplog-Configuration.md](MongoDB/Oplog-Configuration.md) — why the OpLog matters, and how to enable it
- [OpLog-Enablement.md](MongoDB/OpLog-Enablement.md) — its status per deployment platform
- [avx-qemu.md](MongoDB/avx-qemu.md) — MongoDB 5+ on a CPU without AVX
- [raspi4-qemu.md](MongoDB/raspi4-qemu.md) — MongoDB 5+ on a Raspberry Pi 4 and older

## Migrations

- [Migrations/](Migrations/) — the schema-migration system, its review notes and
  `verify-migrations.sh`

## ToroDB

ToroDB is not developed anymore. ToroDB was about adding a MongoDB proxy to
PostgreSQL or MySQL.

- [ToroDB/PostgreSQL/](ToroDB/PostgreSQL/) — the compose file and notes kept here
