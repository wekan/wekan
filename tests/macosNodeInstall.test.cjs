'use strict';

// "Install WeKan dependencies" on macOS installs Node with nvm, and installs
// the exact release version selected in the Dockerfile.
//
// It used to be `brew install node@24`, which has two problems: Homebrew's
// bottle trails nodejs.org, so "24" meant whatever Homebrew had built, and the
// formula is keg-only, so PATH, LDFLAGS and CPPFLAGS had to be exported into
// ~/.zshrc by hand. It also ran `npm config set prefix '~/.npm'` - which is
// exactly what nvm cannot live with - and created the prefix directory with an
// UNEXPANDED tilde, so `mkdir "~/.npm"` made a directory literally named `~`
// in whatever directory build.sh was run from.
//
// Run: node tests/macosNodeInstall.test.cjs

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const sh = fs.readFileSync(path.join(__dirname, '..', 'build.sh'), 'utf8');

// The INSTALL branch specifically: `darwin` also appears in the branches that
// work out the machine's IP address, which have nothing to do with this.
const start = sh.indexOf('elif [[ "$OSTYPE" == "darwin"* ]]; then\n\t\t\techo "macOS"');
assert.ok(start !== -1, 'the macOS install branch must be findable');
const macos = sh.slice(start, sh.indexOf('elif [[ "$OSTYPE" == "cygwin" ]]', start));

// The CODE of that branch. The comments in it explain the change by naming what
// it replaced - "brew install node@24 gives whatever Homebrew has bottled" - so
// a guard that greps the whole branch for `brew install node@24` reads its own
// explanation and fails on a correct script.
const code = macos.replace(/^[ \t]*#.*$/gm, '');

let passed = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }

console.log('macosNodeInstall:');

test('nvm installs and selects the Node.js version from the Dockerfile', () => {
  assert.match(sh, /_wekan_node_version=.*NODE_VERSION=.*Dockerfile/);
  assert.match(code, /nvm install "\$_wekan_node_version"/);
  assert.match(code, /nvm alias default "\$_wekan_node_version"/);
  assert.match(code, /nvm use "\$_wekan_node_version"/);
  assert.doesNotMatch(code, /nvm install 26\b/, 'a major-only install can drift from release builds');
});

test('the nvm installer is pinned to a tag, not to master', () => {
  // This pipes a downloaded script straight into a shell.
  const url = code.match(/https:\/\/raw\.githubusercontent\.com\/nvm-sh\/nvm\/([^/]+)\/install\.sh/);
  assert.ok(url, 'the nvm install script must be fetched from its repo');
  assert.match(url[1], /^v\d+\.\d+\.\d+$/, `a release tag, not "${url[1]}"`);
  assert.ok(/curl -fsSL /.test(code), 'and fail on an HTTP error rather than piping the error page');
});

test('nvm is sourced before it is used', () => {
  // nvm is a shell FUNCTION. Without this line `command -v nvm` finds nothing
  // and every nvm call below is "command not found", even right after a
  // successful install.
  const sourced = code.indexOf('. "$NVM_DIR/nvm.sh"');
  assert.ok(sourced !== -1, 'nvm.sh must be sourced');
  assert.ok(sourced < code.indexOf('nvm install "$_wekan_node_version"'), 'before the first nvm call');
  // NVM_DIR is .tools/nvm (releases/tools-env.sh, sourced at the top of
  // build.sh): every file WeKan's scripts write stays in .tools/ (2026-10-27).
  assert.ok(/NVM_DIR="\$WEKAN_TOOLS_DIR\/nvm"/.test(read('releases/tools-env.sh')),
    'nvm and its Node.js live in .tools/nvm');
  assert.ok(/mkdir -p "\$NVM_DIR"/.test(code));
  assert.ok(/if ! command -v nvm/.test(code), 'a failed install is reported, not run into');
});

