'use strict';
// releases/sec/download_github_security.py against a stand-in `gh`: every
// repository of the organization into .../<org>/<repo>/<datetime>/<kind>/, the
// pages of a paginated answer read as one list, an alert a file, the secret a
// secret scanning alert carries redacted unless asked for, a kind GitHub does
// not answer recorded with its reason, and archived repositories and forks
// skipped. Negative: a name that is not a GitHub name never becomes a path,
// and without gh, or signed out, nothing is written.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const script = path.join(root, 'releases', 'sec', 'download_github_security.py');
const wrapper = path.join(root, 'releases', 'sec', 'download-github-security.sh');
const python = (() => {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, 'python3');
    if (dir && fs.existsSync(p)) return p;
  }
  return null;
})();

// The stand-in gh: `gh auth status` answers by FAKE_GH_AUTH, `gh api ... PATH`
// with the fixture for PATH; a page split in two shows --paginate's output.
const FAKE_GH = `#!${process.execPath}
const args = process.argv.slice(2);
if (args[0] === 'auth') { process.exit(process.env.FAKE_GH_AUTH === 'out' ? 1 : 0); }
if (args[0] === 'run' && args[1] === 'view') {
  if (process.env.FAKE_GH_RUNVIEW === 'fail') { process.stderr.write('run view failed (HTTP 403)\\n'); process.exit(1); }
  if (args.includes('9003') && !args.includes('--log')) process.exit(0);
  process.stdout.write('from run view\\nError: 3 tests failed\\n'); process.exit(0);
}
const p = args[args.length - 1];
const out = s => process.stdout.write(s);
if (p.startsWith('/orgs/acme/security-advisories')) {
  out(JSON.stringify([{ ghsa_id: 'GHSA-aaaa-bbbb-cccc', state: 'triage', severity: 'medium', summary: 'A report', repository: { full_name: 'acme/app' } },
    { ghsa_id: 'GHSA-dddd-eeee-ffff', state: 'published', severity: 'high', cve_id: 'CVE-2026-1', summary: 'Published | one', html_url: 'https://github.com/acme/app/security/advisories/GHSA-dddd-eeee-ffff' }]));
} else if (p === '/advisories/GHSA-dddd-eeee-ffff') {
  out(JSON.stringify({ ghsa_id: 'GHSA-dddd-eeee-ffff', type: 'reviewed', cve_id: 'CVE-2026-1' }));
} else if (p.startsWith('/advisories/')) {
  process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1);
} else if (p.startsWith('/repos/acme/app/dependency-graph/sbom')) {
  out(JSON.stringify({ sbom: { packages: [
    { name: 'npm:lodash', externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:npm/lodash@4.17.20' }] },
    { name: 'npm:@scope/pkg', externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:npm/%40scope/pkg@1.0.0' }] },
    { name: 'go:x', externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:golang/golang.org/x/net@0.1.0' }] },
    { name: 'odd', externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:unknowntype/thing@1' }] }] } }));
} else if (p.startsWith('/advisories?')) {
  const q = new URLSearchParams(p.slice(p.indexOf('?') + 1));
  require('fs').appendFileSync(process.env.FAKE_GH_QUERIES || '/dev/null', q.get('ecosystem') + ' ' + q.get('affects') + '\\n');
  if (q.get('ecosystem') === 'npm') {
    out(JSON.stringify([{ ghsa_id: 'GHSA-1111-2222-3333', severity: 'high', cve_id: 'CVE-2020-8203', summary: 'Prototype pollution in lodash',
      html_url: 'https://github.com/advisories/GHSA-1111-2222-3333', vulnerabilities: [{ package: { ecosystem: 'npm', name: 'lodash' } }] },
      { ghsa_id: 'GHSA-4444-5555-6666', severity: 'low', summary: 'Withdrawn', withdrawn_at: '2026-01-01', vulnerabilities: [] }]));
  } else { out('[]'); }
} else if (p.startsWith('/orgs/Secretchronicles/repos')) {
  out(JSON.stringify([{ name: 'TSC', archived: false, fork: true },
    { name: 'another-fork', archived: false, fork: true }]));
} else if (p.startsWith('/repos/Secretchronicles/TSC/')) {
  out('[]');
} else if (p.startsWith('/orgs/acme/repos')) {
  out(JSON.stringify([{ name: 'app', archived: false, fork: false }, { name: 'old', archived: true, fork: false }]));
  out(JSON.stringify([{ name: 'tools', archived: false, fork: false }, { name: 'forked', archived: false, fork: true }]));
} else if (p.startsWith('/repos/acme/app/dependabot/alerts')) {
  out(JSON.stringify([{ number: 1, state: 'open', html_url: 'https://github.com/acme/app/security/dependabot/1',
    security_advisory: { severity: 'high', summary: 'Prototype pollution' },
    dependency: { package: { name: 'lodash' }, manifest_path: 'package-lock.json' } }]));
  out(JSON.stringify([{ number: 2, state: 'fixed', security_advisory: { severity: 'low', summary: 'Old' }, dependency: {} }]));
} else if (p.startsWith('/repos/acme/app/code-scanning/alerts/7/instances')) {
  out(JSON.stringify([{ ref: 'refs/heads/main', location: { path: 'a.js', start_line: 3 } }]));
} else if (p.startsWith('/repos/acme/app/code-scanning/alerts')) {
  out(JSON.stringify([{ number: 7, state: 'open', html_url: 'https://github.com/acme/app/security/code-scanning/7',
    rule: { id: 'js/sql-injection', description: 'SQL injection', security_severity_level: 'critical' },
    most_recent_instance: { location: { path: 'a.js', start_line: 3 } } }]));
} else if (p.startsWith('/repos/acme/app/secret-scanning/alerts')) {
  out(JSON.stringify([{ number: 3, state: 'open', secret_type: 'github_pat', secret_type_display_name: 'GitHub Token',
    secret: 'ghp_SHOULDNOTBEWRITTEN0123456789' }]));
} else if (p.startsWith('/repos/acme/app/security-advisories')) {
  out(JSON.stringify([{ ghsa_id: 'GHSA-aaaa-bbbb-cccc', state: 'triage', severity: 'medium', summary: 'A report' }]));
} else if (p.startsWith('/repos/acme/app/check-runs/9001/annotations')) {
  out(JSON.stringify([{ annotation_level: 'failure', message: 'Dependency graph is disabled.' }]));
} else if (p.startsWith('/repos/acme/app/check-runs/9003/annotations')) {
  process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1);
} else if (p.includes('/jobs?per_page=100')) {
  console.error('HTTP 502'); process.exit(1);
} else if (p.startsWith('/repos/acme/app/actions/runs/503/jobs')) {
  out(JSON.stringify({ jobs: [
    { id: 9003, name: 'Image build', conclusion: 'cancelled', steps: [] },
    { id: 9004, name: 'Publish', conclusion: null, status: 'queued', steps: [] },
  ] }));
} else if (p.startsWith('/repos/acme/app/actions/runs/501/jobs')) {
  out(JSON.stringify({ total_count: 4, jobs: [
    { id: 9005, name: 'Bun runtime bundles', conclusion: 'skipped', steps: [] },
    { id: 9001, name: 'Build arm64', conclusion: 'failure', steps: [{ name: 'Checkout', conclusion: 'success' }, { name: 'npm test', conclusion: 'failure' }] },
    { id: 9002, name: 'Lint', conclusion: 'success', steps: [] },
    { id: 9003, name: 'macOS', conclusion: 'cancelled', steps: [{ name: 'Go tests', conclusion: 'cancelled' }] }] }));
} else if (['9001', '9003'].some(id => p.startsWith('/repos/acme/app/actions/jobs/' + id + '/logs')) && process.env.FAKE_GH_LOGS === 'redirect') {
  process.stderr.write('gh: Found (HTTP 302)\\n'); process.exit(1);
} else if (p.startsWith('/repos/acme/app/actions/jobs/9001/logs')) {
  if (!args.includes('--allow-escape-sequences')) {
    process.stderr.write('the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway');
    process.exit(1);
  }
  out(Array.from({ length: 300 }, (_, i) => 'line ' + i).join('\\n') + '\\n\\x1b[31mError: 3 tests failed\\x1b[0m\\x07\\n');
} else if (p.startsWith('/repos/acme/app/actions/jobs/9003/logs')) {
  out('The operation was canceled.');
} else if (p.startsWith('/repos/acme/app/actions/jobs/')) {
  process.stderr.write('a job that did not fail was asked for: ' + p + '\\n'); process.exit(4);
} else if (p.startsWith('/repos/acme/app/actions/runs')) {
  out(JSON.stringify({ total_count: 4, workflow_runs: [
    { id: 503, workflow_id: 2, name: 'Docker', status: 'in_progress', conclusion: null, head_branch: 'main', html_url: 'https://github.com/acme/app/actions/runs/503' },
    { id: 502, workflow_id: 2, name: 'Docker', status: 'completed', conclusion: 'success', head_branch: 'main', html_url: 'https://github.com/acme/app/actions/runs/502' },
    { id: 501, workflow_id: 1, name: 'Release ../All', status: 'completed', conclusion: 'failure', head_branch: 'main', head_sha: 'abcdef1234567', html_url: 'https://github.com/acme/app/actions/runs/501' },
    { id: 400, workflow_id: 1, name: 'Release ../All', status: 'completed', conclusion: 'failure', head_branch: 'main' }] }));
} else if (p.startsWith('/repos/acme/tools/')) {
  process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1);
} else {
  process.stderr.write('unexpected ' + p + '\\n'); process.exit(3);
}
`;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secdl-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  return { dir, bin, out: path.join(dir, 'out') };
}

