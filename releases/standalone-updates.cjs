'use strict';

const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const VERSION_FEED = 'https://wekan.fi/version.txt';
const versionPattern = /^\d+(?:\.\d+){1,2}$/;
const componentNames = { wekan: 'WeKan', ferretdb: 'FerretDB v1', caddy: 'Caddy' };

function bundledRelease(directory = __dirname) {
  try {
    return JSON.parse(fs.readFileSync(path.join(directory, 'launcher-release.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

function installed(directory, data, component) {
  const bundle = bundledRelease(directory);
  const versions = path.join(data, 'upgrades', component);
  const bundledVersion = { wekan: bundle.version, ferretdb: bundle.ferretVersion, caddy: bundle.caddyVersion }[component];
  const base = bundle.target?.startsWith('win') ? '.exe' : '';
  let entries;
  try { entries = fs.readdirSync(versions, { withFileTypes: true }); } catch (error) {
    if (error.code === 'ENOENT') return { version: bundledVersion };
    throw error;
  }
  const latest = entries.filter(entry => entry.isDirectory() && versionPattern.test(entry.name) &&
    (!bundledVersion || compareVersions(entry.name, bundledVersion) > 0))
    .sort((a, b) => compareVersions(b.name, a.name));
  for (const { name: version } of latest) {
    const candidate = path.join(versions, version, component === 'wekan' ? 'bundle' : component + base);
    if (fs.existsSync(candidate)) return { version, path: candidate };
  }
  return { version: bundledVersion };
}

function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) - (right[i] || 0);
  }
  return 0;
}

async function request(url, fetcher, { timeout = 30000 } = {}) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'WeKan-Standalone' } });
  if (!response.ok) throw new Error(`The release server returned HTTP ${response.status}.`);
  return response;
}

async function check(directory, data, component, fetcher = fetch) {
  const bundle = bundledRelease(directory);
  if (!bundle.target || !Object.hasOwn(componentNames, component)) throw new Error('This package has no matching update target.');
  const current = installed(directory, data, component).version;
  const repo = { wekan: 'wekan/wekan', ferretdb: 'wekan/FerretDB', caddy: 'caddyserver/caddy' }[component];
  if (!current) throw new Error(`This package has no bundled ${componentNames[component]} version metadata.`);
  let tag;
  if (component === 'wekan') {
    const feed = await (await request(VERSION_FEED, fetcher)).text();
    const version = /^WeKan\s+(\d+(?:\.\d+){1,2})\s*$/m.exec(feed)?.[1];
    if (!version) throw new Error('The WeKan version feed has no release version.');
    if (compareVersions(version, current) <= 0) return { current };
    tag = 'v' + version;
  }
  const api = `https://api.github.com/repos/${repo}/releases/${tag ? 'tags/' + tag : 'latest'}`;
  const release = await (await request(api, fetcher)).json();
  const version = String(release.tag_name || '').replace(/^v/, '');
  if (!versionPattern.test(version) || release.draft || release.prerelease ||
      component === 'ferretdb' && !version.startsWith('1.') || tag && tag !== release.tag_name) {
    throw new Error('GitHub did not return a compatible stable release.');
  }
  if (compareVersions(version, current) <= 0) return { current };
  const windows = bundle.target.startsWith('win');
  const filename = {
    wekan: `wekan-${version}-${bundle.target}.zip`,
    ferretdb: `ferretdb-${bundle.ferretTarget}${windows ? '.exe' : ''}`,
    caddy: `caddy_${version}_${bundle.caddyFlavor}.${windows ? 'zip' : 'tar.gz'}`,
  }[component];
  const asset = release.assets?.find(item => item.name === filename);
  if (!asset) throw new Error(`${componentNames[component]} ${version} has no matching asset for ${bundle.target}.`);
  const prefix = `https://github.com/${repo}/releases/download/v${version}/`;
  const checksumName = component === 'caddy' ? `caddy_${version}_checksums.txt` : filename + '.sha256sum';
  const checksum = release.assets.find(item => item.name === checksumName);
  let digest = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest || '')?.[1];
  if (!digest && checksum) {
    const sums = await (await request(prefix + checksumName, fetcher)).text();
    for (const line of sums.split(/\r?\n/)) {
      const match = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line.trim());
      if (match?.[2] === filename) digest = match[1];
    }
  }
  if (!digest) throw new Error(`${filename} has no verified SHA-256 entry.`);
  return { current, version, url: prefix + filename, filename, digest: digest.toLowerCase(), size: asset.size };
}

async function stage(directory, data, component, fetcher = fetch) {
  const update = await check(directory, data, component, fetcher);
  if (!update.version) return update;
  const versions = path.join(data, 'upgrades', component);
  fs.mkdirSync(versions, { recursive: true, mode: 0o700 });
  const scratch = fs.mkdtempSync(path.join(versions, '.download-'));
  const archive = path.join(scratch, update.filename);
  const staged = path.join(scratch, 'ready');
  try {
    fs.mkdirSync(staged);
    const response = await request(update.url, fetcher, { timeout: 15 * 60 * 1000 });
    const hash = createHash('sha256');
    let bytes = 0;
    const verify = new Transform({
      transform(chunk, _encoding, callback) {
        bytes += chunk.length;
        if (update.size && bytes > update.size) return callback(new Error('The download exceeds its published size.'));
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    await pipeline(response.body, verify, fs.createWriteStream(archive, { flags: 'wx', mode: 0o600 }));
    if (hash.digest('hex') !== update.digest) throw new Error('SHA-256 mismatch. The current version was kept.');
    const windows = bundledRelease(directory).target.startsWith('win');
    if (component === 'ferretdb') {
      fs.renameSync(archive, path.join(staged, windows ? 'ferretdb.exe' : 'ferretdb'));
    } else {
      const target = windows ? 'caddy.exe' : 'caddy';
      const zip = archive.endsWith('.zip');
      if (zip && process.platform !== 'win32') {
        execFileSync('unzip', ['-q', archive, ...(component === 'caddy' ? [target] : []), '-d', staged]);
      } else {
        execFileSync('tar', ['-xf', archive, '-C', staged, ...(component === 'caddy' ? [target] : [])]);
      }
    }
    if (component === 'wekan') {
      const wrapped = path.join(staged, path.basename(archive, '.zip'));
      if (fs.existsSync(path.join(wrapped, 'bundle'))) {
        fs.renameSync(path.join(wrapped, 'bundle'), path.join(staged, 'bundle'));
        const gui = windows ? 'WeKanDesktop.exe' : 'WeKanDesktop';
        if (fs.existsSync(path.join(wrapped, gui))) fs.renameSync(path.join(wrapped, gui), path.join(staged, 'bundle', gui));
      }
    }
    const candidate = component === 'wekan' ?
      path.join(staged, 'bundle', windows ? 'start-wekan.bat' : 'start-wekan.sh') :
      path.join(staged, component + (windows ? '.exe' : ''));
    if (!fs.statSync(candidate).isFile() || !fs.realpathSync(candidate).startsWith(staged + path.sep)) {
      throw new Error('The verified download is missing its expected launcher or binary.');
    }
    fs.chmodSync(candidate, 0o755);
    const destination = path.join(versions, update.version);
    try { fs.renameSync(staged, destination); } catch (error) {
      // A simultaneous update may have already installed this exact release.
      if (!fs.existsSync(destination)) throw error;
    }
    return update;
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

module.exports = { bundledRelease, installed, check, stage, compareVersions, VERSION_FEED, componentNames };
