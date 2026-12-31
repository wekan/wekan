# Customizing `rspack.config.js`

The `rspack` Atmosphere package generates a `rspack.config.js` at install
time. Edit it with `defineConfig` from `@meteorjs/rspack`. Accepted names are
`rspack.config.js`, `rspack.config.ts`, `rspack.config.mjs`, and
`rspack.config.cjs`.

Match both integration packages to the Meteor release:

| Meteor | `rspack` | `@meteorjs/rspack` | Capability boundary |
|---|---|---|---|
| 3.4 | `1.0.0` | `1.0.0` | Base helpers, including `extendConfig`, `disablePlugins`, and `RSPACK_DEVSERVER_PORT`. |
| 3.4.1 and 3.5 | `1.1.0` | `2.0.1` | Adds `replaceSwcConfig`, `persistDevFiles`, `enablePortableBuild`, and inherited `TOOL_NODE_FLAGS`. |
| 3.5.1 | `1.2.0` | `2.1.0` | Revised client polyfills and app-extension discovery; retains the v2 helper API. |
| 3.5.2 | `1.3.0` | `2.2.0` | Required-dependency diagnostics, mode isolation, TypeScript config dependency tracking, and full-app/TLA fixes. |
| 3.6 | `1.4.0` | `3.0.0` | Rspack core/CLI 2.2.7+, dev server 2.2.1+, React Compiler, workspace installs and separate architecture graphs. |
| 3.4.7-beta.0 | `1.1.2-beta347.0` | `2.0.2-beta.0` on 2.0, `2.2.1-beta.0` on 2.1/2.2 | Keep Rspack 1. Check for caret drift to 2.2.0. |
| 3.5.8-beta.0 | `1.3.3-beta358.0` | `2.2.1-beta.0` | Keep Rspack 1. |
| 3.6.5-beta.0 | `1.5.0-beta365.0` | `3.1.0-beta.0` | Keep Rspack 2. |

For these betas, verify with `meteor npm ls @meteorjs/rspack`. If stale,
pin the matching adapter exactly in dev dependencies. A warning can leave
an import unusable at runtime. Browser builds exclude app `server/` directories
and top-level `private/`. Server builds exclude `client/`. Check nested
imports and symlinks. Move shared logic to `imports/shared/`, read private
files through server `Assets` and test both builds in development and production.
Inspect earlier browser bundles and rotate any exposed credentials.

Inspect `.meteor/versions`, `package.json`, and the lockfile. Do not install an
arbitrary `@meteorjs/rspack` major to obtain one helper; upgrade the Meteor
release and its paired dependencies.

Meteor 3.4.4 backports static-asset fixes in `rspack@1.1.1` with
`webapp@2.1.4`; 3.5.5 uses `rspack@1.3.2` with `webapp@2.3.1`.
Both retain Rspack 1. Do not install the 3.6 npm integration to obtain these
fixes. For missing assets, stale response headers or rebuild resolver ordering,
use `meteor-debugging`'s build reference and verify the actual locked pairing.

## Required npm dependencies

With `rspack@1.3.0` and `tools-core@1.3.0` (Meteor 3.5.2), the shared manager
checks required minimums even when `meteor.autoInstallDeps` is `false` in
`package.json`. With automatic installation enabled, it installs missing or
outdated dependencies and reports changes. A satisfied dependency set is quiet.

During an ordinary build with automatic installation disabled, it prints the missing/outdated versions
and manual install commands without changing project dependencies. It continues
the build, which can still fail because those dependencies are missing. Treat
the warning as a dependency problem, not as a successful compatibility check.

An explicit `meteor update --npm` overrides the opt-out for that invocation
without changing the stored flag. Use it during authorized dependency
preparation; keep it out of an immutable CI build.

```json
{
  "meteor": {
    "autoInstallDeps": false
  }
}
```

For the 3.5.2 pairing, the core minimums are `@rspack/core` and `@rspack/cli`
1.7.1, `@meteorjs/rspack` 2.2.0, `@rsdoctor/rspack-plugin` 1.5.7, and
`@swc/helpers` 0.5.17. Keep `@swc/helpers` in runtime dependencies; the others
are build-time dev dependencies. React adds its detected refresh dependencies.
Use the versions and categories reported by the resolved integration instead
of copying these minimums to another release.

