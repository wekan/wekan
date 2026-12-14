'use strict';
// build.sh and build.bat: Tests -> "Playwright single spec", and
// ./build.sh --playwright-spec <spec> [browser] [title filter]. One spec, on the
// browsers chosen, against a server that already runs or one built and started
// for it - the same server the whole-suite runs start, so a single spec does not
// pass on a stale bundle.
// Run: node --test tests/playwrightSingleSpec.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const sh = fs.readFileSync(path.join(root, 'build.sh'), 'utf8');
const bat = fs.readFileSync(path.join(root, 'build.bat'), 'utf8');
const fn = name => {
  const start = sh.indexOf(`function ${name}(){`);
  assert.ok(start >= 0, name);
  return sh.slice(start, sh.indexOf('\n}\n', start) + 3);
};

// The matcher, run as bash runs it.
function match(want) {
  // The name goes in through the environment, not into the script text.
  const r = spawnSync('bash', ['-c', `${fn('playwright_specs_matching')}\nplaywright_specs_matching "$WANT"`],
    { encoding: 'utf8', env: { ...process.env, WEKAN_DIR: root, WANT: want } });
  return r.stdout.trim().split('\n').filter(Boolean);
}

test('a spec is found by its file, its path, or a part of its name', () => {
  for (const want of ['rest-card-list-fields.e2e.js', 'specs/rest-card-list-fields.e2e.js',
    'tests/playwright/specs/rest-card-list-fields.e2e.js', 'rest-card-list-fields']) {
    assert.deepStrictEqual(match(want), ['specs/rest-card-list-fields.e2e.js'], want);
  }
  assert.ok(match('card').length > 1, 'a part of several names lists them all');
  // Negative: no match is nothing, not every spec.
  assert.deepStrictEqual(match('no-such-spec-xyz'), []);
});

test('negative: the command line refuses before building anything', () => {
  const run = (...args) => spawnSync('bash', [path.join(root, 'build.sh'), '--playwright-spec', ...args],
    { cwd: root, encoding: 'utf8', input: '', timeout: 60000 });
  const cases = [
    [[], /Usage: \.\/build\.sh --playwright-spec/],
    [['no-such-spec-xyz'], /no spec under tests\/playwright\/specs matches/],
    [['card', 'chromium'], /matches several specs - name one/],
    [['rest-card-list-fields', 'opera'], /browser must be chromium, firefox, webkit or all/],
  ];
  for (const [args, message] of cases) {
    const r = run(...args);
    assert.notStrictEqual(r.status, 0, args.join(' '));
    assert.match(r.stdout + r.stderr, message, args.join(' '));
    assert.doesNotMatch(r.stdout + r.stderr, /Building WeKan/, `${args.join(' ')} must not build`);
  }
});

test('build.sh: the menu entry, its case arm and the server it starts', () => {
  const desc = 'Test one Playwright spec on the browsers you choose; builds and starts the test server when none is running on :3000';
  assert.ok(sh.includes(`"Playwright single spec|${desc}"`), 'menu entry');
  assert.ok(sh.includes(`    "${desc}")\n\t\t\trun_playwright_spec\n`), 'case arm with the same description');
  const server = fn('start_spec_test_server');
  // A server that answers is reused; otherwise the current source is built first.
  assert.ok(server.indexOf('curl -fsS') < server.indexOf('build_wekan'));
  for (const needle of ['MONGO_URL="$WEKAN_MONGO_URL"', 'ROOT_URL="http://localhost:3000"', 'WITH_API=true',
    'WRITABLE_PATH="$writable"', 'mongo_answers "$port"', '/meteor"']) {
    assert.ok(server.includes(needle), needle);
  }
  assert.ok(server.indexOf('export WEKAN_TEST_SMTP_PORT=') > server.indexOf('build_wekan'));
  assert.ok(server.includes('MAIL_URL="smtp://127.0.0.1:$WEKAN_TEST_SMTP_PORT"'));
  assert.match(fn('run_playwright_spec'), /with_wekan_build_lock run_playwright_spec_locked/);
  const runner = fn('run_playwright_spec_locked');
  assert.match(runner, /start_spec_test_server[\s\S]*stop_spec_test_server/, 'what it starts, it stops');
  assert.match(runner, /run_playwright_docker "\$b"[\s\S]*"\$\{args\[@\]\}"/, 'the spec reaches the container too');
  assert.match(runner, /--project="\$b"[\s\S]*"\$\{args\[@\]\}"/);
  // Only what this run started is stopped.
  assert.match(fn('stop_spec_test_server'), /SPEC_SERVER_PID[\s\S]*SPEC_MONGOD_PID/);
});

