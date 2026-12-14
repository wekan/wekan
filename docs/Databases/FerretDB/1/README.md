# FerretDB v1 backends

FerretDB speaks the MongoDB wire protocol and stores the data in something else.
WeKan uses the [wekan/FerretDB](https://github.com/wekan/FerretDB) fork of
FerretDB v1, which keeps the four v1 backends upstream dropped in v2, and this is
the **default database of WeKan**: `docker-compose.yml` runs FerretDB v1 on its
embedded SQLite, so there is no separate database server to install at all.

Whichever backend is used, WeKan talks only to FerretDB
(`MONGO_URL=mongodb://ferretdb:27017/wekan?directConnection=true`) — nothing in
WeKan knows what is behind it. See
[directConnection](#why-the-url-says-directconnectiontrue) for why that parameter
is not optional.

## Which one to use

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

The [supported database matrix](../../Supported.md) describes the live checks
and test scope. SQLite is the default. SQLite and vanilla PostgreSQL have also
been exercised with a real Meteor 3 client. The other backends are experimental.
SAP HANA Express uses the `hana-sql` handler and has an opt-in test target.
Existing SAP HANA Document Store deployments use `hana` with their original data.

For an existing AWS cluster, see [Amazon DocumentDB 8.0 via FerretDB proxy mode](../../Supported.md#amazon-documentdb-80).
The proxy option has separate setup and verification coverage.

## Starting one

The unified Compose file documents its database presets. Start with embedded SQLite:

```sh
docker compose up -d
```

Select another backend from the unified Compose file using its preset:

```sh
bash releases/docker-compose-backend.sh postgresql up -d
bash releases/docker-compose-backend.sh postgresql logs -f
bash releases/docker-compose-backend.sh postgresql down
```

`./build.sh` → *Docker* offers the same list, and so does `build.bat` on Windows.
For a new SAP HANA Express deployment, select the SQL handler explicitly:

```sh
FERRETDB_HANDLER=hana-sql bash releases/docker-compose-backend.sh sap-hana up -d
```

Use a full binary with `hana-sql`. The bundled server reads the master
password from `hana-config/password.json` in the Compose directory. Set
`HANA_PASSWORD` to match that password, or set `FERRETDB_HANA_SQL_URL` for
an external server. The preset's default handler is `hana` for existing
Document Store deployments.

The [unified Compose file](../../../../docker-compose.yml) uses the same WeKan
service across database profiles. A small Debian container downloads and
verifies the FerretDB binary for its architecture from the newest
[wekan/FerretDB release](https://github.com/wekan/FerretDB/releases), then caches
it on the volume. Set `FERRETDB_RELEASE` to pin a specific release.

Every platform has **two** binaries on a wekan/FerretDB release, each with its
own `.sha256sum`:

| Asset | Handlers | Used by |
| --- | --- | --- |
| `ferretdb-sqlite-<arch>` | SQLite only | Installations that only need embedded SQLite |
| `ferretdb-<arch>` | Portable handlers, including both remote libSQL handlers | Default Compose binary and external profiles |
| `ferretdb-turso`, `ferretdb-duckdb` | Portable handlers plus the selected embedded engine | Optional local builds |

WeKan release workflows download a checksum-verified asset using
[`releases/ferretdb-asset.sh`](../../../../releases/ferretdb-asset.sh).
Set `FERRETDB_VARIANT=full` for the full asset in those workflows. For a
SQLite-only Compose installation, set `FERRETDB_BINARY=ferretdb-sqlite`.

The same two binaries are published as images, `ferretdb-sqlite` and
`ferretdb`, on GHCR (`ghcr.io/wekan/...`), Docker Hub (`wekanteam/...`) and
Quay.io (`quay.io/wekan/...`).

**Seventeen of those binaries are built**, all cross-compiled from one checkout
with CGO disabled: ten Linux (`amd64`, `arm64`, `armhf`, `armv6`, `armel`,
`i386`, `ppc64le`, `s390x`, `riscv64`, `loong64`), three Windows (`win64`,
`win-arm64`, `win32`), two macOS (`mac-amd64`, `mac-arm64`) and two FreeBSD
(`freebsd-amd64`, `freebsd-arm64`). The 32-bit ARM ones are three different
builds, not three names for one: `armhf` is `GOARM=7`, `armv6` is `GOARM=6` for
the Raspberry Pi 1 and Zero, and `armel` is `GOARM=5` software floating point for
genuine ARMv5.

A FerretDB binary (`ferretdb-sqlite-<arch>`, see above) is embedded in **every** WeKan bundle, and it is the
default database on the platforms MongoDB publishes no server for — ppc64le,
s390x, riscv64, i386, armv6 and armhf — where nothing else can be. There are also
multi-arch images (`ferretdb-sqlite` and `ferretdb` on `wekanteam/`,
`quay.io/wekan/` and `ghcr.io/wekan/`) built around these same binaries, which
is why it covers every Linux one of them, including `linux/arm/v6` and
`linux/loong64` that the WeKan image cannot reach — see
[Docker CPU platforms](../../../Platforms/FOSS/Container/Docker/CPU-platforms.md).

The `hana` handler is behind the `ferretdb_hana` build tag; the released binaries
are built with it, so `--handler=hana` exists. A FerretDB built elsewhere without
that tag answers "unknown handler".

## The OpLog

FerretDB v1 can emulate a replica set (`--repl-set-name=rs0`), so Meteor *can*
tail an OpLog instead of polling. On the SQLite backend that tail keeps FerretDB's
CPU pinned and stalls loading
([#6503](https://github.com/wekan/wekan/issues/6503)); on the other backends it is
unverified. So every compose file defaults to **polling**, and both
`METEOR_REACTIVITY_ORDER=oplog,polling` and `MONGO_OPLOG_URL` are commented out —
merely setting `MONGO_OPLOG_URL` starts a tail regardless of the reactivity order
([#6498](https://github.com/wekan/wekan/issues/6498)).

FerretDB has no MongoDB change streams at all, in either version.

## Why the URL says `directConnection=true`

Every FerretDB v1 compose file connects with
`mongodb://ferretdb:27017/wekan?directConnection=true`, and dropping that
parameter breaks the stack on the first start
([#6582](https://github.com/wekan/wekan/issues/6582)):

```
MongoServerSelectionError: connect ECONNREFUSED 0.0.0.0:27017
reason: TopologyDescription {
  type: 'ReplicaSetNoPrimary',
  servers: Map(1) { '0.0.0.0:27017' => [ServerDescription] },
  setName: 'rs0', ... }
```

`0.0.0.0` appears in no compose file. It is FerretDB's own **listen** address,
and the driver was handed it by the server.

Because the `ferretdb` service runs with `--repl-set-name=rs0` (see
[The OpLog](#the-oplog) above), FerretDB answers the `hello` handshake as a
one-member replica set, and fills the `hosts`, `me` and `primary` fields with its
`--listen-addr` — the wildcard `0.0.0.0:27017`. A MongoDB driver that is not in
direct-connection mode treats such a reply as an invitation to do replica-set
**discovery**: it adopts the member list the server advertised, and drops the
seed it was given, because the server reports a name other than the one that was
dialled. So `mongodb://ferretdb:27017` turns into `0.0.0.0:27017`, which inside
the `wekan-app` container means that container itself — where nothing is
listening. Hence `ECONNREFUSED`, on a compose file that was never edited.

`directConnection=true` tells the driver to stay on exactly the host it was
given and skip discovery entirely. Measured against FerretDB v1.49.0 with the
driver the bundle ships:

| MONGO\_URL | Topology the driver ends up with |
| --- | --- |
| `mongodb://localhost:27017/wekan` | `ReplicaSetWithPrimary`, servers: `0.0.0.0:27017` — the seed was discarded |
| `mongodb://localhost:27017/wekan?directConnection=true` | `Single`, servers: `localhost:27017` |

It costs nothing else. The handshake still reports `setName: 'rs0'`, and that is
the only thing Meteor checks before it will tail an OpLog, so
`MONGO_OPLOG_URL=...?replicaSet=rs0&directConnection=true` keeps working exactly
as [#6480/#6481](https://github.com/wekan/wekan/issues/6480) left it.

This applies only to FerretDB. The MongoDB compose files talk to a real replica
set whose members are configured with names that do resolve, so they keep plain
`replicaSet=rs0` and must **not** gain `directConnection`.

## Do they all answer the same?

[Conformance.md](Conformance.md) — `./build.sh` → Tests → **All databases
(sequential)** builds the newest FerretDB v1 from source and runs one catalogue of
every query type against every database that has an image for this CPU, then
compares that they all answered the same. Results land in `../log/<datetime>/`
with every other test run's.

## Other databases

[Alternatives.md](Alternatives.md) — which databases publish images for ppc64le,
s390x and riscv64 at all (PostgreSQL is the only widely-portable one, and MongoDB
itself is amd64 + arm64 only), and what a new FerretDB v1 backend would have to
implement before WeKan could store into one of them.

## See also

- [../2/PostgreSQL.md](../2/PostgreSQL.md) — FerretDB 2, which is PostgreSQL-only
- [../../MongoDB/Oplog-Configuration.md](../../MongoDB/Oplog-Configuration.md) — what the OpLog does for WeKan
- [wekan/FerretDB](https://github.com/wekan/FerretDB) — the fork, its CHANGELOG and its releases
