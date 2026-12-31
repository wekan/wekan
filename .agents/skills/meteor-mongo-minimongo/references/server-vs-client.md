# Server Mongo vs client Minimongo

| Aspect             | Server (Mongo, async)             | Client (Minimongo, sync)        |
|--------------------|-----------------------------------|---------------------------------|
| Read one           | `await c.findOneAsync(id)`        | `c.findOne(id)`                 |
| Read many          | `await c.find(q).fetchAsync()`    | `c.find(q).fetch()`             |
| Count              | `await c.find(q).countAsync()`    | `c.find(q).count()`             |
| Insert             | `await c.insertAsync(d)`          | `c.insert(d)` (inside stub only)|
| Update             | `await c.updateAsync(q, m)`       | `c.update(q, m)` (stub only)    |
| Remove             | `await c.removeAsync(q)`          | `c.remove(q)` (stub only)       |
| Index              | `await c.createIndexAsync(...)`   | not applicable                  |

Isomorphic code runs on both sides. Use the async API throughout; on the
client the lookup is local but remains Promise-based, so code after `await`
resumes in a later microtask.

To explain a query, use the Mongo shell (`meteor mongo`) and run
`db.<collection>.find(...).explain("executionStats")`. Meteor does not
expose a `Cursor#explain` on the collection API.

## Driver selection

Meteor 3.6.5-beta.0 uses driver 7.10.0. Check the oldest server behind
`MONGO_URL` and `MONGO_OPLOG_URL` without printing credentials. The 3.5.8-beta.0
and 3.4.7-beta.0 backports keep 6.16.0.

| Oldest server | 3.6.5-beta.0 selection |
|---|---|
| 4.4+ | Use the default. Remove any temporary override with `meteor remove npm-mongo-legacy`. |
| 4.2 | `meteor add npm-mongo-legacy@=7.0.0` loads driver 6.22.0. |
| 3.6 or 4.0 | `meteor add npm-mongo-legacy@=6.9.0` loads driver 6.9.0. |

Prefer a server upgrade. Both temporary drivers lack the 7.x SRV and OIDC
fixes. Use the provider's standard `mongodb://` URI and review the
[advisories and migration notes](https://github.com/meteor/meteor/releases/tag/release/METEOR%403.6.5-beta.0).
Verify `MongoInternals.NpmModules.mongodb.version` from `meteor/mongo` on
the server. Drivers 7.10.0 and 6.22.0 ignore `timeoutMS` and `timeoutMode`.
Set stage-specific limits such as `serverSelectionTimeoutMS` instead.

---
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/api/collections.md
