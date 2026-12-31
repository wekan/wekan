# Native hot code push

## Decide whether the update can use HCP

HCP replaces compatible web code/assets in the installed Cordova shell. It
does not install new native plugins, upgrade Cordova platforms, or alter
native permissions, app identity, icons or signing. A Meteor upgrade can
change the native compatibility contract; do not assume every installed
binary can accept its client bundle.

Compare generated native changes, not merely edited filenames or the Meteor
release label. The compatibility hash covers platform/plugin versions; it does
not capture every native permission or configuration change. Those changes
still need a new binary even when the hash is unchanged.

When a change needs native code/configuration, rebuild and distribute a new
binary and preserve backend compatibility for old installations. Keep native
hash validation active during rollout. `AUTOUPDATE_VERSION` sets the web bundle
version. Native clients check the compatibility hash separately.

## Upgrade with installed store binaries

Use the plugin and platform versions from the shipped binary and compare its
per-platform `cordovaCompatibilityVersions` with the candidate deployment's
`/__cordova/manifest.json`. Check the selected `webapp` version in
`.meteor/versions` and its `Cordova.depends` for the default plugin. A pin in
`.meteor/cordova-plugins` takes precedence. An empty file can still produce
a build that includes the plugin. Check generated native plugin metadata.

Meteor 3.6.5-beta.0 defaults to `cordova-plugin-meteor-webapp@2.0.6-beta.0`.
Even without OAuth, rebuild Android and iOS clients to receive updates for
the changed plugin set. Test old and rebuilt clients in staging. Recheck
the final versions before a store rollout. 3.4.7-beta.0 and 3.5.8-beta.0
keep their previous plugins. The older workaround below is specific to 2.0.4.

For the `cordova-plugin-meteor-webapp` security change, mention the incident
only when the upgrade target is listed below and a shipped HCP client using
`2.0.4` would reject the server bundle built with `2.0.5`. Use one sentence
and the exact link for that target. Skip this release note for all other
targets and for matching manifests. Diagnose other mismatches from their own
inputs. Users receive the native fix when they install a patched store build.

| Upgrade target | Cordova breaking change |
| --- | --- |
| 3.6.1 | [Installed apps and Hot Code Push](https://github.com/meteor/meteor/blob/84a46d4a618619766b330c6e7cfa268d257fe178/v3-docs/docs/generators/changelog/versions/3.6.1.md#hot-code-push-for-installed-cordova-apps) |
| 3.5.5 (backport) | [Installed apps and Hot Code Push](https://github.com/meteor/meteor/blob/84a46d4a618619766b330c6e7cfa268d257fe178/v3-docs/docs/generators/changelog/versions/3.5.5.md#hot-code-push-for-installed-cordova-apps) |
| 3.4.4 (backport) | [Installed apps and Hot Code Push](https://github.com/meteor/meteor/blob/84a46d4a618619766b330c6e7cfa268d257fe178/v3-docs/docs/generators/changelog/versions/3.4.4.md#hot-code-push-for-installed-cordova-apps) |

If the user needs HCP to continue until a new store build is ready, confirm
that the relevant installed binaries contain `2.0.4` and the rest of the
compatibility inputs match. Offer the temporary app pin:

```bash
meteor add cordova:cordova-plugin-meteor-webapp@2.0.4
```

Apply it only when the upgrade calls for a staged rollout with HCP on those
binaries. Verify HCP against the shipped binaries and preserve any newer pin
that matches the shipped build. Report the temporary pin in the upgrade
summary, including the security fix it defers, the hash and device verification
status, and the removal step. Remove the temporary pin with
`meteor remove cordova:cordova-plugin-meteor-webapp` before building the
patched binaries. Confirm the new build embeds `2.0.5` or a later fixed version
and coordinate the HCP manifest switch with the store rollout.

## Rejected asset manifests

For a rejected manifest, inspect the specific asset or version value. Asset
paths must be nonempty, relative and free of traversal/null components;
version values must be safe single directory names, excluding reserved
download directories. Correct the producer or malformed manifest instead of
disabling validation or forcing a compatibility hash. Preserve valid filenames:
platform handling of percent escapes differs, so do not blanket-decode or
rename every percent-containing path. Verify download, activation and rollback
on each target platform.

## Find the failed stage

Inspect `.meteor/versions` for HCP packages (`hot-code-push`, `autoupdate`,
`reload`); inspect the native build's Cordova plugin metadata for the webapp
plugin version. Minimal/custom apps may omit HCP packages.
The default `meteor-base` setup supplies HCP. Compare an installed native
build with its intended server, not just with a successful browser reload.

| Stage | Evidence and next decision |
|---|---|
| Backend produced the update | Verify the deployed `web.cordova` bundle and changed version. A `--server-only` deployment can serve HCP; a build excluding that client target cannot. |
| Device reached the server | Check the embedded build URL, `--mobile-server` for local work, public `ROOT_URL`, and any DDP override. Distinguish network/TLS/cleartext failures from compatibility. |
| Client learned the version | Inspect DDP subscription/device logs and changed version hashes. A fixed `AUTOUPDATE_VERSION` must be changed when intentionally delivering another update. |
| Client fetched the current manifest | Compare the version in `/__cordova/manifest.json` through the public proxy/CDN and directly at the origin. Inspect GET response headers and cache hits. If the public manifest is stale, bypass caching for this endpoint and purge its stale copy; keep versioned asset caching separate. |
| Native shell accepted it | Read compatibility rejection logs. A platform/plugin mismatch calls for the native-version comparison and binary rollout above. |
| Assets downloaded | Check the failing URL, response, connectivity and device storage. Large `public/` files can block update downloads; relocate only confirmed problem assets as the app requires. |
| Pending version became active | Verify download completion, pending-version selection and reload. Custom reload code can reload the old bundle if it bypasses the native switch. |
| New client started | Capture the first startup failure or rollback on the device. A version notification or download alone does not prove successful startup. |

An iOS-only production failure can be a cached manifest even when development
and Android update correctly. A [Meteor 3.2.2 reporter confirmed this repair](https://forums.meteor.com/t/cordova-ios-hot-push-code/63707/6).
Meteor marks its manifest non-cacheable; a proxy must preserve that behavior.
Verify a subsequent deployment changes the public manifest version and reaches
the device. A fresh manifest with a real plugin mismatch still requires the
compatibility decision above. Use `meteor-deployment` for the proxy change.

Use selected version values and stage transitions for diagnostics. Never log
full runtime settings, session credentials or private payloads to inspect HCP.
Collect native logs through Android Studio/Xcode and WebView debugging when
needed; use `meteor-debugging` if the failure still spans unknown layers.

## Reload behavior

Cordova HCP reloads the whole client even for CSS-only changes. Browser CSS
refresh and development HMR are different paths; do not promise state-preserving
CSS HMR in a production native app merely because a browser supports it.

Prefer the built-in reload path. When an app already customizes reloads,
inspect that code against its resolved Meteor/reload/webapp-plugin versions:
the native pending bundle must be selected before a forced page reload. The
docs describe `WebAppLocalServer.switchToPendingVersion` and the retry callback
of `Reload._onMigrate`; these are version-sensitive integration hooks, not a
reason to add custom reloader code to every app. Preserve unsaved-state handling
and remove temporary instrumentation after reproducing the repair.

For local HTTP failures, see
[configuration and plugins](configuration-and-plugins.md). A development-only
network exception is not a production compatibility or TLS repair.

---
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/troubleshooting/hot-code-push.md
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/packages/autoupdate.md
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/about/cordova.md
