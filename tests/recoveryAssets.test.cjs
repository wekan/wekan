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
