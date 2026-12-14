'use strict';

// v12.39: both Mac apps were skipped although their bundles were already on
// the release. The check was `gh release view … --jq '.assets[].name' | grep
// -qxF "$zip"` under `set -o pipefail`: grep -q exits at the first match while
// gh is still writing, gh gets SIGPIPE, pipefail makes the pipeline fail, and
// the job reported "has not been published yet" and skipped every step that
// would have built and attached the app - green, with two notices. The same
// shape decided the Windows EXE, the Docker image and the snap-launchpad
// bundle check. Each now reads the list whole, then matches.
// Run: node tests/releaseAssetCheckNoSigpipe.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const bash = (script, env = {}) => spawnSync('/bin/bash', ['-seuo', 'pipefail'], {
  input: script,
  env: { ...process.env, ...env },
  encoding: 'utf8',
});

test('the old shape can report a present asset missing; the new one cannot', () => {
  // A writer still producing output after the match: grep -q closes the pipe.
  const old = bash('if seq 1 200000 | grep -qx 1; then echo found; else echo missing; fi');
  assert.equal(old.stdout.trim(), 'missing', 'SIGPIPE + pipefail turns a match into "missing"');
  const fixed = bash('assets="$(seq 1 200000)"\nif grep -qx 1 <<< "$assets"; then echo found; else echo missing; fi');
  assert.equal(fixed.stdout.trim(), 'found');
  const absent = bash('assets="$(seq 1 10)"\nif grep -qx 99 <<< "$assets"; then echo found; else echo missing; fi');
  assert.equal(absent.stdout.trim(), 'missing', 'an asset that is not there is still reported missing');
});

test('every release-asset check reads the list before matching', () => {
  for (const file of ['release-all.yml']) {
    const src = fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8');
    assert.match(src, /assets="\$\(gh release view [^)]*--jq '\.assets\[\]\.name'[^)]*\)"\n(?:\s+zip="[^"]+"\n)?\s+if (?:! )?grep -(?:qxF?|Fqx) "[^"]+" <<< "\$assets"(?: && grep -(?:qxF?|Fqx) "[^"]+" <<< "\$assets")*; then/, file);
  }
});

test('release scan counts only missing files in a large asset inventory', () => {
  for (const [missing, expected] of [['', ''], ['wekan-13.52-amd64.zip.sha256sum', '13.52 1'],
    ['WeKan-13.52-armhf.AppImage.md5sum', '13.52 1'],
    ['wekan-13.52-win64-single-file.exe.sha256sum', '13.52 1'], ['wekan-13.52-win64-single-file.exe', '13.52 1']]) {
    const result = bash(`
      asset_names() {
        awk '{ print $3; if ($4 != "nosums") print $3 ".sha256sum"; if ($4 == "bothsums") print $3 ".md5sum" }'
      }
      base=$(bash releases/expected-assets.sh 13.52 | asset_names)
      inventory=$(bash releases/expected-assets.sh 13.52 --published-assets <<< "$base" | asset_names)
      inventory="$inventory
wekan-13.52-win64-single-file.exe
wekan-13.52-win64-single-file.exe.sha256sum"
      inventory=$(grep -vxF "${missing}" <<< "$inventory")
      export inventory
      gh() {
        if [ "$2" = list ]; then
          echo v13.52
        else
          printf '%s\n' "$inventory"
          seq 20001 50000
        fi
      }
      export -f gh
      bash releases/release-missing-scan.sh wekan/wekan
    `);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected);
  }
});

test('Windows recovery retries a transient release inventory failure', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/windows.yml'), 'utf8');
  const lookup = workflow.match(/      - id: find\n[\s\S]*?        run: \|\n([\s\S]*?)\n  build:/)[1];
  for (const [mode, status, available] of [['retry', 0, 'true'], ['no-checksum', 0, 'false'], ['offline', 1, undefined]]) {
    const result = bash(`
      GITHUB_OUTPUT=/dev/stdout
      INPUT_TAG=v13.51
      GITHUB_CTX_REPOSITORY=wekan/wekan
      gh() {
        if [ "${mode}" = offline ] || { [ "${mode}" = retry ] && [ "$attempt" = 1 ]; }; then
          echo 'HTTP 502' >&2
          return 1
        fi
        echo 'wekan-13.51-win64.zip'
        if [ "${mode}" != no-checksum ]; then echo 'wekan-13.51-win64.zip.sha256sum'; fi
      }
      sleep() { :; }
      ${lookup}
    `);
    assert.equal(result.status, status, mode);
    assert.equal(/^available=(true|false)$/m.exec(result.stdout)?.[1], available, mode);
  }
});

