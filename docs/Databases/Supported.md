# Supported databases

WeKan stores its data through FerretDB v1 or connects directly to MongoDB.
The default on every platform is FerretDB v1 with embedded SQLite.

## Amazon DocumentDB 8.0

FerretDB v1.123.0 and later can proxy MongoDB wire traffic to an existing
Amazon DocumentDB 8.0 cluster over TLS. Use the commented
[Compose alternative](../../docker-compose.yml) with the AWS CA bundle,
DocumentDB credentials, and WeKan polling reactivity. Amazon DocumentDB
does not expose the MongoDB oplog.

The [FerretDB setup and compatibility guide](https://github.com/wekan/FerretDB/blob/main-v1/docs/amazon-documentdb.md)
covers connection settings, vector search, change streams, and local tests.
The proxy has mock TLS test coverage. Live WeKan and Meteor reconnect
verification on AWS remain open, so this configuration is listed separately
from the tested databases below.

## Azure Cosmos DB for MongoDB (RU)

The [Compose example](../../docker-compose.yml) connects WeKan directly to
an existing Cosmos DB for MongoDB account using the URI from the Azure
portal. Use `WEKAN_REACTIVITY=polling` and leave `WEKAN_MONGO_OPLOG_URL`
empty. Microsoft's change streams omit hard-delete events, so the example
uses polling for subscription updates.

The [Cosmos DB connection guide](https://github.com/wekan/FerretDB/blob/main-v1/docs/azure-cosmos-db.md)
also describes the generic FerretDB proxy option. Live WeKan validation for
Cosmos DB remains open. Azure DocumentDB (formerly Cosmos DB for MongoDB
vCore) and Cosmos DB for NoSQL are separate services.

## FerretDB v1 versions tested with WeKan

The December 9, 2026 live runs checked exact documents and counts for four
representative card queries and verified that the card lookup used an index.
SQLite and vanilla PostgreSQL also work with a real Meteor 3 client
([#6509](https://github.com/wekan/wekan/issues/6509)). The other backends are
experimental. The table records the versions from those runs, including the
versions served by rolling Docker tags at the time.

| Database | Versions that passed | FerretDB handler |
| --- | --- | --- |
| SQLite | 3.54.1 (embedded) | `sqlite` |
| PostgreSQL | 14, 15, 16, 17, 18, 19.0 | `postgresql` |
| pgrust | 0.4 beta | `postgresql` |
| YugabyteDB YSQL | 2025.2.6.0-b111, 2026.1.3.2-b1 | `postgresql` |
| MySQL | 8.0, 8.4, 9.7.4, 26.10.0 | `mysql` |
| MariaDB | 10.11, 11.4, 11.8, 12.3.4, 13.1.2 | `mysql` |
| Percona Server for MySQL | 8.0, 8.4 | `mysql` |
| TiDB | 7.5.1 | `mysql` |
| Dolt SQL Server | 2.8.0 | `mysql` |
| Firebird | 3.0, 4.0, 5.0 | `firebird` |
| Oracle Database | 21c XE (21.3), 26ai Free | `oracle` |
| Microsoft SQL Server | 2017, 2019, 2022, 2025 | `sqlserver` |
| SAP HANA Express | 2.0 SPS 08 (revision 88, image `2.00.088.00.20251110.1`) | `hana-sql` |
| Turso Database | Go bindings `v0.8.4`, local database file | `turso` |
| DuckDB | Go driver `v2.20001.0`, local database file | `duckdb` |
| libSQL Server | `sqld 0.24.33`, official Docker image | `libsql` |

Turso Database, DuckDB and libSQL Server matched SQLite in all 115
functional cases. The Turso Cloud handler passed a local HTTPS and bearer
token test against libSQL Server. Running against the hosted service
requires a disposable cloud database and a valid token.

Use a full FerretDB build from a revision that includes the required handler.
The table describes the tested fork source. Published assets reflect their
release revisions. The HANA Express run uses the experimental `hana-sql`
handler, which stores BSON in HANA SQL tables and creates ordinary SQL
indexes. All 115 WeKan conformance cases matched the SQLite results on
December 9, 2026. Its Docker test remains opt-in. IBM Db2 and Informix have driver
probes that failed write checks and have no storage handlers.

See the [FerretDB v1 test menu and build requirements](https://github.com/wekan/FerretDB/blob/main-v1/docs/understanding-ferretdb.md#database-version-test-matrix)
and the [Compose database profiles](../../docker-compose.yml).

## Other database configurations

| Database | Status | How it is checked |
| --- | --- | --- |
| FerretDB 2 + PostgreSQL 17/DocumentDB | Quick check passed | Separate FerretDB 2 comparison |
| **MongoDB 9** | Works for the queries WeKan makes | Conformance catalogue (9.0.2) |
| **MongoDB 8** | Works | Conformance catalogue (8.0.32); WeKan's Mocha tests and dev server run on Meteor's bundled MongoDB 8.0.29 |
| **MongoDB 7** | Works | Conformance catalogue (7.0.43); [docker-compose.yml mongodb profile](../../docker-compose.yml) runs WeKan on it |
| **MongoDB 6** | Works for the queries WeKan makes | Conformance catalogue (6.0.28) |
| MongoDB 3.x – 5.x | Not tested with current WeKan | Use only to dump an old database, then restore it into a supported one |

FerretDB v1 is [wekan/FerretDB](https://github.com/wekan/FerretDB), the fork
WeKan ships. A Snap that still has MongoDB data reads it with MongoDB and
[migrates itself to FerretDB](../Platforms/FOSS/Container/Snap/Migration-to-FerretDB.md).

## The conformance catalogue

[releases/db-conformance.sh](../../releases/db-conformance.sh) runs one catalogue
of 110 queries - operators, projection, sorting, paging, counting, aggregation,
updates, indexes, capped collections - against the selected databases with images for the machine's CPU, and fails when any of them answers differently.
EVERYTHING in `build.sh` and `build.bat` runs it. MongoDB 6, 7, 8 and 9 are
queried directly, with no FerretDB in between, so a fault that every FerretDB
backend shares still shows up as a difference: the first run with MongoDB found
three such faults in FerretDB's `$group`, `$min`/`$max` and capped collections,
fixed in wekan/FerretDB.

The run of 2026-10-10: SQLite, PostgreSQL, MySQL and MariaDB through FerretDB,
and MongoDB 6.0.28, 7.0.43, 8.0.32 and 9.0.2, answered all 110 cases the same.
See [FerretDB/1/Conformance.md](FerretDB/1/Conformance.md) for how it works.

The catalogue checks the database queries WeKan depends on. The whole WeKan
application - its browser tests - runs on Meteor's bundled MongoDB 8 and on
FerretDB, not on every MongoDB version.

## Things to know about MongoDB versions

- **Linux kernel 6.19 to 7.0.13.** MongoDB refuses to start on these kernels
  ("Linux kernel versions 6.19 and newer has a known incompatibility"), Ubuntu
  26.04's `7.0.0-N` kernels included. MongoDB 8.0.35 and 9.0.4 recognise Ubuntu
  kernels that have the fix
  ([SERVER-131779](https://jira.mongodb.org/browse/SERVER-131779)); otherwise
  upgrade to kernel 7.0.14 or later, or use FerretDB, which is not affected. The
  conformance run records such a machine as a skip with the reason.
- **AVX.** MongoDB 5 and newer need a CPU with AVX; see [avx-qemu.md](MongoDB/avx-qemu.md)
  and [raspi4-qemu.md](MongoDB/raspi4-qemu.md).
- **Driver.** Meteor 3.6 connects with its bundled Node.js MongoDB driver 6.16
  (`npm-mongo`); see [Driver-System.md](MongoDB/Driver-System.md).
- **Upgrading MongoDB.** MongoDB 9.0 upgrades only from 8.0 or 8.3, one major
  version at a time; take a `mongodump` first.
