#!/usr/bin/env python3
"""Release gate: reviewed source plus known reporting implementations in artifacts.

A binary signature scan is a regression check, not proof of arbitrary program
behavior. Pair it with source review, locked dependencies and runtime tests.
"""
import argparse
from functools import lru_cache
import hashlib
import json
import mmap
import posixpath
import subprocess
from pathlib import Path
import sys
import zipfile

COMMON = (
    'mongosh-telemetry.mongodb.com', 'beacon.ferretdb.com', 'activity.meteor.com',
    'api.segment.io/v1/', 'api.segment.io/v1', 'api.mixpanel.com/track',
    'api.amplitude.com/2/httpapi', 'us.i.posthog.com', 'eu.i.posthog.com',
)
MONGOSH = (
    'Sending telemetry event', 'Persisted telemetry throttle state',
    'ThrottledAnalytics', 'KNOWN_AGENT_ENV_VARS', 'MONGOSH_TELEMETRY_ENDPOINT',
    '@mongodb-js/native-machine-id', '@mongodb-js/device-id', 'emitApiCallTelemetry',
)
CLOUD = (
    'azsdk-go-%s/%s',
    'github.com/Azure/azure-sdk-for-go/sdk/azcore/runtime.formatTelemetry',
    'github.com/aws/aws-sdk-go-v2/aws/middleware.addSDKMetadata',
    'github.com/aws/aws-sdk-go-v2/aws/middleware.buildFeatureMetrics',
)
NATIVE_CLOUD = ('x-client-sku', 'x-client-SKU', 'x-client-ver', 'x-client-Ver',
                'x-client-os', 'x-client-cpu')
# mongo-tools is all eight as one program (releases/fetch-mongo-tools.sh).
TOOLS = {'bsondump', 'mongodump', 'mongoexport', 'mongofiles', 'mongoimport',
         'mongorestore', 'mongostat', 'mongotop', 'mongo-tools'}
FERRET = (
    'internal/util/telemetry.(*Reporter).report',
    'internal/util/telemetry.(*Reporter).send',
)
TEXT = {'.js', '.mjs', '.cjs', '.json', '.html', '.wasm', '.node', '.go', '.ts', '.tsx', '.jsx'}


@lru_cache(maxsize=1)
def known_bad_hashes():
    hashes = set()
    script = Path(__file__).resolve()
    candidates = [script.with_name('risk-baseline.json')]
    # Docker copies this script to /tmp; it has only two parent directories.
    # Retain the nested build/ferretdb checkout fallback when that parent exists.
    if len(script.parents) > 2:
        candidates.append(script.parents[2] / 'releases/risk-baseline.json')
    for policy_path in candidates:
        if policy_path.is_file():
            hashes.update(json.loads(policy_path.read_text(encoding='utf-8')).get('denyHashes', []))
    return hashes


def scan_file(path, kind):
    path = Path(path)
    if not path.is_file() or path.stat().st_size == 0:
        raise ValueError('Missing or empty artifact: ' + str(path))
    signatures = COMMON
    if kind in ('wekan', 'mongosh'):
        signatures += MONGOSH
    if kind in ('wekan', 'mongo-tools'):
        signatures += CLOUD
    if kind == 'mongo-tools':
        signatures += NATIVE_CLOUD
    if kind in ('wekan', 'ferretdb'):
        signatures += FERRET
    deny_hashes = known_bad_hashes()
    with path.open('rb') as stream:
        with mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
            if hashlib.sha256(data).hexdigest() in deny_hashes:
                raise ValueError('Known telemetry/security artifact hash: ' + str(path))
            found = [value for value in signatures if data.find(value.encode()) >= 0]
    if found:
        raise ValueError('Telemetry implementation remains in ' + str(path) + ': ' + ', '.join(found))


def scan_bundle(root):
    root = Path(root).resolve()
    aot = (root / 'bunaot').is_file() and (root / 'index.mjs').is_file()
    if not ((root / 'main.js').is_file() or aot) or not (root / 'programs/server').is_dir():
        raise ValueError('Not a complete WeKan bundle: ' + str(root))
    state = root / 'state.json'
    if state.is_symlink():
        raise ValueError('FerretDB instance state must not be a symlink in the release bundle: ' + str(state))
    if state.exists():
        if not state.is_file():
            raise ValueError('FerretDB instance state is not a regular file: ' + str(state))
        try:
            state_data = json.loads(state.read_text(encoding='utf-8'))
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            raise ValueError('Invalid FerretDB instance state in the release bundle: ' + str(state)) from error
        if not isinstance(state_data, dict) or state_data.get('uuid'):
            raise ValueError('FerretDB instance state must not be shipped in the release bundle: ' + str(state))
    count = 0
    for path in root.rglob('*'):
        if path.is_symlink():
            target = path.resolve()
            if not target.is_relative_to(root):
                raise ValueError('Bundle symlink escapes audited tree: ' + str(path))
            continue  # its target is scanned at its real path
        if not path.is_file() or path.stat().st_size == 0:
            continue
        # Scan every shipped file, including minified code and native executables.
        kind = 'mongo-tools' if path.name.removesuffix('.exe') in TOOLS else 'wekan'
        scan_file(path, kind)
        count += 1
    print('Telemetry artifact audit passed: %s files in %s' % (count, root))