Automatic installation and the opt-out already exist in Meteor 3.5.1. That
release skips the checks when opted out and does not provide the new warning
contract. Inspect its dependencies manually or upgrade the paired integration.

For reproducible CI/Docker, resolve dependencies locally, review and commit
`package.json` and its lockfile, and use `meteor npm ci` for npm apps in the build stage
with dev dependencies available. When build-time dependency mutation is
prohibited, keep the opt-out in project configuration and resolve every warning
before CI. Do not rely on a container silently repairing an incomplete lockfile.

For Meteor 3.6's dependency set and coordinated npm peer transition,
pnpm scaffold and workspace-owned installs, read
[3.6 dependencies and workspaces](meteor-3.6-workspaces.md).
Keep the existing manager and its frozen-install command in a workspace.

## Rspack 2 configuration boundary

Meteor 3.6 supplies CSS through `css/auto`, persistent options under
top-level `cache`, `externalsType: "commonjs2"`, and compatible output settings.
Preserve those defaults. Use `migrate-to-rspack` to review app overrides that
still contain `experiments.css`, `experiments.cache`, `output.libraryTarget`,
or a hand-written `webpack-merge` integration.

Rspack 2's built-in SWC loader no longer discovers `.swcrc` itself, but
`@meteorjs/rspack@3.0.0` still reads Meteor's `.swcrc`, `swc.config.js`
or `swc.config.ts` and passes options to the loader. Do not remove a working
Meteor SWC file based only on the generic Rspack migration guide. Inspect the
effective configuration; extend it with `Meteor.extendSwcConfig`.

## Configuration example

On Meteor 3.6's pairing, use `Meteor.arch` and `Meteor.isLegacy` in
the config callback for explicit architecture compilations. These are not
runtime APIs. Read [architecture entry points](architecture-entrypoints.md)
before selecting a legacy graph or npm transpilation rules; earlier Meteor integrations
do not supply the complete flow.

```javascript
const { defineConfig } = require('@meteorjs/rspack');
const { rspack } = require('@rspack/core');

module.exports = defineConfig(Meteor => ({
  plugins: [
    Meteor.isClient && new rspack.ProvidePlugin({ _: 'lodash' }),
    new rspack.ProgressPlugin(),
  ].filter(Boolean),
}));
```

## Flags on the `Meteor` parameter

| Flag             | Type    | Meaning                                              |
|------------------|---------|------------------------------------------------------|
| `isDevelopment`  | boolean | dev mode                                             |
| `isProduction`   | boolean | prod mode                                            |
| `isClient`       | boolean | building client code                                 |
| `isServer`       | boolean | building server code                                 |
| `isTest`         | boolean | test mode                                            |
| `isDebug`        | boolean | debug mode                                           |
| `isRun`          | boolean | `meteor run`                                         |
| `isBuild`        | boolean | `meteor build`                                       |
| `arch`           | string or undefined | Explicit client compilation architecture; unset for default/shared or server compilations. Meteor 3.6 pairing. |
| `isLegacy`       | boolean | Explicit legacy compilation; Meteor 3.6 pairing. |
| `swcConfigOptions` | object | project-level SWC config (reuse in custom loaders)  |
| `assetsContext`  | string  | name of the build-assets folder                      |
| `chunksContext`  | string  | name of the build-chunks folder                      |

For `arch`/`isLegacy`, inspect the coordinated 3.6 integration first. These
flags describe the config callback, not the application's runtime `Meteor`.
Use [architecture entries](architecture-entrypoints.md) for legacy/Cordova
selection, ES5 limits and separate test programs; earlier integrations retain
shared-client entries.

## Helpers

### `extendConfig`

Deep-merge reusable or conditional Rspack configuration fragments without
replacing sibling nested keys:

```javascript
module.exports = defineConfig(Meteor => ({
  ...Meteor.extendConfig(
    { resolve: { alias: { '@ui': '/imports/ui' } } },
    Meteor.isClient ? { module: { rules: [clientRule] } } : {},
  ),
}));
```

