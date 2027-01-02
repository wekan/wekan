// With an explicit ELF interpreter /proc/self/exe names ld-musl. Node
// subprocesses and service registrations must go through the launcher too.
const path = require('node:path');
process.execPath = path.join(__dirname, 'run-node');
process.argv[0] = process.execPath;