test('build.sh probes the configured spec server and only builds for the default URL', () => {
  const script = `
    ${fn('start_spec_test_server')}
    curl() { printf 'probe %s\\n' "\${@: -1}"; return "$PROBE_STATUS"; }
    build_wekan() { echo 'build invoked'; return 1; }
    start_spec_test_server . auto
  `;
  const run = (baseUrl, probeStatus) => spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, WEKAN_BASE_URL: baseUrl, PROBE_STATUS: String(probeStatus) },
  });
  const customUrl = 'http://127.0.0.1:39597/path';
  const live = run(`${customUrl}/`, 0);
  assert.strictEqual(live.status, 0);
  assert.ok(live.stdout.includes(`probe ${customUrl}/sign-in\n`));
  assert.doesNotMatch(live.stdout, /build invoked/);
  const unavailable = run(customUrl, 1);
  assert.strictEqual(unavailable.status, 1);
  assert.ok(unavailable.stdout.includes(`Nothing answers at ${customUrl}/sign-in`));
  assert.doesNotMatch(unavailable.stdout, /build invoked/);
  const fallback = run('', 1);
  assert.strictEqual(fallback.status, 1);
  assert.match(fallback.stdout, /^probe http:\/\/localhost:3000\/sign-in\n[\s\S]*build invoked/);
});

test('build.bat: the same option, with the same server steps', () => {
  assert.match(bat, /echo  19\^\) Playwright single spec/);
  assert.match(bat, /if "%choice%"=="19" goto test_pw_spec/);
  const body = bat.slice(bat.indexOf(':test_pw_spec\n'), bat.indexOf('\n:test_pw_parallel'));
  assert.ok(body.length > 100);
  for (const step of ['call :rebuild_for_tests', 'call :start_bundle_server', 'call :stop_test_databases',
    'curl -fsS http://127.0.0.1:3000/sign-in', 'call :logdir test-playwright-spec', '"specs/%PW_MATCH%"']) {
    assert.ok(body.includes(step), step);
  }
  // Stops the server only when this option started it.
  assert.match(body, /if "%PW_STARTED%"=="1" call :stop_test_databases/);
  assert.ok(body.indexOf('if defined WEKAN_PLAYWRIGHT_CHROMIUM_EXECUTABLE') < body.indexOf('call :rebuild_for_tests'));
  assert.ok(body.includes('if not exist "!WEKAN_PLAYWRIGHT_CHROMIUM_EXECUTABLE!"'));
});

test('Playwright honors explicit runtime choices and checks daemon readiness in auto mode', () => {
  const script = `
    ${['playwright_docker_preference', 'browser_needs_docker', 'playwright_test_runtime'].map(fn).join('\n')}
    docker_available() { return 0; }
    docker_exec() { echo 'daemon checked' >&2; return "$DAEMON_STATUS"; }
    ensure_native_playwright_browser() { echo 'browser installed'; }
    native_browser_can_launch() { echo 'native launch diagnostic'; return "$NATIVE_STATUS"; }
    playwright_test_runtime chromium
  `;
  function run({ global = '', browser = '', executable = '', platform = 'osx', native = 1, daemon = 0 }) {
    return spawnSync('bash', ['-c', script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        WEKAN_PLAYWRIGHT_DOCKER: global,
        WEKAN_CHROMIUM_DOCKER: browser,
        WEKAN_PLAYWRIGHT_CHROMIUM_EXECUTABLE: executable,
        PLATFORM_OS: platform,
        PLATFORM_ARCH: 'arm64',
        NATIVE_STATUS: String(native),
        DAEMON_STATUS: String(daemon),
      },
    });
  }
  for (const options of [{ global: '0', browser: '1' }, { browser: '0', platform: 'linux' }]) {
    const result = run(options);
    assert.strictEqual(result.status, 1);
    assert.strictEqual(result.stdout, '');
    assert.match(result.stderr, /native launch diagnostic/);
  }
  const dockerOnly = run({ global: '1', browser: '0', daemon: 1 });
  assert.strictEqual(dockerOnly.status, 0);
  assert.strictEqual(dockerOnly.stdout, 'docker\n');
  const selected = run({ global: '1', executable: '/opt/Google Chrome', native: 0 });
  assert.strictEqual(selected.status, 0);
  assert.strictEqual(selected.stdout, 'native\n');
  const selectedFails = run({ executable: '/opt/Google Chrome' });
  assert.strictEqual(selectedFails.status, 1);
  assert.match(selectedFails.stderr, /native launch diagnostic/);
  assert.doesNotMatch(selectedFails.stderr, /daemon checked/);
  const fallback = run({});
  assert.strictEqual(fallback.status, 0);
  assert.strictEqual(fallback.stdout, 'docker\n');
  assert.match(fallback.stderr, /trying the official container/);
  const offline = run({ daemon: 1 });
  assert.strictEqual(offline.status, 1);
  assert.match(offline.stderr, /native launch diagnostic/);
  const linuxWithoutDocker = run({ platform: 'linux', daemon: 1, native: 0 });
  assert.strictEqual(linuxWithoutDocker.status, 0);
  assert.strictEqual(linuxWithoutDocker.stdout, 'native\n');
});

