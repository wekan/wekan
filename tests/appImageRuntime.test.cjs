'use strict';

// Regression coverage for the two 32-bit failures seen in AppImage run
// 89470778656: i686 exhausted its address space during V8 snapshot startup,
// while armhf's outer runtime ran but its inner Node lacked a host loader.
// Run: node tests/appImageRuntime.test.cjs

const assert = require('assert');
const fs = require('fs');

const launcher = fs.readFileSync('releases/ferretdb/start-wekan.sh', 'utf8');
const workflow = fs.readFileSync('.github/workflows/AppImage.yml', 'utf8');
const releaseAll = fs.readFileSync('.github/workflows/release-all.yml', 'utf8');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log('  ok -', name); }

console.log('appImageRuntime:');

test('32-bit bundled Node gets a safe automatic V8 heap ceiling', () => {
  assert.match(launcher, /file "\$NODE" \| grep -q 'ELF 32-bit'/);
  assert.match(launcher, /\[ "\$_heap_mb" -gt 1024 \] && _heap_mb=1024/);
  assert.ok(launcher.indexOf("grep -q 'ELF 32-bit'") < launcher.indexOf('export NODE_OPTIONS='));
});

test('explicit NODE_OPTIONS still overrides every automatic ceiling', () => {
  assert.match(launcher, /export NODE_OPTIONS="\$\{NODE_OPTIONS:---max-old-space-size=\$_heap_mb\}"/);
  assert.match(workflow, /\$\{NODE_OPTIONS:=--max-old-space-size=1024\}/,
    'AppRun must use assignment only when NODE_OPTIONS is unset or empty');
});

test('AppRun protects 32-bit images even when their published bundle predates the launcher fix', () => {
  assert.match(workflow, /case "@APPIMAGE_ARCH@" in\s*\n\s*i686\|armhf\)/);
  assert.match(workflow, /sed -i "s\/@APPIMAGE_ARCH@\/\$arch\/" AppDir\/AppRun/);
  assert.ok(workflow.indexOf('${NODE_OPTIONS:=--max-old-space-size=1024}')
    < workflow.indexOf('exec "$BUNDLE/start-wekan.sh" "$@"'));
});

test('AppImage smoke test probes the bundled runtime, not only its wrapper', () => {
  assert.match(workflow, /AppDir\/usr\/lib\/wekan\/bundle\/node --version/);
  assert.doesNotMatch(workflow, /"\$app" --appimage-help/);
});

test('a runnable inner Node is still followed by the real HTTP smoke test', () => {
  const probe = workflow.indexOf('AppDir/usr/lib/wekan/bundle/node --version');
  const launch = workflow.indexOf('APPIMAGE_EXTRACT_AND_RUN=1 "$app" > smoke-logs/wekan.log');
  const curl = workflow.indexOf('http://127.0.0.1:8080/sign-in', launch);
  assert.ok(probe >= 0 && probe < launch && launch < curl);
});

// #6699-style report: checkmk warned "/tmp/.mount_wekan.OhaGOG ... 100%
// used" because the AppImage runtime's own squashfs mount landed on a small
// /tmp. AppRun now relocates it to WRITABLE_PATH/app and sweeps out orphaned
// leftovers - AppImage-only, since no other WeKan platform mounts itself
// this way.
test('AppRun relocates its own mount to WRITABLE_PATH/app instead of /tmp', () => {
  const at = workflow.indexOf("WRITABLE_PATH:=");
  const block = workflow.slice(at, workflow.indexOf('${PORT:=8080}', at));
  assert.match(block, /APPIMAGE_TMP="\$WRITABLE_PATH\/app"/,
    'the relocated mount directory is under WRITABLE_PATH, not /tmp');
  assert.match(block, /export TMPDIR="\$APPIMAGE_TMP"/,
    'TMPDIR is what the AppImage runtime itself reads for where to mount');
  assert.match(block, /exec "\$APPIMAGE" "\$@"/,
    'it re-execs the same AppImage so the NEXT mount honors the new TMPDIR');
});

test('the relocation only fires once per launch, and never overrides an explicit TMPDIR', () => {
  const at = workflow.indexOf("WRITABLE_PATH:=");
  const block = workflow.slice(at, workflow.indexOf('${PORT:=8080}', at));
  assert.match(block, /\[ -z "\$\{TMPDIR:-\}" \]/,
    'an administrator who already set TMPDIR (even to /tmp) is left alone');
  assert.match(block, /\[ -n "\$\{APPIMAGE:-\}" \]/,
    'only a real mounted AppImage re-execs - AppRun run directly is untouched');
  assert.match(block, /WEKAN_APPIMAGE_RELOCATED.{0,20}!= "1"/s,
    'a marker guards against re-execing forever');
  assert.match(block, /export WEKAN_APPIMAGE_RELOCATED=1/);
});