function run(env, args, { bin }) {
  return spawnSync(python, ['-I', script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PATH: [bin, path.dirname(python)].join(path.delimiter), ...env },
  });
}

const runDir = (out, repo) => {
  const base = path.join(out, 'acme', repo);
  const stamps = fs.readdirSync(base);
  assert.equal(stamps.length, 1, repo);
  assert.match(stamps[0], /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/);
  return path.join(base, stamps[0]);
};

test('the organization report includes the maintained Secretchronicles game fork', { skip: !python }, () => {
  const t = setup();
  try {
    const result = run({}, ['Secretchronicles', '--out', t.out, '--no-advisories'], t);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(path.join(t.out, 'Secretchronicles')), ['TSC']);
    const dir = path.join(t.out, 'Secretchronicles', 'TSC');
    assert.ok(fs.existsSync(path.join(dir, fs.readdirSync(dir)[0], 'builds', 'runs.json')));
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('every repository, each kind in its directory, an alert a file, the summary', { skip: !python }, () => {
  const t = setup();
  try {
    const r = run({}, ['acme', '--out', t.out], t);
    assert.equal(r.status, 0, r.stderr);
    // _organization holds the organization-wide advisory list; it can never be
    // a repository's name, which starts with a letter or digit.
    assert.deepEqual(fs.readdirSync(path.join(t.out, 'acme')).filter(d => d !== '_organization').sort(), ['app', 'tools'], 'archived and forks skipped');
    const app = runDir(t.out, 'app');
    for (const kind of ['dependabot', 'code-scanning', 'secret-scanning', 'security-advisories']) {
      assert.ok(fs.existsSync(path.join(app, kind, 'alerts.json')), kind);
    }
    // Both pages of the paginated answer.
    assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'dependabot', 'alerts.json'), 'utf8')).length, 2);
    assert.ok(fs.existsSync(path.join(app, 'dependabot', 'alert-1.json')));
    assert.ok(fs.existsSync(path.join(app, 'dependabot', 'alert-2.json')));
    assert.ok(fs.existsSync(path.join(app, 'code-scanning', 'alert-7.instances.json')), 'an open alert\'s instances');
    assert.ok(fs.existsSync(path.join(app, 'security-advisories', 'advisory-GHSA-aaaa-bbbb-cccc.json')));
    const summary = fs.readFileSync(path.join(app, 'SUMMARY.md'), 'utf8');
    assert.match(summary, /lodash: Prototype pollution/);
    assert.match(summary, /js\/sql-injection: SQL injection \| a\.js:3/);
    assert.doesNotMatch(summary, /Old/, 'a fixed alert is not listed as open');
    // A kind GitHub does not answer: its reason, and the run went on.
    const tools = runDir(t.out, 'tools');
    assert.match(fs.readFileSync(path.join(tools, 'dependabot', 'status.txt'), 'utf8'), /HTTP 404/);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('builds: the newest run of each workflow, and the failed jobs\' logs of those that failed', { skip: !python }, () => {
  const t = setup();
  try {
    assert.equal(run({}, ['acme', '--out', t.out], t).status, 0);
    const app = runDir(t.out, 'app');
    assert.equal(JSON.parse(fs.readFileSync(path.join(app, 'builds', 'runs.json'), 'utf8')).length, 4);
    // The workflow name is a directory name, never a path: '../' is gone.
    const runPath = path.join(app, 'builds', 'Release-All', 'run-501');
    const log = fs.readFileSync(path.join(runPath, 'job-9001-Build-arm64.log'), 'utf8');
    assert.match(log, /Error: 3 tests failed/);
    const tail = fs.readFileSync(path.join(runPath, 'job-9001-Build-arm64.tail.txt'), 'utf8').trim().split('\n');
    assert.doesNotMatch(log, /[\x1b\x07]|\[31m/);
    assert.equal(tail.at(-1), 'Error: 3 tests failed');
    assert.equal(tail.length, 200, 'the last 200 lines');
    assert.match(tail[tail.length - 1], /3 tests failed/);
    // Negative: only failed jobs' logs (the fake gh exits on any other), an
    // older run of the same workflow and a successful workflow get none.
    assert.ok(!fs.existsSync(path.join(app, 'builds', 'Release-All', 'run-400')));
    const dockerRun = path.join(app, 'builds', 'Docker', 'run-503');
    assert.ok(fs.existsSync(path.join(dockerRun, 'job-9003-Image-build.log')));
    assert.ok(!fs.existsSync(path.join(dockerRun, 'job-9004-Publish.log')));
    assert.ok(!fs.existsSync(path.join(app, 'builds', 'Docker', 'run-502')));
    assert.ok(!fs.existsSync(path.join(runPath, 'job-9002-Lint.log')));
    const summary = fs.readFileSync(path.join(app, 'SUMMARY.md'), 'utf8');
    assert.match(summary, /## Builds/);
    assert.match(summary, /\| Release \.\.\/All \| main \| failure \| Build arm64 \(npm test\); macOS \[cancelled\] \(Go tests\) \| builds\/Release-All\/run-501\/job-9001-Build-arm64\.log builds\/Release-All\/run-501\/job-9003-macOS\.log \| https:\/\/github\.com\/acme\/app\/actions\/runs\/501 \|/);
    assert.match(summary, /Skipped in Release .*Bun runtime bundles/);
    assert.ok(!fs.readdirSync(runPath).some(file => file.startsWith('job-9005-')));
    assert.match(summary, /\| Docker \| main \| in progress \| Image build \[cancelled\]/);
    assert.doesNotMatch(summary, /\| Docker \| main \| success \|/);
    // A repository whose Actions GitHub does not answer: its reason.
    assert.match(fs.readFileSync(path.join(runDir(t.out, 'tools'), 'builds', 'status.txt'), 'utf8'), /HTTP 404/);
    // The log endpoint refused: read through `gh run view`; both refused: why.
    const viaRun = path.join(t.dir, 'viarun');
    assert.equal(run({ FAKE_GH_LOGS: 'redirect' }, ['acme', '--repo', 'app', '--out', viaRun], t).status, 0);
    assert.match(fs.readFileSync(path.join(runDir(viaRun, 'app'), 'builds', 'Release-All', 'run-501', 'job-9001-Build-arm64.log'), 'utf8'), /from run view/);
    assert.match(fs.readFileSync(path.join(runDir(viaRun, 'app'), 'builds', 'Release-All', 'run-501', 'job-9003-macOS.log'), 'utf8'), /from run view/);
    const neither = path.join(t.dir, 'neither');
    assert.equal(run({ FAKE_GH_LOGS: 'redirect', FAKE_GH_RUNVIEW: 'fail' }, ['acme', '--repo', 'app', '--out', neither], t).status, 0);
    const errorFile = path.join(runDir(neither, 'app'), 'builds', 'Release-All', 'run-501', 'job-9001-Build-arm64.log-error.txt');
    assert.match(fs.readFileSync(errorFile, 'utf8'), /HTTP 302.*run view failed/s);
    assert.match(fs.readFileSync(errorFile, 'utf8'), /GitHub check annotation:\s+Dependency graph is disabled/);
    const cancelledError = path.join(path.dirname(errorFile), 'job-9003-macOS.log-error.txt');
    assert.match(fs.readFileSync(cancelledError, 'utf8'), /Check annotations were not downloaded:.*HTTP 404/);
    assert.match(fs.readFileSync(path.join(runDir(neither, 'app'), 'SUMMARY.md'), 'utf8'), /log not available \(302\)/);
    // --builds 0: no builds at all.
    const none = path.join(t.dir, 'none');
    assert.equal(run({}, ['acme', '--repo', 'app', '--out', none, '--builds', '0'], t).status, 0);
    assert.ok(!fs.existsSync(path.join(runDir(none, 'app'), 'builds')));
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('a secret is redacted unless asked for', { skip: !python }, () => {
  const t = setup();
  try {
    assert.equal(run({}, ['acme', '--repo', 'app', '--out', t.out], t).status, 0);
    const app = runDir(t.out, 'app');
    for (const f of ['alerts.json', 'alert-3.json']) {
      const text = fs.readFileSync(path.join(app, 'secret-scanning', f), 'utf8');
      assert.doesNotMatch(text, /ghp_SHOULDNOTBEWRITTEN/, f);
      assert.match(text, /REDACTED/, f);
    }
    // Nowhere else in the download either.
    const all = [];
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? walk(path.join(d, e.name)) : all.push(fs.readFileSync(path.join(d, e.name), 'utf8'))));
    walk(app);
    assert.ok(all.every(s => !s.includes('ghp_SHOULDNOTBEWRITTEN')));
    const kept = path.join(t.dir, 'kept');
    assert.equal(run({}, ['acme', '--repo', 'app', '--out', kept, '--include-secret-values'], t).status, 0);
    assert.match(fs.readFileSync(path.join(runDir(kept, 'app'), 'secret-scanning', 'alert-3.json'), 'utf8'), /ghp_SHOULDNOTBEWRITTEN/);
    // Kept secrets are readable by their owner only (CWE-312), and the redacted
    // download keeps the ordinary mode.
    if (process.platform !== 'win32') {
      for (const f of ['alerts.json', 'alert-3.json']) {
        assert.equal(fs.statSync(path.join(runDir(kept, 'app'), 'secret-scanning', f)).mode & 0o777, 0o600, f);
        assert.notEqual(fs.statSync(path.join(app, 'secret-scanning', f)).mode & 0o077, 0, f + ' redacted');
      }
    }
    // SUMMARY.md, which is never redacted, carries no field of a secret
    // scanning alert - not the secret, and not its type either (CodeQL
    // py/clear-text-storage-sensitive-data, code scanning alert #604).
    for (const dir of [app, runDir(kept, 'app')]) {
      const summary = fs.readFileSync(path.join(dir, 'SUMMARY.md'), 'utf8');
      assert.match(summary, /\| secret-scanning \| 3 \|  \| Secret scanning alert - details in secret-scanning\/ \|/);
      assert.doesNotMatch(summary, /ghp_SHOULDNOTBEWRITTEN|GitHub Token|github_pat/);
    }
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('negative: no secret scanning field is written to SUMMARY.md, anywhere', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'releases/sec/download_github_security.py'), 'utf8');
  const branch = src.slice(src.indexOf('if kind == "secret-scanning":\n        #'), src.indexOf('return alert.get("severity"'));
  assert.ok(branch.length > 0, 'the secret scanning branch of describe()');
  const code = branch.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');
  assert.doesNotMatch(code, /alert\.|alert\[|secret_/, 'describe() reads nothing from a secret scanning alert');
  // Every write of a secret scanning download passes the private flag.
  assert.match(src, /private = kind == "secret-scanning" and include_secrets/);
  assert.equal((src.match(/write_json\(os\.path\.join\(kind_dir, [^)]*\), alerts?, private\)/g) || []).length, 2);
});

test('negative: a name that is not a GitHub name, no gh, or gh signed out, writes nothing', { skip: !python }, () => {
  const t = setup();
  try {
    for (const bad of [['../etc'], ['acme', '--repo', '../../x'], ['acme/x'], ['a b'], ['..']]) {
      const r = run({}, [...bad, '--out', t.out], t);
      assert.notEqual(r.status, 0, bad.join(' '));
      assert.ok(!fs.existsSync(t.out), `nothing written for ${bad.join(' ')}`);
    }
    const signedOut = run({ FAKE_GH_AUTH: 'out' }, ['acme', '--out', t.out], t);
    assert.equal(signedOut.status, 2);
    assert.match(signedOut.stderr, /gh auth login/);
    const noGh = spawnSync(python, ['-I', script, 'acme', '--out', t.out],
      { encoding: 'utf8', env: { ...process.env, PATH: path.join(t.dir, 'empty') } });
    assert.equal(noGh.status, 2);
    assert.match(noGh.stderr, /not installed/);
    assert.ok(!fs.existsSync(t.out));
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('the wrapper runs the script isolated, and the downloads stay out of git', () => {
  const sh = fs.readFileSync(wrapper, 'utf8');
  assert.match(sh, /exec python3 -I "\$here\/download_github_security\.py" "\$@"/);
  assert.ok(fs.statSync(wrapper).mode & 0o111, 'the wrapper is executable');
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/?\.tools\/?$/m);
  assert.match(fs.readFileSync(script, 'utf8'), /DEFAULT_OUT = os\.path\.join\(ROOT, "\.tools", "log", "sec"\)/);
});

test('advisories: the Advisory Database entry of each GHSA, the dependency advisories and the organization list', { skip: !python }, () => {
  const t = setup();
  const queries = path.join(t.dir, 'queries.txt');
  try {
    const r = run({ FAKE_GH_QUERIES: queries }, ['acme', '--repo', 'app', '--out', t.out, '--builds', '0'], t);
    assert.equal(r.status, 0, r.stderr);
    const app = runDir(t.out, 'app');
    // Advisory Database: the one GitHub has, and the one it does not.
    const index = JSON.parse(fs.readFileSync(path.join(app, 'advisory-database', 'index.json'), 'utf8'));
    assert.deepEqual(index.map(x => [x.ghsa, x.database]), [['GHSA-aaaa-bbbb-cccc', 'not in the database']]);
    // Dependency advisories: npm and Go asked by name@version, the scope decoded,
    // an ecosystem the database does not have skipped, a withdrawn one left out.
    const asked = fs.readFileSync(queries, 'utf8').trim().split('\n').sort();
    assert.deepEqual(asked, ['go golang.org/x/net@0.1.0', 'npm @scope/pkg@1.0.0,lodash@4.17.20']);
    const deps = JSON.parse(fs.readFileSync(path.join(app, 'dependency-advisories', 'advisories.json'), 'utf8'));
    assert.deepEqual(deps.map(d => d.ghsa_id), ['GHSA-1111-2222-3333']);
    assert.ok(fs.existsSync(path.join(app, 'dependency-advisories', 'sbom.json')));
    const summary = fs.readFileSync(path.join(app, 'SUMMARY.md'), 'utf8');
    assert.match(summary, /## Advisory Database/);
    assert.match(summary, /\| GHSA-1111-2222-3333 \| high \| CVE-2020-8203 \| lodash \|/);
    // The organization's list, once per run, its table cell escaped.
    const orgBase = path.join(t.out, 'acme', '_organization');
    const orgRun = path.join(orgBase, fs.readdirSync(orgBase)[0]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(orgRun, 'security-advisories.json'), 'utf8')).length, 2);
    assert.match(fs.readFileSync(path.join(orgRun, 'SUMMARY.md'), 'utf8'), /GHSA-dddd-eeee-ffff \| acme\/app \| published \| high \| CVE-2026-1 \| Published \\\| one/);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('negative: --no-advisories asks the Advisory Database nothing, and a GHSA id that is not one names no file', { skip: !python }, () => {
  const t = setup();
  const queries = path.join(t.dir, 'queries.txt');
  try {
    const r = run({ FAKE_GH_QUERIES: queries }, ['acme', '--repo', 'app', '--out', t.out, '--builds', '0', '--no-advisories'], t);
    assert.equal(r.status, 0, r.stderr);
    const app = runDir(t.out, 'app');
    assert.ok(!fs.existsSync(path.join(app, 'advisory-database')));
    assert.ok(!fs.existsSync(path.join(app, 'dependency-advisories')));
    assert.ok(!fs.existsSync(path.join(t.out, 'acme', '_organization')));
    assert.ok(!fs.existsSync(queries));
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
  const src = fs.readFileSync(script, 'utf8');
  assert.match(src, /if not GHSA\.match\(ghsa\):\n\s+continue/, 'only a real GHSA id reaches /advisories/<id> or a file name');
});