Use direct properties for one small config. Use `extendConfig` when composing
multiple nested fragments or presets. Inspect verbose final config to confirm
the merge result.

### `extendSwcConfig` and `replaceSwcConfig`

Both apply only to app code (Meteor packages keep their own SWC config).
`extendSwcConfig` exists in Meteor 3.4+. `replaceSwcConfig` requires Meteor
3.4.1+ and `@meteorjs/rspack` v2.

```javascript
// Smart-merge custom options onto Meteor's SWC defaults
...Meteor.extendSwcConfig({
  jsc: { parser: { decorators: true } },
})
```

```javascript
// Replace Meteor's SWC config entirely. You own React-refresh, helpers, etc.
...Meteor.replaceSwcConfig({
  jsc: {
    parser: { syntax: 'typescript', tsx: true, decorators: true },
    target: 'es2020',
    transform: { react: { runtime: 'automatic' } },
  },
})
```

Prefer `extendSwcConfig`. `replaceSwcConfig` requires re-supplying React
refresh, external-helpers, etc. that Meteor sets up via `Meteor.swcConfigOptions`.

### `compileWithRspack` / `compileWithMeteor`

Routes specific npm deps to one bundler or the other.

```javascript
module.exports = defineConfig(Meteor => ({
  // Force Rspack/SWC to recompile a modern or local package
  ...Meteor.compileWithRspack(['grubba-rpc']),
  // ES5 target for one dep
  ...Meteor.compileWithRspack(['zod'], { jsc: { target: 'es5' } }),
  // Mark deps as externals so Meteor/Node load them at runtime
  ...(Meteor.isServer ? Meteor.compileWithMeteor(['sharp']) : {}),
}));
```

Use `compileWithMeteor` for:

- Native or binary deps (e.g. `sharp`).
- Atmosphere-package internals.
- `thread-stream` and similar worker-loading dependencies reached through
  logging stacks such as `pino`. Fix
  `Cannot find module '/_build/main-dev/lib/worker.js'` by adding
  `thread-stream` to `compileWithMeteor`.

### `splitVendorChunk`

Splits `node_modules` into a stable `vendor` chunk to avoid duplicating
shared deps across async chunks.

```javascript
module.exports = defineConfig(Meteor => ({
  ...Meteor.splitVendorChunk(),
}));
```

For finer control, drop the helper and use Rspack's official
`splitChunksPlugin` config.

### `persistDevFiles` (Meteor 3.4.1+)

Rspack dev server keeps build output in memory. If Meteor's web server has
to serve a file (e.g. a Workbox-generated `sw.js`), persist it.

```javascript
// every rebuild
...Meteor.persistDevFiles(['manifest.json'])

// or split strategies
...Meteor.persistDevFiles({
  once: ['sw.js'],            // first build only; rewriting re-registers SW
  always: ['manifest.json'],
})
```

Matchers: strings (`endsWith`), RegExp, or functions. HTML files persist
unconditionally.

| Strategy | When                                  |
|----------|---------------------------------------|
| `always` | every build. Default for array form.  |
| `once`   | first build only. Use for service workers and any file whose rewrite would cascade a full reload. |

### `setCache`

```javascript
...Meteor.setCache(false)        // disable
...Meteor.setCache('memory')     // in-memory only
// default: persistent
```

Disable only when investigating Rspack cache bugs or OOM. Persistent is
the rebuild-speed default.

On `@meteorjs/rspack@2.2.0` (Meteor 3.5.2), a TypeScript config and its
resolvable relative local imports participate in persistent-cache dependency
tracking. Literal static imports, `import('./local')`, re-exports, and
`require('./local')` are detected. This does not promise tracking of computed
paths, arbitrary aliases, or modules outside the app. Older integrations may
miss TypeScript dependencies; upgrade before retaining a cache workaround.

If a config edit appears stale, inspect the resolved config/import paths and
rebuild first. Clear only a confirmed stale Rspack cache; use the recovery flow
in `migrate-to-rspack` instead of disabling caching permanently.

### `disablePlugins`

Match by constructor name string, RegExp, or predicate.

```javascript
...Meteor.disablePlugins([
  'DefinePlugin',
  /Html/i,
  p => p?.constructor?.name === 'CustomConsoleLogPlugin',
])
```

