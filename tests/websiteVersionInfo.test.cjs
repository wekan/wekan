'use strict';

// The website version manifest is both the Admin Panel's release source and the
// human-readable version block on /install/. This runs the real release helper
// against a temporary website without network access.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const helper = path.join(root, 'releases/update-website-version-info.sh');
const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
const pin = pattern => {
  const match = dockerfile.match(pattern);
  assert.ok(match, `Dockerfile is missing version pin ${pattern}`);
  return match[1];
};
const wekanVersion = pin(/^ARG VERSION=([^\s]+)$/m);
const meteorVersion = fs.readFileSync(path.join(root, '.meteor/release'), 'utf8')
  .trim().replace(/^METEOR@/, '');
const nodeVersion = pin(/^\s*NODE_VERSION=v([^\s\\]+).*$/m);
const npmVersion = pin(/^\s*NPM_VERSION=([^\s\\]+).*$/m);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wekan-version-info-'));
const fixtureRepo = path.join(temp, 'wekan');
fs.mkdirSync(path.join(temp, 'install'));
fs.mkdirSync(path.join(fixtureRepo, '.meteor'), { recursive: true });
fs.writeFileSync(path.join(fixtureRepo, 'Dockerfile'), dockerfile.replace(
  /METEOR_RELEASE=METEOR@[^\s\\]+/,
  'METEOR_RELEASE=METEOR@3.5.2-beta.0'));
fs.copyFileSync(path.join(root, '.meteor/release'),
  path.join(fixtureRepo, '.meteor/release'));
fs.writeFileSync(path.join(temp, 'install/index.md'),
  '---\ntitle: Install\n---\n\n<h2>Install <span class="version-number">v11.29</span></h2>\n');

const guide = path.join(temp, 'docs/Platforms/Propietary/OS/Windows/Offline.md');
fs.mkdirSync(path.dirname(guide), { recursive: true });
fs.writeFileSync(guide, '[wekan-11.12-win64.zip](https://github.com/wekan/wekan/releases/download/v10.1/wekan-10.1-win64.zip)');

const run = version => spawnSync('bash', [helper, temp, fixtureRepo, wekanVersion], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, FERRETDB_VERSION: version },
});

assert.notEqual(meteorVersion, '3.5.2-beta.0',
  'fixture must catch the stale prerelease that was published for v11.50');

const expected = [
  `WeKan ${wekanVersion}`,
  'FerretDB 1.64.0',
  `Meteor ${meteorVersion}`,
  `Node ${nodeVersion}`,
  `NPM ${npmVersion}`,
].join('\n');
const result = run('v1.64.0');
assert.equal(result.status, 0, result.stderr);
assert.equal(fs.readFileSync(path.join(temp, 'version.txt'), 'utf8'), `${expected}\n`);
assert.equal(fs.readFileSync(guide, 'utf8'),
  `[wekan-${wekanVersion}-win64.zip](https://github.com/wekan/wekan/releases/download/v${wekanVersion}/wekan-${wekanVersion}-win64.zip)`);
fs.writeFileSync(guide, 'No link');
assert.notEqual(run('v1.64.0').status, 0, 'a missing download link must fail the website job');
// A current Meteor prerelease is valid; reject the specific stale fixture version.
assert.ok(!fs.readFileSync(path.join(temp, 'version.txt'), 'utf8').includes('Meteor 3.5.2-beta.0\n'),
  'stale Docker metadata cannot override the canonical .meteor/release pin');
const installPage = fs.readFileSync(path.join(temp, 'install/index.md'), 'utf8');
assert.ok(installPage.startsWith('---\ntitle: Install\n---\n'));
assert.ok(!fs.existsSync(path.join(temp, 'install/index.html')));
assert.ok(installPage.includes(`<pre id="version-info">${expected}</pre>`),
  'the install page contains the exact version manifest as literal text');

const before = fs.readFileSync(path.join(temp, 'version.txt'), 'utf8');
const rejected = run('<script>1.64.0</script>');
assert.notEqual(rejected.status, 0, 'a non-version FerretDB response must fail');
assert.equal(fs.readFileSync(path.join(temp, 'version.txt'), 'utf8'), before,
  'invalid input cannot overwrite the last valid manifest');

// The link can be several releases behind. Only advertise a complete archive.
const api = path.join(temp, 'api');
const archive = path.join(api, 'v13.90');
fs.mkdirSync(archive, { recursive: true });
const landing = path.join(api, 'index.html');
const stale = '<h2><a href="v9.57/">v9.57</a></h2>';
fs.writeFileSync(landing, stale);
const updateApi = version => spawnSync('bash',
  [path.join(root, 'releases/update-api-link.sh'), temp, version], { encoding: 'utf8' });
fs.writeFileSync(path.join(archive, 'index.html'), 'API');
assert.notEqual(updateApi('13.90').status, 0);
assert.equal(fs.readFileSync(landing, 'utf8'), stale);
fs.writeFileSync(path.join(archive, 'wekan.yml'), 'swagger: 2.0');
for (let attempt = 0; attempt < 2; attempt++) {
  assert.equal(updateApi('13.90').status, 0);
  assert.equal(fs.readFileSync(landing, 'utf8'), '<h2><a href="v13.90/">v13.90</a></h2>');
}
for (const malformed of ['No current link', stale + stale]) {
  fs.writeFileSync(landing, malformed);
  assert.notEqual(updateApi('13.90').status, 0);
  assert.equal(fs.readFileSync(landing, 'utf8'), malformed);
}

const releaseWebsite = fs.readFileSync(
  path.join(root, 'releases/release-website.sh'), 'utf8');
const localRelease = fs.readFileSync(path.join(root, 'releases/version.sh'), 'utf8');
const workflow = fs.readFileSync(
  path.join(root, '.github/workflows/release-all.yml'), 'utf8');
assert.match(releaseWebsite, /mv "\$WEBDIR\/api\/v\$NEW\/wekan\.html"[\s\S]*?update-api-link\.sh" "\$WEBDIR" "\$NEW"/);
assert.match(releaseWebsite, /update-website-version-info\.sh/);
assert.match(localRelease, /update-website-version-info\.sh/);
assert.match(localRelease,
  /METEOR_RELEASE=\$\(tr -d '[^']*' < \.meteor\/release \| head -1\)/,
  'release bump synchronizes Docker metadata from the canonical Meteor pin');
assert.match(localRelease, /METEOR_RELEASE=\$\{METEOR_RELEASE\}/,
  'the synchronized prerelease is written to Dockerfile');
assert.ok(fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8')
  .includes(`METEOR_RELEASE=METEOR@${meteorVersion}`),
  'Docker metadata currently matches .meteor/release');
assert.ok(workflow.includes('path: wekan/.tools/w/wekan.fi'));
assert.ok(!localRelease.includes('Offline.md'));
assert.match(workflow, /INPUT_OLD_VERSION: \$\{\{ inputs\.old_version \}\}[\s\S]*?release-website\.sh "\$\{INPUT_OLD_VERSION\}" "\$\{INPUT_NEW_VERSION\}"/,
  'release-all website job runs the script that generates both destinations');

fs.rmSync(temp, { recursive: true, force: true });
console.log('websiteVersionInfo: manifest, install page and release wiring passed');
