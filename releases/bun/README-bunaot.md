# WeKan Bun AOT experiment

This bundle contains WeKan compiled with Bun's experimental ahead-of-time
compiler for the listed operating system and CPU. Keep the whole `bundle`
directory together: the executable still reads Meteor's manifest and static
runtime assets from beside it.

Set `MONGO_URL` to a supported MongoDB-compatible database and `ROOT_URL` to
the public WeKan URL, then run `start-wekan-bunaot.sh` or
`start-wekan-bunaot.cmd`. `PORT` defaults to 3000. The regular `start-wekan.sh`
and `start-wekan.cmd` launchers remain available to compare against Bun's JIT
runtime.

These are optional experimental release assets, separate from WeKan's regular
Bun bundles. The build compiles an entrypoint that passes the bundle's on-disk
server directory to Meteor's ESM loader, with `--aot-allow-code-from-disk` for
Meteor's dynamic module imports, and packages the complete matching Bun bundle
alongside the executable. Each target is attached to a GitHub Release only
after the executable starts WeKan far enough to reach the expected database
connection. This startup check does not replace database, browser, or
production-load testing, and does not guarantee every dynamically loaded
Meteor module is AOT-compiled.