test('only orphaned mount directories are removed, never a live one (negative)', () => {
  const at = workflow.indexOf("WRITABLE_PATH:=");
  const block = workflow.slice(at, workflow.indexOf('${PORT:=8080}', at));
  assert.match(block, /for d in \/tmp\/\.mount_\*\[Ee\]kan\*/,
    'only WeKan\'s own leftover mount directories are considered');
  assert.match(block, /\/proc\/mounts/,
    'a directory still listed as mounted is checked for, not assumed stale');
  assert.match(block, /rm -rf "\$d"/);
  // The check must gate the removal - "awk ... ; rm -rf" unconditionally would
  // delete a live mount out from under the instance running from it.
  const loopAt = block.indexOf('for d in /tmp/.mount_*[Ee]kan*');
  const loopBody = block.slice(loopAt, block.indexOf('done', loopAt));
  assert.match(loopBody, /if ! awk[\s\S]*then\s*\n\s*rm -rf/,
    'rm -rf only runs inside the "not currently mounted" branch');
});

test('everything in the AppDir is readable by every user before it is packed (v12.69)', () => {
  // appimagetool refuses an AppDir with a 0711 file, and a user other than the
  // one who built it would get "Permission denied" from one.
  const build = workflow.slice(workflow.indexOf('- name: Build the AppDir'), workflow.indexOf('- name: Pack the AppImage'));
  assert.match(build, /chmod -R a\+rX AppDir/);
  assert.ok(workflow.indexOf('chmod -R a+rX AppDir') < workflow.indexOf('./appimagetool AppDir'));
  // ...and the downloads it is made of are not 0600 to begin with.
  assert.match(fs.readFileSync('releases/fetch.sh', 'utf8'), /chmod "\$\(printf '%o' \$\(\( 0666 & ~\$\(umask\) \)\)\)" "\$tmp"/);
});

test('the full release waits for every bundle that an AppImage wraps', () => {
  const job = releaseAll.match(/^  appimage:\n([\s\S]*?)(?=^  \S)/m);
  assert.ok(job, 'release-all.yml must contain an appimage job');
  assert.match(job[1], /if: \$\{\{ !cancelled\(\) && needs\.release\.result == 'success' \}\}/);
  assert.match(job[1], /needs: \[prepare, release, build-extra-arches\]/,
    'i686 and armhf bundles are attached by build-extra-arches');
  assert.match(job[1], /uses: \.\/\.github\/workflows\/AppImage\.yml/);
  assert.match(job[1], /contents: write/);
  assert.match(job[1], /tag: v\$\{\{ needs\.prepare\.outputs\.version \}\}/);
  assert.match(job[1], /publish: true/);
});

test('armhf AppImages use the native aarch64 packer and embed the armhf runtime', () => {
  const armhf = JSON.parse(fs.readFileSync('releases/appimage/targets.json', 'utf8')).find(target => target.appimage_arch === 'armhf');
  assert.equal(armhf.tool_arch, 'aarch64');
  assert.equal(armhf.bundle_arch, 'armhf');
  assert.equal(armhf.runs_on, 'ubuntu-24.04-arm');
  const pack = workflow.slice(workflow.indexOf('- name: Pack the AppImage'));
  assert.match(pack, /appimagetool-\$\{MATRIX_TOOL_ARCH\}\.AppImage/);
  assert.match(pack, /ARCH="\$arch"\s+\\\s+\.\/appimagetool/);
});

