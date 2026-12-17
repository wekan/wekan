const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

test('recovery verification compares package and checksum contents against one public release', async t => {
  const { verifyRecoveryAssets } = await import('../releases/verify-recovery-assets.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'recovery-assets-'));
  t.after(() => rm(dir, { recursive: true }));
  const name = 'WeKan-13.67-armhf.AppImage';
  const file = join(dir, name);
  const hash = (data, algorithm = 'sha256') => createHash(algorithm).update(data).digest('hex');
  const assets = [];
  async function stage(suffix, data) {
    await writeFile(file + suffix, data);
    assets.push({ name: name + suffix, state: 'uploaded', digest: 'sha256:' + hash(data) });
  }
  await stage('', 'package');
  await stage('.sha256sum', hash('package') + '  ' + name + '\n');
  await stage('.md5sum', hash('package', 'md5') + ' *' + name + '\n');
  const request = async url => {
    assert.equal(url, 'https://api.github.com/repos/wekan/wekan/releases/tags/v13.67');
    return Response.json({ tag_name: 'v13.67', draft: false, assets });
  };
  const verify = (fetcher = request) => verifyRecoveryAssets('v13.67', [file], fetcher);
  assert.deepEqual(await verify(), []);
  await assert.rejects(verifyRecoveryAssets('v13.6', [file], request), /Invalid or duplicate/);
  await assert.rejects(verify(async () => new Response(null, { status: 403 })), /HTTP 403/);
  await assert.rejects(verify(async () => Response.json({ tag_name: 'other', assets })), /Invalid release/);
  assets[0].digest = 'sha256:' + hash('old');
  assets[1].digest = null;
  assets.pop();
  assert.deepEqual(await verify(), ['Unverified: ' + name + '.sha256sum', 'Different: ' + name, 'Missing: ' + name + '.md5sum']);
  await writeFile(file + '.md5sum', hash('package', 'md5') + '  wrong-name');
  await assert.rejects(verify(), /Invalid checksum/);
  await writeFile(file, 'changed');
  await assert.rejects(verify(), /Invalid checksum/);
});

test('the release inventory expects a standalone SBOM starting at v13.31', () => {
  const { execFileSync } = require('node:child_process');
  for (const version of ['13.30', '13.31', '13.67']) {
    const inventory = execFileSync('bash', [join(__dirname, '../releases/expected-assets.sh'), version], { encoding: 'utf8' });
    const rows = inventory.split('\n').filter(line => line.includes('sbom'));
    assert.deepEqual(rows, version === '13.30' ? [] : ['sbom cyclonedx wekan-' + version + '-sbom.cdx.json nosums']);
  }
});

test('the local SBOM checksum is checked without expecting a second release asset', async t => {
  const { verifyRecoveryAssets } = await import('../releases/verify-recovery-assets.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'recovery-sbom-'));
  t.after(() => rm(dir, { recursive: true }));
  const name = 'wekan-13.67-sbom.cdx.json';
  const file = join(dir, name);
  const data = '{"bomFormat":"CycloneDX"}';
  const hash = createHash('sha256').update(data).digest('hex');
  await writeFile(file, data);
  await writeFile(file + '.sha256sum', hash + '  ' + name + '\n');
  const assets = [];
  const verify = () => verifyRecoveryAssets('v13.67', [file],
    async () => Response.json({ tag_name: 'v13.67', draft: false, assets }));
  assert.deepEqual(await verify(), ['Missing: ' + name]);
  assets.push({ name, state: 'uploaded', digest: 'sha256:' + hash });
  assert.deepEqual(await verify(), []);
  await writeFile(file, 'changed');
  await assert.rejects(verify(), /Invalid checksum/);
});

test('SBOM recovery leaves existing files alone and stops on inventory errors', () => {
  const { spawnSync } = require('node:child_process');
  const root = join(__dirname, '..');
  const workflow = require('node:fs').readFileSync(join(root, '.github/workflows/release-all-missing.yml'), 'utf8');
  const job = workflow.split('\n  sbom:\n')[1].split('\n  # The extra architectures')[0];
  assert.match(job, /needs\.plan\.outputs\.sbom == '\["cyclonedx"\]'/);
  assert.match(job, /ref: refs\/tags\/v\$\{\{ needs\.plan\.outputs\.version \}\}/);
  assert.match(job, /node \.\.\/\.\.\/releases\/production-sbom\.mjs/);
  const attach = job.split('      - name: Attach only if')[1].split('        run: |')[1];
  assert.doesNotMatch(attach, /--clobber/);
  const run = state => spawnSync('bash', ['-s'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, VERSION: '13.67', GITHUB_REPOSITORY: 'example/test', state },
    input: `
      gh() {
        case "$1 $2" in
          "release view")
            case "$state" in
              present) echo wekan-13.67-sbom.cdx.json ;;
              absent) echo other.zip ;;
              failed) echo "release not found" >&2; return 1 ;;
            esac ;;
          "release upload") echo "$*" ;;
          *) return 2 ;;
        esac
      }
      ${attach}
    `,
  });
  const present = run('present');
  assert.equal(present.status, 0, present.stderr);
  assert.equal(present.stdout, '');
  const missing = run('absent');
  assert.equal(missing.status, 0, missing.stderr);
  assert.equal(missing.stdout.trim(), 'release upload v13.67 .tools/sbom-tag/wekan-13.67-sbom.cdx.json --repo example/test');
  const failed = run('failed');
  assert.notEqual(failed.status, 0);
  assert.equal(failed.stdout, '');
});