test('Docker CI distinguishes a missing release from a release lookup failure', () => {
  const helper = 'releases/check-docker-release-assets.sh';
  for (const file of ['dockerimage.yml', 'docker-publish.yml']) {
    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8');
    assert.ok(workflow.includes('run: bash ' + helper), file);
  }
  const script = fs.readFileSync(path.join(ROOT, helper), 'utf8')
    .replace(/^\. .*list-release-assets\.sh"$/m, '. releases/list-release-assets.sh');
  for (const [mode, status, build, attempts] of [
    ['published', 0, 'yes', 1], ['missing', 0, 'no', 1], ['no-checksum', 0, 'no', 1],
    ['retry', 0, 'yes', 2], ['offline', 1, undefined, 3],
  ]) {
    const result = bash(`
      GITHUB_OUTPUT=/dev/stdout
      GITHUB_CTX_REPOSITORY=wekan/wekan
      gh() {
        if [ "${mode}" = missing ]; then
          echo 'release not found' >&2
          return 1
        fi
        if [ "${mode}" = offline ] || { [ "${mode}" = retry ] && [ "$attempt" = 1 ]; }; then
          echo 'HTTP 502' >&2
          return 1
        fi
        echo "wekan-${'$'}{VERSION}-linux-x64-musl.zip"
        if [ "${mode}" = no-checksum ]; then
          echo "wekan-${'$'}{VERSION}-linux-x64-musl.zip.sha256sum" >&2
        else
          echo "wekan-${'$'}{VERSION}-linux-x64-musl.zip.sha256sum"
        fi
      }
      sleep() { echo retrying >&2; }
      ${script}
    `);
    assert.equal(result.status, status, mode);
    assert.equal(/^build=(yes|no)$/m.exec(result.stdout)?.[1], build, mode);
    if (mode === 'no-checksum') assert.match(result.stderr, /linux-x64-musl\.zip\.sha256sum/);
    assert.equal((result.stderr.match(/^retrying$/gm) || []).length, attempts - 1, mode);
  }
});

test('release recovery stops without a plan when it cannot read the asset list', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/release-all-missing.yml'), 'utf8');
  const planner = workflow.match(/      - id: plan\n[\s\S]*?        run: \|\n([\s\S]*?)\n          echo "v\$V carries/)[1];
  for (const [message, missing] of [['release not found', true], ['HTTP 502', false]]) {
    const result = bash(`
      GITHUB_OUTPUT=/dev/stdout
      INPUT_VERSION=13.51
      gh() { echo '${message}' >&2; return 1; }
      sleep() { :; }
      ${planner}
    `);
    assert.equal(result.status, 1, message);
    assert.equal(result.stdout.includes('There is no release v13.51'), missing, message);
    assert.equal(result.stderr.includes('Could not check the v13.51 release'), !missing, message);
    assert.doesNotMatch(result.stdout, /^total=/m);
  }
});

test('nothing pipes gh or curl output into grep -q (negative)', () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(ya?ml|sh|bash)$/.test(entry.name)) files.push(rel);
    }
  };
  walk('.github');
  walk('releases');
  const offenders = [];
  for (const file of files) {
    // Join continuation lines, so a command split with `\` is one statement.
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\\\n\s*/g, ' ').split('\n');
    lines.forEach((line, i) => {
      if (/^\s*#/.test(line)) return;
      if (/\b(gh|curl)\b[^|#\n]*\|\s*grep\s+-[a-zA-Z]*q/.test(line)) offenders.push(`${file}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('release bundle staging requires both files from the same download attempt', () => {
  for (const complete of [true, false]) {
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || path.join(ROOT, '.tools/tmp'), 'asset-pair-'));
    try {
      const result = bash(`
        . "$RELEASE_ASSETS_HELPER"
        cd "$ASSET_FIXTURE_DIR"
        echo old > bundle.zip
        echo old > bundle.zip.sha256sum
        gh() {
          if [ "$2" = view ]; then
            printf '%s\\n' bundle.zip bundle.zip.sha256sum
            return
          fi
          local dest
          while [ "$1" != --dir ]; do shift; done
          dest="$2"
          case "$attempt" in
            1) echo partial > "$dest/bundle.zip"; return 1 ;;
            2) echo partial > "$dest/bundle.zip.sha256sum" ;;
            3)
              echo new > "$dest/bundle.zip"
              if [ "${complete}" = true ]; then echo new > "$dest/bundle.zip.sha256sum"; fi ;;
          esac
        }
        sleep() { :; }
        download_release_asset_pair wekan/wekan v13.53 bundle.zip
      `, { ASSET_FIXTURE_DIR: dir, RELEASE_ASSETS_HELPER: path.join(ROOT, 'releases/list-release-assets.sh') });
      assert.equal(result.status, complete ? 0 : 1, result.stderr);
      for (const name of ['bundle.zip', 'bundle.zip.sha256sum']) {
        assert.equal(fs.readFileSync(path.join(dir, name), 'utf8').trim(), complete ? 'new' : 'old');
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('AppImage and Flatpak stage retryable release pairs before verifying and unpacking', () => {
  for (const name of ['AppImage', 'Flatpak']) {
    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows', name + '.yml'), 'utf8');
    const start = workflow.indexOf('      - name: Fetch the release bundle for this architecture');
    assert.ok(start >= 0);
    const unzip = workflow.indexOf('          unzip -q "$zip"', start);
    const step = workflow.slice(start, unzip).split('        run: |\n')[1].replace(/^ {10}/gm, '');
    const modes = [['retry', 2, 0], ['corrupt', 1, 1], ['offline', 3, 1]];
    if (name === 'AppImage') modes.push(['absent', 0, 0], ['inventory-error', 0, 1]);
    for (const [mode, tries, status] of modes) {
      const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || path.join(ROOT, '.tools/tmp'), 'image-bundle-'));
      try {
        const result = bash(`
          cd "$ASSET_FIXTURE_DIR"
          GITHUB_ENV="$ASSET_FIXTURE_DIR/github-env"
          GITHUB_CTX_REPOSITORY=wekan/wekan NEEDS_RELEASE_TAG=v13.53
          NEEDS_RELEASE_VERSION=13.53 MATRIX_BUNDLE_ARCH=arm64
          gh() {
            if [ "$2" = view ]; then
              if [ "${mode}" = absent ]; then return 0; fi
              if [ "${mode}" = inventory-error ]; then echo offline >&2; return 1; fi
              printf '%s\\n' wekan-13.53-arm64.zip wekan-13.53-arm64.zip.sha256sum
              return
            fi
            echo attempt >&2
            if [ "${mode}" = offline ] || { [ "${mode}" = retry ] && [ "$attempt" -eq 1 ]; }; then return 1; fi
            while [ "$1" != --dir ]; do shift; done
            echo payload > "$2/$zip"
            if [ "${mode}" = corrupt ]; then
              printf 'wrong checksum\\n' > "$2/$zip.sha256sum"
            else
              printf 'expected %s\\n' "$zip" > "$2/$zip.sha256sum"
            fi
          }
          sha256sum() { printf 'expected %s\\n' "$1"; }
          sleep() { :; }
          ${step.replace('. releases/list-release-assets.sh', '. "$RELEASE_ASSETS_HELPER"')}
        `, { ASSET_FIXTURE_DIR: dir, RELEASE_ASSETS_HELPER: path.join(ROOT, 'releases/list-release-assets.sh') });
        assert.equal(result.status, status, `${name}/${mode}: ${result.stdout}${result.stderr}`);
        assert.equal((result.stderr.match(/^attempt$/gm) || []).length, tries);
        if (mode === 'absent') assert.equal(fs.readFileSync(path.join(dir, 'github-env'), 'utf8'), 'BUILD_THIS=false\n');
        if (mode === 'inventory-error') assert.match(result.stderr, /Could not check the v13.53 release after three attempts/);
        if (mode === 'corrupt') assert.match(result.stdout, /does not match its published SHA-256 checksum/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  }
});

test('Mac and Windows use the shared release transfer with distinct missing-bundle handling', () => {
  const mac = fs.readFileSync(path.join(ROOT, '.github/workflows/mac.yml'), 'utf8');
  const windows = fs.readFileSync(path.join(ROOT, '.github/workflows/windows.yml'), 'utf8');
  const macStage = mac.slice(mac.indexOf('          zip="wekan-${VERSION}-${BUNDLE_ARCH}.zip"'),
    mac.indexOf('          shasum -a 256 -c'));
  const winStage = windows.slice(windows.indexOf('          zip="wekan-${NEEDS_RELEASE_VERSION}-win64.zip"'),
    windows.indexOf('      - name: Verify the published win64 bundle'));
  assert.match(windows, /Get-FileHash \$zip -Algorithm SHA256/);
  for (const [platform, step] of [['mac', macStage], ['windows', winStage]]) {
    assert.match(step, /download_release_asset_pair/);
    const stub = `
      download_release_asset_pair() { return "${'$'}TRANSFER_STATUS"; }
      TAG=v13.53 GITHUB_REPOSITORY=wekan/wekan VERSION=13.53 BUNDLE_ARCH=mac-arm64
      NEEDS_RELEASE_TAG=v13.53 GITHUB_CTX_REPOSITORY=wekan/wekan NEEDS_RELEASE_VERSION=13.53
      GITHUB_OUTPUT=/dev/stdout
    `;
    for (const transfer of [0, 1, 3]) {
      const result = bash(`TRANSFER_STATUS=${transfer}\n${stub}\n${step.replace(/^ *\. releases\/list-release-assets\.sh$/m, '')}`);
      assert.equal(result.status, transfer === 0 || (platform === 'mac' && transfer === 3) ? 0 : 1,
        `${platform}/${transfer}: ${result.stdout}${result.stderr}`);
      assert.equal(result.stdout.includes('available=false'), platform === 'mac' && transfer === 3);
    }
  }
});
