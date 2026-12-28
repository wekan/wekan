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
assert.match(build.find(step => step.id === 'build').run, /wekan-sandstorm-\$\{STAMP\}-aot\.spk/);
const slim = read('releases/sandstorm-slim-spk.sh');
assert.match(slim, /--format=esm[\s\S]*build-aot-target.sh --compile-only[\s\S]*pack "\$@"/);
const launcher = read('sandstorm-src/start.js');
assert.match(launcher, /if \(fs.existsSync\(aot\)\)[\s\S]*DDP_TRANSPORT: 'bun'[\s\S]*cpuExec\(aot, \[\]\)[\s\S]*return;[\s\S]*require\('\.\/main.js'\)/);

// Run just the download step with a local stand-in for the GitHub CLI.
if (process.platform !== 'win32' && spawnSync('jq', ['--version']).status === 0) {
  const fetch = workflow('sandstorm-store').jobs['sandstorm-store'].steps.find(s => s.id === 'fetch');
  const dir = fs.mkdtempSync(path.join(root, '.tools/tmp/sandstorm-aot-'));
  const regular = 'wekan-sandstorm-2026_12_28-12_00_00.spk';
  const aot = 'wekan-sandstorm-2026_12_28-11_00_00-aot.spk';
  const old = 'wekan-sandstorm-2026_12_27-11_00_00-aot.spk';
  function download(useAot, names, expected) {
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
        AOT: String(useAot), GITHUB_OUTPUT: path.join(dir, 'output'),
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
    download(true, [aot, regular, old], aot);
    download(false, [aot, regular], regular);
    download(true, [regular, 'other-aot.spk']);
    download(false, [aot]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
console.log('Sandstorm AOT build, launcher and store selection passed.');