test('npm prefix is cleared, never set', () => {
  // `npm config set prefix` overrides the per-version prefix nvm points at:
  // global installs land outside the Node version they were installed for, and
  // nvm refuses to switch versions while it is set. A machine that ran the old
  // Homebrew branch has it set, so clearing it is not optional.
  assert.ok(!/npm config set prefix/.test(code), 'the prefix must not be set');
  assert.ok(/npm config delete prefix/.test(code), 'and any existing one is cleared');
  // The tilde bug: `directory_name="~/.npm"` then `mkdir "$directory_name"`.
  assert.ok(!/mkdir "\$directory_name"/.test(code), 'no mkdir of an unexpanded tilde');
  assert.ok(!/'~\/\.npm'/.test(code) && !/"~\/\.npm"/.test(code),
    'a quoted ~ is a literal ~, not the home directory');
});

test('the Homebrew node@24 keg and its hand-exported flags are gone', () => {
  for (const gone of ['brew install node@24', 'brew install npm',
    '/opt/homebrew/opt/node@24', 'LDFLAGS', 'CPPFLAGS']) {
    assert.ok(!code.includes(gone), `${gone} belongs to the Homebrew keg that was replaced`);
  }
});

test('only macOS dependency setup configures zsh, after switching Node', () => {
  assert.match(code, /install\.sh \| PROFILE=\/dev\/null bash/);
  assert.match(code, /NVM_SYMLINK_CURRENT=true nvm use "\$_wekan_node_version" \|\| exit 1/);
  assert.ok(code.indexOf('configure-node-zsh.sh') > code.indexOf('nvm use'));
  assert.equal(sh.split('configure-node-zsh.sh').length, 2);
  assert.doesNotMatch(read('releases/configure-node-zsh.sh'), /\.bashrc/);
});

