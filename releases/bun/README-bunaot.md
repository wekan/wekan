# WeKan Bun AOT experiment

This bundle contains WeKan compiled with Bun's experimental ahead-of-time
compiler for the listed operating system and CPU. Keep the whole `bundle`
directory together: the executable still reads Meteor's manifest and static
runtime assets from beside it.

FerretDB with SQLite starts automatically unless you set `MONGO_URL`.
Set `ROOT_URL` for a public installation. Open WeKanDesktop or run `scripts/start-wekan-bunaot.sh` or
`scripts/start-wekan-bunaot.cmd`. `PORT` defaults to 3000. The regular `start-wekan.sh`
and `start-wekan.cmd` launchers remain available to compare against Bun's JIT
runtime.

The shared ESM build records npm requests and Meteor globals in
`programs/server/aot-inputs.json`. On each AOT target, Bun compiles every
`program.json` load entry together with the loader and the resolved npm
entry points, including MongoDB. The loader imports the compiled files in
Meteor order using paths relative to its location inside the executable.
Older JIT archives without the input manifest are scanned locally.

This follows the [Meteor forum recommendation](https://forums.meteor.com/t/64775/20).
We keep `--aot-allow-code-from-disk` for dependencies such as the native
bcrypt and Argon2 loaders and for unrecognized dynamic requests. Keep the
npm directories with the executable for package resolution and native code.
The compiled build can be relocated with the rest of the bundle.

During startup tests the build hides the Meteor package and application
directories and the MongoDB driver's entry file. It restores them for the
JIT launcher before packaging. Linux CI checks HTTP and a DDP subscription
to `accountSettings` against an isolated MongoDB. Other targets check startup
up to database selection. These checks do not measure throughput or cover
authenticated sessions.