### `enablePortableBuild` (Meteor 3.4.1+)

Default: `Meteor.isDevelopment` and `Meteor.isProduction` are replaced at
build time, enabling dead-code elimination of dev-only blocks.

```javascript
...Meteor.enablePortableBuild()
```

Keeps both as runtime checks. Bundle gets larger; dev/prod branches both
ship. Use only when one bundle must run in both environments without
rebuilding.

`Meteor.isClient`, `Meteor.isServer`, `Meteor.isTest` are always replaced
at build time regardless of this flag.

## Custom `HtmlRspackPlugin`

Replace or extend the default plugin to inject `<meta>` tags, CSP, etc.

```javascript
module.exports = defineConfig(Meteor => ({
  plugins: [
    Meteor.HtmlRspackPlugin({
      meta: {
        viewport: 'width=device-width, initial-scale=1, shrink-to-fit=no',
        'theme-color': '#4285f4',
      },
    }),
  ],
}));
```

A `client/main.html` (or whatever the entry folder uses) still applies
customizations through Meteor's HTML pipeline.

## Dev server port

`rspack.config.js`'s `devServer.port` is reserved. Use the env var:

```bash
RSPACK_DEVSERVER_PORT=3232 meteor run
```

Meteor manages the Rspack dev server so it can coordinate with Meteor's
own server; the port must be passed through env so both processes agree.

## Logging knobs

```javascript
module.exports = defineConfig(Meteor => ({
  stats: 'detailed',
  infrastructureLogging: { level: 'info' },
}));
```

`stats` controls bundle info per compilation. `infrastructureLogging.level`
controls HMR verbosity in terminal and browser; off by default.

To see the final config Meteor produces, enable
`"meteor": { "modern": { "verbose": true } }` in `package.json`.

## Reserved config keys

Rspack `entry` and `output` are owned by the integration. Overriding them
triggers warnings. Everything else is fair game.

## Reserved build folders

Do not edit:

- `_build/*`: Rspack entry, intermediate app, overridden Meteor entry.
- `public/build-assets/*`, `private/build-assets/*`: built static assets.
- `public/build-chunks/*`: dynamic-import code splits.

Meteor 3.5.2 adds `-test` and `-app-test` asset/chunk contexts; a
`METEOR_LOCAL_DIR` basename can also suffix contexts. Include actual generated
variants in external formatter, linter, test, and IDE ignores. Keep the active
build handoff visible to Meteor itself.

Auto-added to `.gitignore`. To rename, set in `package.json`:

```json
{
  "meteor": {
    "buildContext": "build",
    "assetsContext": "assets",
    "chunksContext": "chunks"
  }
}
```

## TypeScript declarations

Rspack/SWC transpiles TypeScript but does not type-check it or select Meteor
package declarations. New Meteor 3.6 typed scaffolds select native declarations and generate them
during creation. Existing app upgrades preserve their provider. After cloning
or changing packages, native apps run `meteor types` before type-checking. Keep working `zodern:types`/`@types/meteor` setups
unless the task includes a provider migration; run the app's local `tsc`
separately. A configured checker such as the TypeScript scaffold's
`TsCheckerRspackPlugin` is a separate layer that can check during builds;
preserve it when working. See the
`meteor-typescript` skill for provider configuration and checking.
If it is not installed, consult the
[declaration guide](https://docs.meteor.com/cli/using-core-types).

## Memory limits

Rspack runs as a child process and may OOM on large apps. Raise the heap
for tool processes temporarily when capturing evidence (Meteor 3.4.1+):

```bash
TOOL_NODE_FLAGS="--max-old-space-size=16384" meteor run
```

On Meteor 3.4.0, use `NODE_OPTIONS="--max-old-space-size=16384"`.

First distinguish a one-shot build failure from growth during a long watch
session. Audit large directories visible to Meteor and check the exact release
for fixes. Test heap size and persistent cache as separate variables; revert a
change that does not improve the failure or a measured memory trend.

---
Source: https://github.com/meteor/meteor/blob/devel/v3-docs/docs/about/modern-build-stack/rspack-bundler-integration.md