test('armhf AppImages must start under QEMU before they can be attached', () => {
  const install = workflow.indexOf('- name: Install an explicit ARMHF runtime emulator');
  const register = workflow.indexOf('- name: Register QEMU for ARMHF');
  const startup = workflow.indexOf('- name: Check that it starts');
  assert.ok(install >= 0 && install < register && register < startup);
  const smoke = workflow.slice(register);
  assert.match(smoke, /matrix\.appimage_arch == 'armhf'[\s\S]+platforms: arm/);
  assert.match(smoke, /if \[ "\$MATRIX_APPIMAGE_ARCH" = armhf \]; then[\s\S]+--platform linux\/arm\/v7/);
  assert.match(smoke, /--entrypoint \/emulator\/qemu-arm-static[\s\S]+ubuntu:24\.04 \/bin\/bash -ec/);
  assert.match(smoke, /AppDir\/usr\/lib\/wekan\/bundle:\/bundle:ro/);
  assert.match(smoke, /if ! LD_LIBRARY_PATH="\/bundle\/node-runtime\$\{LD_LIBRARY_PATH:\+:\$LD_LIBRARY_PATH\}" \/bundle\/node --version; then[\s\S]+exit 1[\s\S]+APPIMAGE_EXTRACT_AND_RUN=1 \/emulator/);
  assert.match(smoke, /if ! \/bin\/true; then[\s\S]+binfmt cannot run its ARM subprocesses[\s\S]+exit 1[\s\S]+apt-install.sh/);
  assert.match(smoke, /curl -fsS --max-time 3 -o \/dev\/null http:\/\/127\.0\.0\.1:8080\/healthz/);
  assert.match(smoke, /curl -fsS --max-time 3 -o \/dev\/null http:\/\/127\.0\.0\.1:8080\/sign-in/);
  assert.match(smoke, /APPIMAGE_EXTRACT_AND_RUN=1 \/emulator\/qemu-arm-static \/input\/WeKan\.AppImage/);
  assert.match(smoke, /127\.0\.0\.1:8080\/healthz[\s\S]+127\.0\.0\.1:8080\/sign-in[\s\S]+exit 1/);
  assert.match(smoke, /steps\.smoke\.outcome == 'success'/);
});

test('native and musl AppImage startup checks require both health and sign-in with bounded requests', () => {
  const smoke = workflow.slice(workflow.indexOf('- name: Check that it starts'), workflow.indexOf('name: appimage-unverified'));
  const armStart = smoke.indexOf('if [ "$MATRIX_APPIMAGE_ARCH" = armhf ]');
  const nativeStart = smoke.indexOf('# Check that the runner can execute');
  assert.ok(armStart > 0 && nativeStart > armStart);
  const musl = smoke.slice(0, armStart);
  assert.match(musl, /docker run --rm -v/);
  assert.doesNotMatch(musl, /--network host/);
  assert.match(musl, /> smoke-logs\/alpine\.log 2>&1/);
  assert.match(musl, /tail -n 100 smoke-logs\/alpine\.log/);
  assert.doesNotMatch(musl, /smoke-logs\/wekan\.log/);
  assert.match(smoke.slice(nativeStart), /> smoke-logs\/wekan\.log 2>&1/);
  for (const section of [musl, smoke.slice(nativeStart)]) {
    assert.match(section, /curl -fsS --max-time 3 [^\n]+\/healthz[^\n]*&&\s+curl -fsS --max-time 3 [^\n]+\/sign-in/);
  }
});

test('recovery plans all AppImage variants when their release supported them', () => {
  const { execFileSync } = require('node:child_process');
  const expected = version => execFileSync('bash', ['releases/expected-assets.sh', version],
    { encoding: 'utf8' }).split('\n').filter(line => line.startsWith('appimage '));
  assert.equal(expected('10.77').length, 2);
  assert.equal(expected('12.40').length, 4);
  assert.deepEqual(expected('13.52'), ['x86_64', 'aarch64', 'i686', 'armhf', 'x86_64-musl', 'aarch64-musl']
    .map(arch => `appimage ${arch} WeKan-13.52-${arch}.AppImage bothsums`));
});


test('AppImage workflow schedules only requested architectures', () => {
  const { spawnSync } = require('node:child_process');
  const planner = workflow.match(/      - id: find\n[\s\S]*?        run: \|\n([\s\S]*?)\n  build:/)[1].replace(/^ {10}/gm, '');
  assert.match(workflow, /matrix: \$\{\{ fromJSON\(needs\.release\.outputs\.matrix\) \}\}/);
  const plannerStep = workflow.slice(workflow.indexOf('      - id: find'), workflow.indexOf('  build:'));
  assert.match(plannerStep, /^          INPUTS_ONLY: \$\{\{ inputs\.only \}\}$/m,
    'the workflow must pass the input to the planner on GitHub Actions');
  const plan = only => spawnSync('bash', ['-c', planner], {
    encoding: 'utf8',
    env: { ...process.env, GITHUB_OUTPUT: '/dev/stdout', INPUT_TAG: 'v13.54', INPUTS_ONLY: only },
  });
  const result = plan('["aarch64-musl","x86_64-musl"]');
  assert.equal(result.status, 0, result.stderr);
  const matrix = output => JSON.parse(/^matrix=(.*)$/m.exec(output)[1]);
  assert.deepEqual(matrix(result.stdout).include.map(row => row.name_arch), ['x86_64-musl', 'aarch64-musl']);
  const all = plan('');
  assert.equal(all.status, 0, all.stderr);
  assert.deepEqual(matrix(all.stdout).include, JSON.parse(fs.readFileSync('releases/appimage/targets.json')));
  const unknown = plan('["nonexistent-arch"]');
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown architecture/);
});

