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

The AOT build compiles Meteor's npm-mongo driver and its static dependencies
into the executable. It keeps `--aot-allow-code-from-disk` for Meteor's dynamic
imports. The [Meteor forum experiment](https://forums.meteor.com/t/64775/19)
uses `--compile-in-place`, which ties the executable to its build machine.
WeKan release archives must also run after extraction on another machine.

The build temporarily hides the MongoDB driver's entry file during testing
and restores it for the JIT launcher before packaging. Linux CI checks HTTP
and a DDP subscription to `accountSettings` against an isolated MongoDB.
Other targets check startup up to database selection. These checks do not
measure throughput or cover authenticated sessions.