test('single-spec runner skips the server when every browser launch fails', () => {
  const script = [
    fn('run_playwright_spec'),
    fn('run_playwright_spec_locked'),
    'with_wekan_build_lock() { "$@"; }',
    'playwright_specs_matching() { echo specs/rest-card-list-fields.e2e.js; }',
    'log_directory() { echo "$TMPDIR"; }',
    'ensure_playwright_test_dependencies() { return 0; }',
    'playwright_test_runtime() { echo "browser failed: $1" >&2; return 1; }',
    'start_spec_test_server() { echo "unexpected server startup"; return 1; }',
    'run_playwright_spec rest-card-list-fields all "" auto',
  ].join('\n');
  const temp = fs.mkdtempSync(path.join(process.env.TMPDIR || path.join(root, '.tools/tmp'), 'spec-runner-'));
  try {
    const result = spawnSync('bash', ['-c', script], {
      encoding: 'utf8', env: { ...process.env, TMPDIR: temp },
    });
    assert.strictEqual(result.status, 1);
    for (const browser of ['chromium', 'firefox', 'webkit']) {
      assert.ok(result.stdout.includes('browser failed: ' + browser));
    }
    assert.doesNotMatch(result.stdout, /unexpected server startup/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('checkout lock keeps another build out until the browser run finishes', { skip: process.platform === 'win32' }, () => {
  const tempRoot = process.env.TMPDIR || path.join(root, '.tools/tmp');
  fs.mkdirSync(tempRoot, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(tempRoot, 'wekan-build-lock.'));
  const helpers = ['lock_wekan_build_descriptor', 'run_with_wekan_build_descriptor', 'with_wekan_build_lock']
    .map(fn).join('\n');
  try {
    const run = spawnSync('bash', ['-c', `
      set -e
      ${helpers}
      _wekan_build_lock_held=0
      record() { printf '%s\n' "$1" >> "$WEKAN_TOOLS_DIR/events"; }
      browser() {
        with_wekan_build_lock record built
        touch "$WEKAN_TOOLS_DIR/ready"
        for attempt in {1..100}; do
          [ ! -f "$WEKAN_TOOLS_DIR/release" ] || break
          sleep .02
        done
        test -f "$WEKAN_TOOLS_DIR/release"
        record browser-finished
      }
      with_wekan_build_lock browser &
      owner=$!
      for attempt in {1..100}; do
        [ ! -f "$WEKAN_TOOLS_DIR/ready" ] || break
        sleep .02
      done
      test -f "$WEKAN_TOOLS_DIR/ready"
      if lock_wekan_build_descriptor -n 9>>"$WEKAN_TOOLS_DIR/build.lock"; then exit 90; fi
      with_wekan_build_lock record next-build > "$WEKAN_TOOLS_DIR/waiter.log" &
      waiter=$!
      for attempt in {1..100}; do
        grep -q 'Waiting for the other WeKan' "$WEKAN_TOOLS_DIR/waiter.log" && break
        sleep .02
      done
      grep -q 'Waiting for the other WeKan' "$WEKAN_TOOLS_DIR/waiter.log"
      touch "$WEKAN_TOOLS_DIR/release"
      wait "$owner"
      wait "$waiter"
      with_wekan_build_lock false && exit 91
      with_wekan_build_lock record after-failure
    `], { env: { ...process.env, WEKAN_TOOLS_DIR: scratch }, encoding: 'utf8', timeout: 10000 });
    assert.strictEqual(run.status, 0, run.stderr || run.stdout);
    assert.deepStrictEqual(fs.readFileSync(path.join(scratch, 'events'), 'utf8').trim().split('\n'),
      ['built', 'browser-finished', 'next-build', 'after-failure']);
    assert.match(fn('build_wekan'), /with_wekan_build_lock build_wekan_locked/);
    assert.match(fn('run_all_tests'), /with_wekan_build_lock run_all_tests_locked/);
    assert.match(fn('run_everything'), /acquire_everything_lock[\s\S]*with_wekan_build_lock run_everything_locked/);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