test('failed startup keeps a checksummed AppImage available for diagnosis without publishing it', () => {
  const pack = workflow.slice(workflow.indexOf('- name: Pack the AppImage'),
    workflow.indexOf('- name: Install an explicit ARMHF runtime emulator'));
  assert.match(pack, /id: pack/);
  assert.match(pack, /md5sum[\s\S]+sha256sum/);
  const diagnostic = workflow.slice(workflow.indexOf('- name: Save the packed AppImage for diagnosis'),
    workflow.indexOf('- name: Attach this AppImage to the release'));
  assert.match(diagnostic, /failure\(\) && steps\.pack\.outcome == 'success' && steps\.smoke\.outcome != 'success'/);
  assert.match(diagnostic, /name: appimage-unverified-[\s\S]+path: \|\s+dist\/\s+smoke-logs\//);
  assert.match(workflow, /-v "\$PWD\/smoke-logs:\/smoke-logs"/);
  assert.match(workflow, /2>&1 \| tee smoke-logs\/container\.log/);
  assert.match(workflow, /Attach this AppImage to the release\s+if: .*steps\.smoke\.outcome == 'success'/);
});


test('the ARMHF smoke step preserves Docker failures and captures their output', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const step = workflow.split('      - name: Check that it starts')[1]
    .split('      - uses: actions/upload-artifact')[0].split('        run: |\n')[1].replace(/^ {10}/gm, '');
  const tmpRoot = path.resolve('.tools/tmp');
  fs.mkdirSync(tmpRoot, { recursive: true });
  for (const [status, message] of [[0, 'ARMHF WeKan answered'], [126, 'exec format error']]) {
    const dir = fs.mkdtempSync(path.join(tmpRoot, 'appimage-smoke-'));
    try {
      const result = spawnSync('bash', ['-c', `
        docker() { echo '${message}'; return ${status}; }
        qemu-arm-static() { :; }
        ${step}
      `], { cwd: dir, encoding: 'utf8', env: { ...process.env, NEEDS_RELEASE_VERSION: '13.57',
        NAME_ARCH: 'armhf', MATRIX_MUSL: 'false', MATRIX_APPIMAGE_ARCH: 'armhf' } });
      assert.equal(result.status, status, result.stderr);
      assert.equal(fs.readFileSync(path.join(dir, 'smoke-logs/container.log'), 'utf8').trim(), message);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('the AppImage attach step checks both sums and uploads only the selected artifact trio', () => {
  const attach = workflow.slice(workflow.indexOf('- name: Attach this AppImage to the release'),
    workflow.indexOf('  # The last job'));
  assert.match(attach, /sha256sum "\$name"[\s\S]+cat "\$name\.sha256sum"/);
  assert.match(attach, /md5sum "\$name"[\s\S]+cat "\$name\.md5sum"/);
  assert.match(attach, /files=\("dist\/\$name" "dist\/\$name\.sha256sum" "dist\/\$name\.md5sum"\)/);
  assert.doesNotMatch(attach, /dist\/\*/);
});


test('the publication summary verifies AppImage files even after the source ZIP is removed', () => {
  const { spawnSync } = require('node:child_process');
  const summary = workflow.slice(workflow.indexOf('- name: Say what was built, and what was not'));
  const code = summary.split("python3 -c '\n")[1].split("\n          ' <<<")[0].replace(/^ {10}/gm, '');
  const app = 'WeKan-13.57-x86_64.AppImage';
  const base = 'wekan-13.57-amd64.zip';
  const matrix = { include: [{ appimage_arch: 'x86_64', bundle_arch: 'amd64' }] };
  for (const [assets, status, message] of [
    [[], 0, /has no .*skipped/],
    [[base], 1, /::error::.*missing/],
    [[app], 1, /::error::.*missing/],
    [[app + '.md5sum'], 1, /::error::.*missing/],
    [[app, app + '.sha256sum', app + '.md5sum'], 0, /checksums are published/],
  ]) {
    const result = spawnSync('python3', ['-c', code], {
      encoding: 'utf8',
      input: assets.join('\n'),
      env: { ...process.env, NEEDS_RELEASE_VERSION: '13.57', NEEDS_RELEASE_TAG: 'v13.57',
        NEEDS_BUILD_RESULT: 'success', NEEDS_RELEASE_MATRIX: JSON.stringify(matrix) },
    });
    assert.equal(result.status, status, result.stderr);
    assert.match(result.stdout, message);
  }
});


test('the AppImage stages AppStream metadata matching its desktop entry', () => {
  const { spawnSync } = require('node:child_process');
  const appId = 'fi.wekan.WeKan';
  const file = 'releases/appimage/' + appId + '.appdata.xml';
  const metadata = spawnSync('python3', ['-c', [
    'import sys, xml.etree.ElementTree as ET',
    'root = ET.parse(sys.argv[1]).getroot()',
    'assert root.attrib["type"] == "desktop-application"',
    'assert root.findtext("id") == sys.argv[2]',
    'assert root.findtext("launchable") == sys.argv[2] + ".desktop"',
    'assert root.findtext("metadata_license") == "MIT"',
    'assert root.findtext("project_license") == "MIT"',
  ].join('\n'), file, appId], { encoding: 'utf8' });
  assert.equal(metadata.status, 0, metadata.stderr);
  assert.ok(workflow.includes('cp ' + file + ' AppDir/usr/share/metainfo/'));
  assert.ok(workflow.includes('AppDir/usr/share/applications/' + appId + '.desktop AppDir/' + appId + '.desktop'));
});

test('the 64-bit dashboard gets private GTK libraries and a graphical smoke test', () => {
  const script = fs.readFileSync('releases/desktop/desktop-libs.sh', 'utf8');
  assert.match(script, /libgdk-x11-2\.0\.so\.0/);
  assert.match(script, /libgtk-x11-2\.0\.so\.0/);
  assert.ok(script.includes("--force-rpath --set-rpath '$ORIGIN/desktop-libs:$ORIGIN/bundle/desktop-libs'"));
  assert.ok(workflow.includes('bash releases/desktop/desktop-libs.sh AppDir/usr/lib/wekan/bundle'));
  assert.ok(workflow.includes('xvfb-run -a "$app" --smoke-ui'));
  assert.ok(workflow.includes('exec "$BUNDLE/WeKanDesktop"'));
});

test('the AppImage file icon survives unmount and requires an explicit request', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const { fileURLToPath } = require('node:url');
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || require('node:os').tmpdir(), 'wekan-icon-'));
  try {
    const script = workflow.split("cat > AppDir/AppRun <<'APPRUN'\n")[1]
      .split('\n          APPRUN')[0].replace(/^          /gm, '');
    const png = fs.readFileSync('public/android-chrome-512x512.png');
    assert.ok(workflow.includes('ln -s wekan.png AppDir/.DirIcon'));
    assert.ok(workflow.includes('StartupWMClass=WeKanDesktop'));
    fs.writeFileSync(path.join(dir, 'wekan.png'), png);
    fs.writeFileSync(path.join(dir, 'AppRun'), script);
    fs.writeFileSync(path.join(dir, 'gio'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', {mode: 0o755});
    const env = {...process.env, PATH: dir + ':' + process.env.PATH,
      XDG_DATA_HOME: path.join(dir, 'Data #ä'), APPIMAGE: path.join(dir, 'WeKan test.AppImage')};
    const run = args => spawnSync('sh', ['AppRun', ...args], {cwd: dir, env, encoding: 'utf8'});
    const icon = path.join(env.XDG_DATA_HOME, 'wekan/appimage-icon.png');
    const result = run(['--set-file-icon']);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split('\n');
    assert.deepEqual(lines.slice(0, 3), ['set', env.APPIMAGE, 'metadata::custom-icon']);
    assert.equal(fileURLToPath(lines[3]), icon);
    assert.deepEqual(fs.readFileSync(icon), png);
    fs.unlinkSync(icon);
    delete env.APPIMAGE;
    assert.notEqual(run(['--set-file-icon']).status, 0);
    assert.ok(!fs.existsSync(icon));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

console.log(`\nappImageRuntime: ${passed} tests passed`);