def scan_archive(path, required_members=()):
    # Stream members without extraction, including the Windows virtual bundle.
    signatures = COMMON + MONGOSH + CLOUD + FERRET
    overlap = max(map(len, signatures))
    path = Path(path)
    with zipfile.ZipFile(path) as archive:
        prefix = path.stem + '/' if path.stem + '/bundle/main.js' in archive.namelist() else ''
        names = [name.removeprefix(prefix) for name in archive.namelist()]
        if 'bundle/main.js' not in names or not any(n.startswith('bundle/programs/server/') for n in names):
            raise ValueError('Not a complete WeKan bundle archive: ' + str(path))
        if any(posixpath.normpath(name.replace('\\', '/')).lstrip('/') == 'bundle/state.json'
               for name in names):
            raise ValueError('FerretDB instance state must not be shipped in the release archive: ' + str(path))
        for name in required_members:
            entries = [member for member in archive.infolist() if member.filename == prefix + name]
            if len(entries) != 1 or entries[0].file_size == 0:
                raise ValueError(f'{path} must contain exactly one non-empty {name}')
        for member in archive.infolist():
            if member.is_dir():
                continue
            member_signatures = signatures
            if Path(member.filename).name.removesuffix('.exe') in TOOLS:
                member_signatures += NATIVE_CLOUD
            with archive.open(member) as stream:
                tail = b''
                while True:
                    chunk = stream.read(1024 * 1024)
                    if not chunk:
                        break
                    data = tail + chunk
                    found = [v for v in member_signatures if v.encode() in data]
                    if found:
                        raise ValueError('Telemetry implementation remains in %s!%s: %s' %
                                         (path, member.filename, ', '.join(found)))
                    tail = data[-overlap:]
    print('Telemetry archive audit passed: ' + str(path))


def snapshot(root, policy):
    root = Path(root).resolve()
    paths = set()
    for name in policy['roots']:
        directory = root / name
        if not directory.is_dir():
            raise ValueError('Missing source directory: ' + str(directory))
        for path in directory.rglob('*'):
            relative = path.relative_to(root).as_posix()
            if any(part in policy.get('excludeDirectoryNames', []) for part in path.relative_to(root).parts):
                continue
            if any(relative == x or relative.startswith(x + '/') for x in policy.get('exclude', [])):
                continue
            if path.is_symlink():
                if not path.resolve().is_relative_to(root) or not path.resolve().is_file():
                    raise ValueError('Source symlink escapes audited files: ' + relative)
            if path.is_file():
                paths.add(path)
    for name in policy['files']:
        path = root / name
        if not path.is_file():
            raise ValueError('Missing source input: ' + name)
        paths.add(path)
    for path in root.iterdir():
        if path.suffix in TEXT - {'.json'} and path.is_file():
            paths.add(path)
    files = {}
    for path in sorted(paths):
        relative = path.relative_to(root).as_posix()
        content = path.read_bytes()
        if path.is_symlink():
            content = str(path.readlink()).encode() + b'\0' + content
        if policy.get('normalizeAppVersion') and relative in ('package.json', 'package-lock.json'):
            value = json.loads(content)
            value.pop('version', None)
            value.get('packages', {}).get('', {}).pop('version', None)
            content = json.dumps(value, sort_keys=True).encode()
        if b'\0' not in content:
            content = content.replace(b'\r\n', b'\n')
        files[relative] = hashlib.sha256(content).hexdigest()
    return files


def audit_source(root, manifest):
    actual = snapshot(root, manifest)
    changes = sorted(name for name in set(actual) | set(manifest['reviewed'])
                     if actual.get(name) != manifest['reviewed'].get(name))
    if changes:
        raise ValueError('Source/dependency fingerprints changed: ' + ', '.join(changes[:30]) +
                         (' (and more)' if len(changes) > 30 else '') +
                         '. Advisory only; no approval is required to continue building.')
    print('Telemetry source audit passed: %s reviewed files' % len(actual))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    parser.add_argument('--bundle', type=Path)
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--require-archive-member', action='append', default=[])
    parser.add_argument('--kind', choices=['wekan', 'mongosh', 'mongo-tools', 'ferretdb'])
    parser.add_argument('artifacts', nargs='*', type=Path)
    args = parser.parse_args()
    if args.require_archive_member and not args.archive:
        parser.error('--require-archive-member requires --archive')
    try:
        if args.source:
            try:
                manifest = json.loads(Path(__file__).with_name('telemetry-source.json').read_text(encoding='utf-8'))
                audit_source(args.source, manifest)
            except (ValueError, OSError, KeyError) as error:
                print('::warning::Best-effort source inventory: ' + str(error), file=sys.stderr)
            checker = args.source / 'releases/risk-audit.py'
            if checker.is_file():
                result = subprocess.run([sys.executable, str(checker), '--source', str(args.source)])
                if result.returncode == 1:
                    return 1
            else:
                print('::warning::Optional source indicator checker unavailable.', file=sys.stderr)
        if args.archive:
            scan_archive(args.archive, args.require_archive_member)
        if args.bundle:
            scan_bundle(args.bundle)
        if args.artifacts:
            if not args.kind:
                raise ValueError('--kind is required for artifacts')
            for artifact in args.artifacts:
                scan_file(artifact, args.kind)
                print('Telemetry artifact audit passed: ' + str(artifact))
        if not (args.source or args.bundle or args.archive or args.artifacts):
            raise ValueError('Specify source, bundle or artifacts to audit')
    except (ValueError, OSError, KeyError, zipfile.BadZipFile, RuntimeError) as error:
        print('::error::Telemetry audit failed: ' + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
