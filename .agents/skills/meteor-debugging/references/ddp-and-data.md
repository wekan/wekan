# DDP and data

Read this reference for missing or stale client data, subscription readiness,
reconnects, WebSocket or proxy symptoms, and Mongo versus Minimongo mismatches.

## Find the first divergence

Trace the same selected record or event through these boundaries:

```text
server query
-> publication output or low-level added/changed/removed
-> DDP connection and messages
-> subscription ready
-> Minimongo collection
-> reactive query
-> rendered UI
```

Do not skip from server Mongo directly to the UI. A correct server query does
not prove that authorization allowed publication, DDP delivered the change,
the subscription became ready, Minimongo stored the named collection, or the
reactive view consumed it.

| First divergence | Continue with |
|---|---|
| Query or modifier | `meteor-mongo-minimongo` |
| Publication selection, readiness, or low-level messages | `meteor-pubsub` |
| Method result or optimistic reconciliation | `meteor-methods` |
| Render after correct Minimongo state | `meteor-react` or `meteor-blaze` |
| Proxy, health, routing, or deployed WebSocket path | `meteor-deployment` |

## DDP and WebSocket evidence

In browser DevTools, inspect connection state and filter the Network panel by
WS. Compare a passing and failing session: handshake, disconnect time, close
code, reconnect, message ordering, proxy route, and idle timeout.

Meteor 3.5+ has a pluggable DDP transport. Only that branch should offer
transport selection or transport-specific settings. On earlier Meteor 3
releases, keep the browser and proxy evidence but do not prescribe the 3.5+
transport configuration.

On 3.4.7-beta.0, 3.5.8-beta.0 and 3.6.5-beta.0, check compressed SockJS
close reasons. For inflate errors, 1008 indicates a queue or process budget
limit, 1009 an oversized message. Test bursts separately from single payloads.
Avoid raising limits before measuring memory use.

For slow uWS consumers, 3.6.2 changed the outgoing buffer from 16 MiB to
unlimited. Set `packages["ddp-server"].uws.maxBackpressure` in KiB
(`16384` restores 16 MiB). 3.5.8-beta.0 keeps the fixed limit. This setting
does not control incoming messages.

A changed transport is not a generic reconnect fix. Confirm whether the
failure is transport, proxy, session, method, publication, or application
state first.

With `ddp-client@3.4.1` (Meteor 3.5.2), default browser DDP URL derivation uses
the page's host and protocol while preserving the app path prefix from runtime
configuration. `DDP_DEFAULT_CONNECTION_URL` still overrides the default.
Compare the page URL, `ROOT_URL`, path prefix, explicit override and actual
handshake. Older code can choose `ROOT_URL`'s protocol even when the browser
page uses another one; check the release fix before changing transports or
disabling HTTPS. `ROOT_URL` still matters for generated absolute URLs and OAuth.

For intermittent login disconnects on Meteor 3.5/3.5.1, also inspect whether
the first divergence is a change-stream observer replay. `mongo@2.5.1` in
3.5.2 fixes replay of events already represented by a causal primary snapshot.
Use `meteor-mongo-minimongo` for that confirmed cause, not a transport rewrite.

Meteor 3.6 adds two narrower fixes. Inspect resolved packages and
capture message order before deciding either applies:

| Evidence | Version-specific next step |
|---|---|
| uWebSockets repeatedly reconnects during DDP version negotiation, with a missing `failed` frame | `ddp-server@3.6.0` flushes queued frames before closing. Compare the selected transport, offered/supported versions and delivered frame. Earlier adapters can drop that frame; general disconnects still need proxy/session/application evidence. |
| `Server sent add for existing id` during resubscribe with a pending optimistic method write | `ddp-client@3.4.2` merges repeated server fields into the saved snapshot and retains the visible stub value until writes settle. Check pending writes and publication strategy; use `meteor-pubsub` for retention/cleanup decisions. This does not legalize arbitrary duplicate server publications or eliminate all reconciliation bugs. |

For oversized events, lost history or a reconnect between fragments, inspect
`mongo@2.6.0` (Meteor 3.6) and MongoDB 6.0.9+/7+ before changing transports.
Use `meteor-mongo-minimongo` for split-event recovery and observer resync;
verify resulting DDP/Minimongo state instead of clearing client collections.

Meteor 3.4.4 (`ddp-server@3.2.3`), 3.5.5 (`3.5.1`) and 3.6.1 (`3.6.1`)
harden malformed control frames and contain handler failures. Inspect the frame and resolved
package before adding retries; earlier packages lack these guards. Keep
argument validation and authorization in application methods/publications.
DDP protocol checks do not protect the separate development HMR socket.

## Mongo and Minimongo inspection

On Meteor 3.6, `mongo@2.6.0` separately fixes fieldless
replication. An ID-only repeated `added` can omit `fields`; earlier packages
may throw `Cannot convert undefined or null to object`. Capture that message
and distinguish it from 3.6's pending-stub duplicate-add fix. Use
`meteor-pubsub` for retained document ownership; missing fields preserve data,
while wire `cleared` removes fields; a null field value is not removal.
Do not clear shared Minimongo data.

After a 3.4.4, 3.5.5 or 3.6.1 update, a query can legitimately switch to
polling because its live selector differs from MongoDB semantics. For `$type`,
negated `$elemMatch`, PCRE-only regexes or divergent collation, use
`meteor-mongo-minimongo` to check package pairing and fallback. Do not strip
the selector, clear Minimongo or force a live driver as a diagnostic shortcut.

Use the local shells for read-first evidence:

```bash
meteor mongo
meteor shell
```

Record the database, collection, selector, user or tenant scope, and relevant
field types. Inspect selected fields rather than dumping complete collections.
Remember that Minimongo is a client cache populated by publications, not a
mirror of every server document.

`npm-mongo@6.16.3` (Meteor 3.5.2) redacts embedded credentials in invalid
`MONGO_URL` startup warnings and lets the compatibility probe honor the URI's
TLS settings. Older probes forced TLS with invalid-certificate acceptance.
Keep copied diagnostics redacted on every version. Inspect URI/TLS/CA settings
and compare against the fixed package before adding certificate-validation
bypasses. A successful startup compatibility probe does not prove the
application connection or all its queries are healthy.

`meteor reset --db` deletes the local database. It is not diagnosis. Never run
it without confirming the exact target, proving the data is disposable, and
obtaining approval for deletion when the user's intent did not already include
it.

## Readiness

Do not use a delay or browser `networkidle` to infer subscription readiness.
Observe `sub.ready()` in Meteor tests or wait for the specific visible result
in browser tests. Include a diagnostic timeout that reports the unmet
condition, current connection state, and selected document count.

---
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/performance/ddp-transport.md
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/generators/changelog/versions/3.5.2.md
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/generators/changelog/versions/3.6.0.md
