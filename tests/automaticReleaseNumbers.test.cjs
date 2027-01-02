'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const workflow = read('.github/workflows/release-all.yml');
const resolve = workflow.split('id: numbers')[1].split('run: |\n')[1].split('\n\n')[0];
const log = fs.existsSync(path.join(root, 'CHANGELOG-big.md')) ? 'CHANGELOG-big.md' : 'CHANGELOG.md';

test('both local menus leave version selection to the release script', () => {
  assert.match(read('build.sh'), /\|releases\/release\.sh\|\|\|"/);
  assert.match(read('build.bat'), /call :rel_run "releases\/release\.sh" ""/);
  assert.match(read('releases/release.sh'), /version\.sh" --prepare/);
  assert.match(workflow, /needs\.bump\.outputs\.new/);
});

test('preview, preparation and Actions use one step even after a gap', () => {
  const temp = path.join(root, '.tools/tmp');
  fs.mkdirSync(temp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(temp, 'version-pair-'));
  try {
    fs.mkdirSync(path.join(dir, 'releases'));
    for (const name of ['version.sh', 'latest-release-version.sh', 'tools-env.sh', 'changelog-short.mjs']) {
      const file = 'releases/' + name;
      if (fs.existsSync(path.join(root, file))) fs.copyFileSync(path.join(root, file), path.join(dir, file));
    }
    fs.writeFileSync(path.join(dir, 'git'), '#!/bin/sh\ncase "$1" in tag|ls-remote) exit 0;; *) exit 99;; esac\n', {mode: 0o755});
    const env = {...process.env, PATH: dir + ':' + process.env.PATH, GITHUB_OUTPUT: path.join(dir, 'output')};
    const run = (args, OLD = '', NEW = '') => spawnSync('bash', args, {
      cwd: dir, env: {...env, OLD, NEW}, encoding: 'utf8',
    });
    const output = () => fs.readFileSync(env.GITHUB_OUTPUT, 'utf8');
    for (const [old, next] of [['0.99', '1.00'], ['1.00', '1.01'], ['14.08', '14.09']]) {
      fs.writeFileSync(env.GITHUB_OUTPUT, '');
      const notes = '# Upcoming WeKan ® release\n\n**In short:** Test.\n\n# v' +
        old + ' 2026-01-02 WeKan ® release\n\n**In short:** Old.\n\n# v0.01 2026-01-01 WeKan ® release\n';
      const file = path.join(dir, log);
      fs.writeFileSync(file, notes);
      fs.writeFileSync(path.join(dir, 'package.json'), '{\n  "version": "v' + old + '.0",\n  "private": true\n}\n');
      const preview = run(['releases/version.sh']);
      assert.equal(preview.status, 0, preview.stderr);
      assert.ok(preview.stdout.includes('Next version: v' + next));
      assert.equal(fs.readFileSync(file, 'utf8'), notes);
      const prep = run(['-c', resolve]);
      assert.equal(prep.status, 0, prep.stderr);
      assert.equal(output(), 'old=' + old + '\nnew=' + next + '\n');
      assert.ok(fs.readFileSync(file, 'utf8').startsWith('# v' + next + ' '));
      assert.notEqual(run(['-c', resolve]).status, 0, 'already prepared');
      assert.equal(run(['-c', resolve], old, next).status, 0, 'prepared pair');
      assert.notEqual(run(['-c', resolve], old, '').status, 0, 'incomplete pair');
      assert.notEqual(run(['-c', resolve], old, '1.65').status, 0, 'skipped version');
    }
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
