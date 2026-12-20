# Dev: WeKan for Nextcloud — building, publishing to the App Store, and integrations

## Remaining before App Store publication

**Status on 2026-12-19 (UTC):** the public Nextcloud App Store catalog has no `wekan`
entry. The latest published WeKan release observed was v13.73; the companion
checkout has changes not yet published to `wekan/nextcloud`. Certificate
registration and repository secrets have not been verified. The older Linux
matrix results below do not verify the current release.

1. **Publish the source and a compatible WeKan image.** The maintainer must
   publish the pending `wekan/nextcloud` changes and choose or publish a WeKan
   release whose image contains the current integration,
   `/build/nextcloud-exapp-capability.json` and the FerretDB binary. Verify the
   selected version rather than assuming an older image has the required code.
2. **Re-run the acceptance matrix for that source and release.** After
   [bootstrapping](#local-and-deployment-validation), run
   `bash build.sh nextcloud-tests` on Linux x86_64 for Nextcloud 32–35 and the
   FRP/mTLS `/cloud` case. The attempted x86_64 Docker run on the ARM Mac did
   not complete. On 2026-12-19 (UTC), an isolated Docker amd64 test with
   Node 26.15.1 and Rspack 2.3.7 passed under Rosetta. A full Linux-amd64
   source build later reached the server build, but Docker Desktop's 8 GiB
   VM ran out of memory and returned SIGKILL. Increase the VM memory setting
   before rerunning the complete Nextcloud 32–35 matrix.
3. **Test actual Docker-managed deployment.** With AppAPI and HaRP, verify
   certificate installation and FRP/mTLS, both amd64 and arm64 images, user
   isolation, administrator permissions, WebSockets, attachments, restart,
   volume-preserving upgrade and backup restore. The ARM64 image's direct
   connection to Nextcloud 32 passed basic tests, but that is not a
   Docker-managed HaRP deployment test.
4. **Validate Assistant separately.** The optional bridge and customized
   Context Agent currently declare Nextcloud 32 only. With a configured local
   tool-calling provider, test authentication, user and site-admin permissions,
   confirmation and board creation on newer versions before extending their
   version metadata. Their installation and distribution are separate from the
   ExApp Store workflow; the normal matrix does not run the AI-provider test.
5. **Complete App Store registration and credentials.** If not already done,
   obtain the signing certificate for app ID `wekan` and register the app.
   Configure repository secrets `NEXTCLOUD_APP_PRIVATE_KEY`,
   `NEXTCLOUD_APP_PUBLIC_CRT`, `NEXTCLOUD_APPSTORE_TOKEN`, `GHCR_AUTH` and
   `WEKAN_REPO_TOKEN`, including read access to `wekan/nextcloud`. See
   [certificate and registration](#b2-get-a-signing-certificate-one-time) and
   [secrets](#a5-secretskeys-to-add-wekanwekan).
6. **The maintainer runs the standalone publication workflow.** Run
   [nextcloud.yml](../../../../../../.github/workflows/nextcloud.yml) manually
   with the selected published WeKan version, then check its job summary and
   the App Store listing. It builds the versioned images, signs the archive and
   submits it; missing secrets cause a no-publication skip. The normal WeKan
   release workflows do not run it.

---

This guide describes the existing WeKan ExApp, its separate App Store release
workflow, validation, and available Nextcloud integrations. Publication and
production validation remain outstanding as listed above.

WeKan already publishes public Docker images from release-all.yml's `docker` job —
`wekanteam/wekan`, `quay.io/wekan/wekan`, `ghcr.io/wekan/wekan` — and already ships OIDC
support (`packages/wekan-oidc/`), both of which the Nextcloud paths below build on.

**How to add a secret:** GitHub → the `wekan/wekan` repo → **Settings → Secrets and
variables → Actions → New repository secret**; or `gh secret set NAME --repo wekan/wekan`
(paste the value) / `gh secret set NAME --repo wekan/wekan < file`. For the private key:
`gh secret set NEXTCLOUD_APP_PRIVATE_KEY --repo wekan/wekan < ~/.nextcloud/certificates/wekan.key`.

---

## 0. Two ways to ship on Nextcloud — and which one fits WeKan

| Track | What it is | Runtime | Fits WeKan? |
|---|---|---|---|
| **Classic App Store app** | PHP app running **inside** the Nextcloud process | Nextcloud PHP | ❌ WeKan is Meteor/Node — can't run in PHP |
| **External App (ExApp) via AppAPI** | App backend runs as an **external Docker container**, managed by Nextcloud's **AppAPI** and a **Deploy Daemon** | any language / Docker | ✅ **This is WeKan's path** — it already has a Docker image |

**Key reality check:** AppAPI is **not a generic reverse proxy**. WeKan's current image
**will not deploy as-is** — the container must implement the **AppAPI handshake**. So
"use the WeKan Docker image at Nextcloud" means: build a thin **ExApp wrapper** around it,
add an `appinfo/info.xml` with an `<external-app>` block, and publish that to the App
Store (the image lives in a registry the app references).

---

## A. Building WeKan for Nextcloud

### A1. Companion repository implementation

`.tools/w/nextcloud` is the checkout of `wekan/nextcloud`:

```text
appinfo/info.xml       App Store metadata, USER routes and admin-ID setting
ex_app/gateway.mjs     AppAPI lifecycle, navigation, authenticated HTTP/WebSocket proxy
ex_app/start.mjs       persistent storage, privilege drop, HaRP and process supervision
Dockerfile            selected WeKan image plus the HaRP FRP client
tests/gateway.test.mjs HTTP/WebSocket, authentication and lifecycle regression tests
README.md             build, pre-store installation, storage and validation steps
```

The metadata requires Nextcloud 32–35 and a HaRP deploy daemon. `NEXTCLOUD_ADMIN_USERS`
is a JSON array of exact Nextcloud IDs, for example `["admin"]`. Empty means no
WeKan site administrators. A first visitor does not automatically become an admin. Set
`WEKAN_PUBLIC_URL` to the browser-visible HaRP URL ending in `/exapps/wekan/` if
the deploy daemon's `NEXTCLOUD_URL` is only an internal callback address.

### A2. Nextcloud sign-in and lifecycle

The gateway checks AppAPI's shared-secret headers on HTTP and WebSocket requests.
It replaces incoming identity headers with a signature made using a random key
known only to the gateway and the child WeKan process. WeKan's opt-in
`server/nextcloud.js` login handler reads the identity from the DDP connection,
not from user-supplied login arguments. Resume tokens cannot switch to another
Nextcloud user's account. Accounts are isolated by Nextcloud URL and user ID;
no username/email matching is used. The normal disabled-user check still applies.
HTTP file requests use the same identity. Other WeKan deployments are unaffected
unless `NEXTCLOUD_EXAPP=true` is explicitly set.

`GET /heartbeat` responds immediately while the app starts. System-authenticated
`POST /init` reports progress to `/ocs/v1.php/apps/app_api/ex-app/status` once
WeKan's capability/health endpoint is ready. `PUT /enabled` registers/removes the
menu and its navigation script; disabling also closes active WebSocket tunnels.
The menu opens the WeKan app through HaRP under `/exapps/wekan/`.

All app routes require a Nextcloud user. Anonymous WeKan sharing outside
Nextcloud is not available through this package. OIDC is still an option for a
separately hosted WeKan, but is not required for this ExApp's sign-in.

### A3. Container and persistent SQLite storage

One AppAPI container contains three supervised services: the gateway, WeKan and
FerretDB v1 SQLite. It uses the FerretDB binary already included in the selected
WeKan image. WeKan and FerretDB listen only on loopback ports. An FRP child is
started for HaRP tunnel mode; direct-connect mode uses `APP_HOST`/`APP_PORT`.
The launcher initializes volume ownership as root, then drops to the WeKan UID.
No Docker socket mount or privileged container is required.

`WRITABLE_PATH=$APP_PERSISTENT_STORAGE/wekan`, with sibling directories
`files/db`, `files/attachments`, and `files/avatars`. Keep the whole persistent
volume across upgrades. Back it up with the container stopped and verify restore.
This package installs a new instance; migration from another WeKan deployment is
not automatic. SQLite recovery procedures for other packaging formats are not
invoked by this launcher.

The old Docker Socket Proxy path is not supported: WeKan needs HaRP WebSockets.
See the companion README for `occ app_api:app:register` test-install instructions.

### A4. Standalone `nextcloud.yml` publishing workflow

[nextcloud.yml](../../../../../../.github/workflows/nextcloud.yml) is started separately
from GitHub Actions **Run workflow** or the command below, after the selected
WeKan release and Docker image exist. To retry a failed publication, run it again
with the same version:

```sh
# Replace VERSION with the selected published WeKan version, without v.
gh workflow run nextcloud.yml -f version=VERSION
```

The standalone job checks the upstream GitHub release and App Store catalog, skips an
already-published app version, and builds only a missing versioned ExApp image.
Metadata uses a three-part app version (for example `13.73.0` for WeKan `13.73`)
and image tag `vVERSION`. An existing release tarball is reused instead of overwritten. Git
metadata and temporary files are excluded from new tarballs; the signing key is
stored outside the package and cleaned up afterward. The certificate verifies
the signature before the App Store request. A rejected request fails the job.

Before publishing, it runs the companion Node and Context Agent Python suites,
checks the bridge's version guard and unauthorized requests against Docker
Nextcloud 32 and 35, and checks an amd64 ExApp test image's lifecycle. The full
native Nextcloud matrix and Assistant's real-provider tests remain separate.
Neither the companion branch nor the image's `latest` tag is changed: completing
an older release must not roll back a newer version. The signing certificate must
already be registered with the App Store; the workflow does not register or
replace certificates. No live signing/publication was exercised during the
implementation; Docker deployment validation and publication credentials remain required.

### A5. Secrets/keys to configure (`wekan/wekan`)

Their configuration has not been verified. Check all five before running the
workflow:

| Secret | What it is |
|---|---|
| `NEXTCLOUD_APP_PRIVATE_KEY` | The app signing **private key** (`wekan.key`) |
| `NEXTCLOUD_APP_PUBLIC_CRT` | The Nextcloud-issued **certificate** (`wekan.crt`) |
| `NEXTCLOUD_APPSTORE_TOKEN` | App Store developer API token |
| `WEKAN_REPO_TOKEN` | Token with read access to `wekan/nextcloud` |
| `GHCR_AUTH` | Base64-encoded `username:token` permitted to publish the ExApp image to GHCR |

---

## B. Publishing an app to the Nextcloud App Store (files, build, publish, docs)

Same store (apps.nextcloud.com) for both tracks; an ExApp just adds the `<external-app>`
block and references a container image instead of shipping PHP.

### B1. Existing app files

The companion repository already contains `appinfo/info.xml`, the ExApp
gateway and a Dockerfile. The metadata declares Nextcloud 32–35; this is a
separate support range from the optional Assistant components. The workflow
prepares versioned metadata for each release.

### B2. Get a signing certificate (one-time)
```sh
mkdir -p ~/.nextcloud/certificates && cd ~/.nextcloud/certificates
openssl req -nodes -newkey rsa:4096 -keyout wekan.key -out wekan.csr -subj "/CN=wekan"
```
Submit the CSR through the
[App Store review form](https://apps.nextcloud.com/developer/apps/submit) or
as a pull request to `nextcloud/app-certificate-requests`. After approval,
obtain `wekan.crt`. Keep the private key secret.

### B3. Register the app
At `https://apps.nextcloud.com/developer/apps/new`, providing the public cert and a
signature over the app id:
```sh
echo -n "wekan" | openssl dgst -sha512 -sign ~/.nextcloud/certificates/wekan.key | openssl base64
```

### B4. Build, sign, and upload a release
1. Package the app folder as `.tar.gz` (must contain `appinfo/info.xml`). **`krankerl`**
   automates packaging/signing.
2. Sign the tarball:
   ```sh
   openssl dgst -sha512 -sign ~/.nextcloud/certificates/APP_ID.key app.tar.gz | openssl base64
   ```
3. Upload — the store **fetches a download URL** (not a multipart upload):
   ```
   POST https://apps.nextcloud.com/api/v1/apps/releases
   { "download": "https://…/app.tar.gz", "signature": "<base64>", "nightly": false }
   ```
   A pre-release id in the version (e.g. `-alpha.1`) → **beta** channel; `nightly:true` →
   **nightly**.
4. **CI:** WeKan's `nextcloud.yml` performs these steps itself; it does not use
   a third-party App Store publishing action.

### B5. Documentation (verified)
| Topic | URL |
|---|---|
| AppAPI & External Apps (admin) | https://docs.nextcloud.com/server/latest/admin_manual/exapps_management/AppAPIAndExternalApps.html |
| Managing Deploy Daemons | https://docs.nextcloud.com/server/latest/admin_manual/exapps_management/ManagingDeployDaemons.html |
| Deploy Configurations (HaRP/DSP) | https://docs.nextcloud.com/server/latest/admin_manual/exapps_management/DeployConfigurations.html |
| ExApp Overview (dev) | https://docs.nextcloud.com/server/latest/developer_manual/exapp_development/development_overview/ExAppOverview.html |
| Deployment (`/heartbeat`, `/init`, env vars) | https://docs.nextcloud.com/server/latest/developer_manual/exapp_development/tech_details/Deployment.html |
| Authentication (`AUTHORIZATION-APP-API`) | https://docs.nextcloud.com/server/latest/developer_manual/exapp_development/tech_details/Authentication.html |
| Routes (`info.xml <routes>`) | https://docs.nextcloud.com/server/latest/developer_manual/exapp_development/tech_details/api/routes.html |
| AppAPI source | https://github.com/nextcloud/app_api |
| HaRP daemon | https://github.com/nextcloud/HaRP |
| Python skeleton ExApp | https://github.com/nextcloud/app-skeleton-python |
| nc_py_api (Python framework) | https://github.com/cloud-py-api/nc_py_api |
| App Store Developer Guide | https://nextcloudappstore.readthedocs.io/en/latest/developer.html |
| Code signing | https://docs.nextcloud.com/server/latest/developer_manual/app_publishing_maintenance/code_signing.html |
| Publishing rules | https://docs.nextcloud.com/server/latest/developer_manual/app_publishing_maintenance/publishing.html |
| Release automation (GitHub Actions) | https://docs.nextcloud.com/server/latest/developer_manual/app_publishing_maintenance/release_automation.html |
| krankerl CLI | https://github.com/ChristophWurst/krankerl |
| app-certificate-requests | https://github.com/nextcloud/app-certificate-requests |
| Release upload API | https://apps.nextcloud.com/api/v1/apps/releases |

---

## C. Nextcloud integrations

The ExApp provides Nextcloud navigation and sign-in. Deck, WebDAV and CalDAV
are separately configured WeKan integrations and do not require the ExApp.

### C1. Using Nextcloud AI in WeKan

Nextcloud 32's existing header Assistant can use WeKan through the optional
native bridge and customized Context Agent 2.13.0 in the
[WeKan Nextcloud companion repository](https://github.com/wekan/nextcloud).
The bridge binds each request to the signed-in user and WeKan enforces that
user's API permissions. Creating boards and generic API calls require explicit
confirmation. Site-administrator rights are assigned only through the ExApp's
`NEXTCLOUD_ADMIN_USERS` configuration.

Install the native bridge and customized Context Agent separately, as described
in the companion README. They declare Nextcloud 32 only; compatibility with
33–35 has not been established. A site admin must configure a tool-calling
Task Processing provider. For local processing, use a local provider such as
Ollama and verify the selected provider: Nextcloud Assistant can also use cloud
providers, and other enabled Context Agent tools may contact external services.

The standalone WeKan server does **not** directly call Nextcloud's Task
Processing API. That would be a separate integration; see the
[Task Processing documentation](https://docs.nextcloud.com/server/stable/developer_manual/digging_deeper/task_processing.html).

### C2. Integration matrix

| Feature | Current behavior |
|---|---|
| **Assistant** | Optional user-bound WeKan API tools on Nextcloud 32, with action confirmation; newer versions need validation. |
| **Deck** | [Import Deck boards and refresh a WeKan list](../../../../../Features/Board-Sidebar/Board-Settings/Import-Export/Nextcloud-Deck/README.md) from the Deck API. WeKan can export Deck-shaped JSON, but this is not automatic two-way synchronization or a direct Deck import. |
| **Sign-in** | The ExApp uses the signed-in Nextcloud user; standalone WeKan also supports OIDC, configured separately. |
| **Files** | A site admin can configure Nextcloud Files as [WebDAV attachment storage](../../../../../Features/Admin-Panel/Attachments/README.md); this is not a Nextcloud file picker. |
| **Calendar** | A board admin can configure [CalDAV due-date sync](../../../../../Features/Board-Sidebar/Board-Settings/Date.md): WeKan writes events and reads moved dates back every 15 minutes. |
| **Email** | WeKan sends its own SMTP mail; Nextcloud Mail is a separate mail client. |

The ExApp creates WeKan accounts on first sign-in and does not implement
general Nextcloud user/group provisioning. Dashboard, unified search,
notifications, Talk and Flow integration are not provided by this package.

---

## Local and deployment validation

The native acceptance runner uses real Nextcloud, its matching bundled AppAPI,
HaRP (HAProxy and the Python agent), Chromium, WeKan and FerretDB SQLite. Runtime
files, databases, browser downloads and test credentials stay in `.tools/`; each
run writes logs and failure traces under `.tools/log/nextcloud-tests/<datetime>/`.
The sandbox setup follows [the Linux toolchain instructions](../../../../../Security/Sandboxes/Linux/README.md).

On Linux x86_64 with Python 3.12+, a C compiler, make, curl, git and OpenSSL,
install the Dockerfile-selected Node.js under `.tools` first,
then prepare a published **ExApp-capable** baseline and run the matrix:

```sh
mkdir -p .tools/tmp
export TMPDIR="$PWD/.tools/tmp"
# Replace VERSION with a published ExApp-capable baseline, without v.
python3 tests/nextcloud/bootstrap.py --version VERSION
bash build.sh nextcloud-tests              # Nextcloud 32, 33, 34 and 35
bash build.sh nextcloud-tests 32           # one major while debugging
```

The command runs the focused Node/Python and companion suites, builds current
WeKan source into `.tools/nextcloud-runtime/source`, installs its server
dependencies and tests an upgrade from the published bundle to that fresh build.
An incremented patch number is used **only in the isolated AppAPI fixture** to
exercise its update command; this does not change repository versions or publish
a release. The runner preloads the current `nextcloudTransport` source in the
baseline bundle; the freshly built candidate runs its own compiled transport
without that preload. This distinction matters when interpreting baseline
results. Older pre-ExApp bundles are not valid baselines.

`runtime.json` records versions, the checkout commit at test startup, bundle
hashes and whether each bundle used the source preload. The bundle hashes
identify the tested build even if other work advances the checkout during a run. `browser.log`, `browser-restart.log`, `browser-upgrade.log` and
`browser-backup-restore.log` keep each stage's result. A nonzero result fails the
command; missing fixtures are not silently skipped. Services are stopped on exit.
A stopped volume backup, restored volume and test logs are retained for inspection.
The runner uses loopback ports and HaRP's manual registration. The default matrix
finishes with a `/cloud` run through real FRP using mutual TLS and the production
Unix-socket configuration. Incorrect tunnel secrets and TLS server names must fail
before the authenticated tunnel is started.

The optional Assistant browser test in `tests/nextcloud/live.spec.cjs` requires
an already configured local provider and worker. Point `WEKAN_NEXTCLOUD_FIXTURE`
at a private JSON fixture containing `nextcloud`, `url`, `navigationUser`,
`password` and `localAssistant: true`, then run that test with the existing
Playwright configuration. The regular native matrix skips it because its fixture
does not install an AI provider. Never commit the fixture or its credentials.
For the board-creation test, install the bridge and customized Context Agent,
configure a local tool-calling provider, and set `localAgent: true` in the
fixture. The test confirms the action, checks board ownership and removes its
uniquely named board and chat session.

| Requirement | Automated coverage |
|---|---|
| Nextcloud version range, app ID and USER routes | Companion `metadata.test.mjs`; live matrix uses the real metadata's routes |
| Shared-secret auth, injected headers, separate internal/public URLs | Companion `gateway.test.mjs` and `lifecycle.test.mjs`; anonymous browser requests through real HaRP |
| Identity survives SockJS filtering | `nextcloudTransport.test.cjs`; real browser sign-in and WebSocket reconnect |
| JIT identities, exact admin IDs, first-user policy, concurrent tabs, issuer isolation | `nextcloudIdentity.test.cjs`, `nextcloudLogin.test.cjs`; three real Nextcloud accounts |
| Cross-account resume, forged login arguments, disabled accounts | Unit tests plus live DDP calls against the real database |
| Private boards, membership, real-time changes | Two browser sessions; denied nonmember reads followed by a shared card edit |
| Attachments and avatars | Real UI uploads, downloaded byte equality, nonmember attachment denial |
| Heartbeat/init readiness, menu registration, disable/re-enable | Companion lifecycle suite and real AppAPI registration/disable/enable; active DDP connection is closed |
| Restart, upgrade, backup and restore | Stop all WeKan/database/gateway processes; replace bundle or restore full volume; verify identity, board and file bytes in a new browser |
| Child failure, failed spawn, SIGTERM, forced shutdown deadline | Companion `runtime.test.mjs`, using real child processes |
| Loopback backend configuration and secret removal | Companion runtime tests |
| FRP TLS paths, quoted secrets, Unix socket configuration | Independent TOML parser; real mutual-TLS FRP browser run, wrong-secret and wrong-server-name rejection |
| Safe release archives, metadata, existing-version skip, catalog failure | `nextcloudRelease.test.py`, including the actual `tar` layout |
| Signature verification and tampering | Real OpenSSL signing with temporary test-only keys |
| Manual-only workflow, both image architectures, immutable retry assets, cleanup and failed store request | `ucsNextcloudWorkflows.test.cjs` workflow guards |

Validation completed on **2026-10-11**, Linux x86_64: **40 browser checks passed**
using the published v12.32 baseline and the freshly built source candidate.
Each row includes five browser scenarios plus restart, upgrade and restore.

| Nextcloud | Transport | Passed | Log directory under `.tools/log/nextcloud-tests/` |
|---|---|---|---|
| 32.0.15 | direct | 8/8 | `2026-10-11_22-32-52` |
| 33.0.9 | direct | 8/8 | `2026-10-11_22-36-42` |
| 34.0.4 | direct | 8/8 | `2026-10-11_22-40-39` |
| 35.0.1 | direct | 8/8 | `2026-10-11_22-44-25` |
| 35.0.1 | FRP mutual TLS, /cloud | 8/8 | `2026-10-11_22-41-44` |

All eight focused Node suites, including the nine Python release tests, and all
18 companion tests passed. `results.json` in the same log root summarizes these
runs. Docker was unavailable for that historical run, so its container runner
reported not-run. The later ARM64 direct-connect check described above is
separate.

Docker image execution remains a separate check. After building a local ExApp
image containing the tested source, run:

```sh
python3 tests/nextcloud/container.py --image wekan-nextcloud:test
```

It checks privilege drop, persistent directory creation, heartbeat, absence of a
Docker socket/privileged mode, bounded shutdown and restart. It fails explicitly
when Docker is unavailable. The native matrix does **not** validate Docker image
builds, ARM64 execution or Docker-managed upgrades; those still require deployment
testing on the corresponding hosts. Certificate
issuance, App Store registration/secrets and publication are maintainer steps,
not actions performed by these tests.

The existing `tests/playwright/specs/nextcloud.e2e.js` also supports a separately
deployed stack via `WEKAN_NEXTCLOUD_URL` and `WEKAN_NEXTCLOUD_STORAGE_STATE`.
Keep storage-state files private.