if (require('child_process').spawnSync('zsh', ['--version']).status === 0) {
  test('sourced setup, fresh zsh and later upgrades use the selected Node', () => {
    const { execFileSync, spawnSync } = require('child_process');
    const tmp = path.join(__dirname, '../.tools/tmp');
    fs.mkdirSync(tmp, { recursive: true });
    const dir = fs.mkdtempSync(path.join(tmp, "Node $test 'space' "));
    try {
      const nvm = path.join(dir, '.tools/nvm');
      const profile = path.join(dir, 'profile');
      const rc = path.join(profile, '.zshrc');
      fs.mkdirSync(profile);
      fs.writeFileSync(rc, 'export KEEP_ME=yes');
      for (const version of ['old', 'selected', 'next']) {
        const bin = path.join(nvm, version, 'bin');
        fs.mkdirSync(bin, { recursive: true });
        fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\necho ' + version + '\n', { mode: 0o755 });
      }
      fs.mkdirSync(path.join(dir, 'releases'));
      const helper = 'releases/configure-node-zsh.sh';
      fs.writeFileSync(path.join(dir, helper), read(helper));
      // Run the real zsh handoff with the network and menu replaced by
      // nvm's current-link switch and the actual profile writer.
      const header = sh.slice(0, sh.indexOf('echo "Recommended'));
      fs.writeFileSync(path.join(dir, 'build.sh'), header + [
        'set -e',
        'cd "$(dirname "$0")"',
        'ln -s "$PWD/.tools/nvm/selected" .tools/nvm/current',
        'PATH="$PWD/.tools/nvm/selected/bin:$PATH" /bin/bash ' + helper,
      ].join('\n'));
      const env = { ...process.env, HOME: dir, ZDOTDIR: profile, TMPDIR: dir,
        PATH: path.join(nvm, 'old/bin') + ':/usr/bin:/bin' };
      const run = script => execFileSync('zsh', ['-fc', script], { cwd: dir, env, encoding: 'utf8' }).trim();
      assert.equal(run('node -v; source ./build.sh >/dev/null; node -v'), 'old\nselected');
      assert.ok(fs.readFileSync(rc, 'utf8').startsWith('export KEEP_ME=yes\n'));
      const once = fs.readFileSync(rc, 'utf8');
      assert.equal(run('source "$ZDOTDIR/.zshrc"; echo "$KEEP_ME"; node -v'), 'yes\nselected');
      assert.equal(run('source "$ZDOTDIR/.zshrc"; /bin/bash ' + helper + ' >/dev/null; node -v'), 'selected');
      assert.equal(fs.readFileSync(rc, 'utf8'), once);
      assert.equal(run('source "$ZDOTDIR/.zshrc"; node -v; unlink .tools/nvm/current; ln -s next .tools/nvm/current; node -v'), 'selected\nnext');
      assert.notEqual(spawnSync('/bin/bash', [helper], { cwd: dir, env }).status, 0);
      assert.equal(fs.readFileSync(rc, 'utf8'), once, 'wrong Node must leave the profile alone');
      assert.ok(!fs.existsSync(path.join(dir, '.zshrc')), 'respect ZDOTDIR');

      if (process.platform === 'darwin') {
        // Exercise the executed (not sourced) launcher with a real terminal.
        // The profile records the first prompt and exits without user input.
        const finish = code.slice(code.indexOf('/bin/bash "$WEKAN_DIR/releases/configure-node-zsh.sh"'));
        assert.ok(finish.includes('exit 0'));
        fs.writeFileSync(path.join(dir, 'build.sh'), header + [
          'WEKAN_DIR="$PWD"',
          'NVM_DIR="$PWD/.tools/nvm"',
          '_wekan_initial_node="$(command -v node || true)"',
          'export PATH="$NVM_DIR/next/bin:$PATH" NODE_OPTIONS=build-only',
          finish,
        ].join('\n'));
        fs.appendFileSync(rc, '\nprecmd() { echo "$(node -v) ${NODE_OPTIONS-unset}" > "$HOME/prompt"; exit 0; }\n');
        const shellEnv = { ...env, SHELL: '/bin/zsh', TERM: 'dumb' };
        delete shellEnv.NODE_OPTIONS;
        const prompt = path.join(dir, 'prompt');
        const execute = environment => execFileSync('python3', ['-c', `
import os, pty, sys
pid, terminal = pty.fork()
if pid == 0:
    os.execv('/bin/bash', ['/bin/bash', './build.sh'])
while True:
    data = os.read(terminal, 4096)
    if not data:
        break
    sys.stdout.buffer.write(data)
sys.exit(os.waitpid(pid, 0)[1] != 0)
`], { cwd: dir, env: environment, encoding: 'utf8', timeout: 10000 });
        assert.match(execute(shellEnv), /Opening zsh/);
        assert.equal(fs.readFileSync(prompt, 'utf8').trim(), 'next unset');
        fs.unlinkSync(prompt);
        const active = { ...shellEnv, PATH: path.join(nvm, 'current/bin') + ':' + env.PATH };
        assert.doesNotMatch(execute(active), /Opening zsh/);
        assert.ok(!fs.existsSync(prompt), 'repeated setup must not nest another shell');
        assert.match(execFileSync('/bin/bash', ['./build.sh'], { cwd: dir, env: shellEnv, encoding: 'utf8' }),
          /Activate Node.js in an existing zsh/, 'redirected setup must return');
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('Meteor is still installed with npx, into .tools/.meteor', () => {
  // `npx meteor` installs into $HOME/.meteor, so HOME is .tools for the
  // installer only, the same line as the Linux branch; tools-env.sh then puts
  // .tools/.meteor on PATH and points METEOR_WAREHOUSE_DIR at it.
  assert.ok(/HOME="\$WEKAN_TOOLS_DIR" npx -y meteor/.test(code));
  assert.ok(/\. "\$WEKAN_DIR\/releases\/tools-env\.sh"/.test(code));
});

test('and Linux is untouched - it installs Node its own way', () => {
  // Only macOS was asked to move to nvm. Linux uses `n`, now into .tools/n with
  // N_PREFIX and without sudo, as everything WeKan writes stays in .tools/.
  const linux = sh.slice(sh.indexOf('if [[ "$OSTYPE" == "linux-gnu" ]]; then'), start);
  assert.ok(/N_PREFIX="\$WEKAN_TOOLS_DIR\/n" npx -y n "\$_wekan_node_version"/.test(linux), 'Linux still uses n');
  assert.ok(!/sudo n /.test(linux), 'not into /usr/local with sudo');
  assert.ok(!/nvm/.test(linux), 'and not nvm');
});

for (const [name, fn] of tests) {
  try { fn(); passed++; console.log('  ok -', name); }
  catch (err) { console.error(`  FAIL - ${name}\n    ${err.message}`); process.exitCode = 1; }
}
console.log(`\nmacosNodeInstall: ${passed} tests passed`);
