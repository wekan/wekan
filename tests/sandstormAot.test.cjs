'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const workflow = name => yaml.load(read('.github/workflows/' + name + '.yml'));

for (const name of ['sandstorm', 'sandstorm-store']) {
  const wrapper = workflow(name + '-aot');
  assert(wrapper.on.workflow_dispatch);
  const job = wrapper.jobs[name + '-aot'];
  assert.equal(job.uses, './.github/workflows/' + name + '.yml');
  assert.equal(job.with.aot, true);
  assert.equal(workflow(name).on.workflow_call.inputs.aot.default, false);
  assert(job.secrets.SANDSTORM_KEYRING);
}
const build = workflow('sandstorm').jobs.sandstorm.steps;
assert(build.some(step => step.if === 'inputs.aot' && step.run?.includes('prepare-meteor.sh')));
const full = workflow('release-all').jobs['build-sandstorm'];
assert.deepEqual(full.strategy.matrix.runtime, ['node', 'aot']);
assert.equal(full.strategy['fail-fast'], false);
assert.match(full.env.SANDSTORM_AOT, /matrix.runtime == 'aot'/);
assert(full.steps.some(step => step.if === "matrix.runtime == 'aot'" && step.run?.includes('prepare-meteor.sh')));
const store = workflow('release-all').jobs['sandstorm-store'];
assert.equal(store.uses, './.github/workflows/sandstorm-store.yml');
assert.deepEqual(store.needs, ['prepare', 'build-sandstorm']);
assert.equal(store.if, "${{ !cancelled() && needs.build-sandstorm.outputs.standard_spk != '' }}");
assert.equal(store.with.tag, 'v${{ needs.prepare.outputs.version }}');
assert.equal(store.with.version, '${{ needs.prepare.outputs.version }}');
assert.equal(store.with.asset, '${{ needs.build-sandstorm.outputs.standard_spk }}');
assert.equal(store.secrets.SANDSTORM_KEYRING, '${{ secrets.SANDSTORM_KEYRING }}');
assert.equal(full.outputs.standard_spk, '${{ steps.attach.outputs.standard_spk }}');
assert.match(full.steps.find(s => s.id === 'attach').run,
  /github-release-upload\.sh[\s\S]*if \[ "\$SANDSTORM_AOT" = 0 \]; then\s+echo "standard_spk=\$asset"/);
const missing = workflow('release-all-missing').jobs;
assert(missing.done.needs.includes('sandstorm'));
assert.equal(missing.sandstorm.uses, './.github/workflows/sandstorm.yml');
assert.match(missing.sandstorm.with.aot, /matrix.package == 'aot'/);
assert.match(missing.sandstorm.with.release_version, /needs.plan.outputs.version/);
assert.match(build.at(-1).run, /github-release-upload.sh.*"v\$VERSION"/);
const slim = read('releases/sandstorm-slim-spk.sh');
assert.match(slim, /--format=esm[\s\S]*build-aot-target.sh --compile-only[\s\S]*pack "\$@"/);
assert.match(slim, /sandstorm-aot-assets.mjs[\s\S]*--compile-only[\s\S]*rm -rf "\$bundle\/programs\/server\/app" "\$bundle\/programs\/server\/packages"/);
const launcher = read('sandstorm-src/start.js');
assert.match(launcher, /if \(fs.existsSync\(aot\)\)[\s\S]*DDP_TRANSPORT: 'bun'[\s\S]*cpuExec\(aot, \[\]\)[\s\S]*return;[\s\S]*require\('\.\/main.js'\)/);

// Run just the download step with a local stand-in for the GitHub CLI.
if (process.platform !== 'win32' && spawnSync('jq', ['--version']).status === 0) {
  const fetch = workflow('sandstorm-store').jobs['sandstorm-store'].steps.find(s => s.id === 'fetch');
  fs.mkdirSync(path.join(root, '.tools/tmp'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, '.tools/tmp/sandstorm-aot-'));
  const regular = 'wekan-sandstorm-2026_12_28-12_00_00.spk';
  const aot = 'wekan-sandstorm-2026_12_28-11_00_00-aot.spk';
  const old = 'wekan-sandstorm-2026_12_27-11_00_00-aot.spk';
  function download(useAot, names, expected, asset = '') {
    const result = spawnSync('bash', ['-c', `
      gh() {
        case "$2" in
          view) echo "$ASSETS" ;;
          download) echo "$5" > "$7" ;;
          *) exit 2 ;;
        esac
      }
      ${fetch.run}`], {
      cwd: dir, encoding: 'utf8',
      env: { PATH: process.env.PATH, GITHUB_REPOSITORY: 'wekan/wekan', IN_TAG: 'v14.08',
        IN_ASSET: asset, AOT: String(useAot), GITHUB_OUTPUT: path.join(dir, 'output'),
        ASSETS: JSON.stringify({ assets: names.map(name => ({ name })) }) },
    });
    if (!expected) {
      assert.notEqual(result.status, 0);
      assert.match(result.stdout, /no matching Sandstorm package/);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    const file = useAot ? 'wekan-14.08-aot.spk' : 'wekan-14.08.spk';
    assert.equal(fs.readFileSync(path.join(dir, file), 'utf8').trim(), expected);
  }
  try {
    const standard = 'wekan-14.09-sandstorm.spk';
    const compiled = 'wekan-14.09-sandstorm-aot.spk';
    // Evaluate the naming code up to the actual build in both workflows.
    for (const steps of [full.steps, build]) {
      const code = steps.find(step => step.id === 'build').run.split('bash releases/sandstorm-slim-spk.sh')[0];
      for (const [mode, file] of [['0', standard], ['1', compiled]]) {
        const result = spawnSync('bash', ['-c', code + 'echo "$SPK"'], {
          cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, VERSION: '14.09', SANDSTORM_AOT: mode },
        });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), file);
      }
    }
    const manifest = version => {
      const result = spawnSync('bash', ['releases/expected-assets.sh', version], { cwd: root, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.split('\n').filter(line => line.startsWith('sandstorm '));
    };
    assert.deepEqual(manifest('14.08'), ['sandstorm sandstorm wekan-14.08-sandstorm.spk nosums']);
    fs.writeFileSync(path.join(dir, 'expected.txt'), manifest('14.09').join('\n') + '\n');
    const planner = missing.plan.steps.find(step => step.id === 'plan').run;
    for (const [files, wanted] of [
      [[], ['sandstorm', 'aot']], [[standard], ['aot']], [[compiled], ['sandstorm']], [[standard, compiled], []],
    ]) {
      fs.writeFileSync(path.join(dir, 'existing.txt'), files.join('\n'));
      const plan = spawnSync('bash', ['-ec', planner.slice(planner.indexOf(': > missing.txt'))], {
        cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, V: '14.09',
          GITHUB_OUTPUT: '/dev/stdout', GITHUB_STEP_SUMMARY: '/dev/null' },
      });
      assert.equal(plan.status, 0, plan.stderr);
      assert.deepEqual(JSON.parse(plan.stdout.match(/^sandstorm=(.*)$/m)[1]), wanted);
      assert.match(plan.stdout, /^manual=$/m);
    }
    download(false, [standard, regular, compiled], standard, standard);
    download(false, [regular, compiled], null, standard);
    download(true, [standard, compiled], compiled);
    download(false, [standard, compiled], standard);
    download(true, [aot, regular, old], aot);
    download(false, [aot, regular], regular);
    download(true, [regular, 'other-aot.spk']);
    download(false, [aot]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
console.log('Sandstorm AOT build, launcher and store selection passed.');
