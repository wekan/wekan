#!/usr/bin/env python3
"""Resolve release inputs once, verify Bun downloads, and package tested bundles."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
TARGETS = json.loads((ROOT / 'targets.json').read_text(encoding='utf-8'))


def sha256_file(path):
    # hashlib.file_digest is Python 3.11+, and macOS still ships 3.9 as python3.
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def api(path):
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'wekan-bun-build'}
    if os.environ.get('GH_TOKEN'):
        headers['Authorization'] = 'Bearer ' + os.environ['GH_TOKEN']
    with urllib.request.urlopen(urllib.request.Request('https://api.github.com/' + path, headers=headers), timeout=60) as response:
        return json.load(response)


def validate_tag(tag):
    if not re.fullmatch(r'v[0-9]+\.[0-9]+(?:\.[0-9]+)?', tag):
        raise ValueError('Expected a WeKan release tag such as v12.33')
    return tag


def asset_name(tag, target):
    validate_tag(tag)
    if target not in {item['target'] for item in TARGETS}:
        raise ValueError('Unknown Bun target: ' + target)
    return f'wekan-{tag[1:]}-bun-{target}.zip'


def selected_targets(only, supported):
    if not only:
        return supported
    selectors = json.loads(only)
    if not isinstance(selectors, list) or not selectors or any(not isinstance(x, str) for x in selectors):
        raise ValueError('only must be a nonempty JSON array of target names')
    selected = set(selectors)
    if selected - supported:
        raise ValueError('Unknown or unsupported target in only')
    return selected


def plan(release, bun_release, only='', missing=False):
    tag = validate_tag(release['tag_name'])
    if not re.fullmatch(r'bun-v[0-9]+\.[0-9]+\.[0-9]+', bun_release['tag_name']):
        raise ValueError('Expected a stable Bun release')
    if release.get('draft'):
        raise ValueError('Publish the WeKan release before attaching Bun bundles')
    supported = {item['asset'] for item in TARGETS}
    published = {item['name'] for item in bun_release['assets']}
    runtimes = {name for name in published if name.startswith('bun-') and name.endswith('.zip')
                and '-profile' not in name and '-baseline' not in name}
    if runtimes != supported:
        raise ValueError(f'Bun target catalog changed: missing={supported - runtimes}, new={runtimes - supported}')
    selectors = selected_targets(only, {item['target'] for item in TARGETS})
    existing = {item['name'] for item in release['assets']}
    rows = []
    for item in TARGETS:
        name = asset_name(tag, item['target'])
        if item['target'] in selectors and not (missing and {name, name + '.sha256sum'} <= existing):
            rows.append(item)
    # setup-bun expects semver; GitHub runtime download URLs need the full tag.
    return {'tag': tag, 'bun_tag': bun_release['tag_name'],
            'bun_version': bun_release['tag_name'].removeprefix('bun-v'),
            'matrix': {'include': rows}, 'count': len(rows)}


def single_file_assets(tag, published=None):
    for item in TARGETS:
        if item['kind'] not in ('native', 'musl'):
            continue
        name = asset_name(tag, item['target'])
        if published is not None and not {name, name + '.sha256sum'} <= published:
            continue
        extension = '.exe' if item['platform'] == 'win32' else ''
        yield item, name.removesuffix('.zip') + '-single-file' + extension


def plan_single_files(release, only='', missing=False):
    tag = validate_tag(release['tag_name'])
    published = {entry['name'] for entry in release['assets']} if missing else None
    selectors = selected_targets(only, {item['target'] for item, _ in single_file_assets(tag)})
    rows = []
    for item, executable in single_file_assets(tag, published):
        if item['target'] not in selectors:
            continue
        if missing and {executable, executable + '.sha256sum'} <= published:
            continue
        rows.append(item)
    return {'tag': tag, 'matrix': {'include': rows}, 'count': len(rows)}


def download(url, destination, attempts=5):
    # Do not send the repository token to release asset/CDN URLs. A server
    # error is retried: one HTTP 500 from GitHub's CDN failed the windows-x64
    # Bun bundle of v12.44. A 4xx is not - the asset is not there.
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(url, timeout=120) as response, open(destination, 'wb') as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
            return
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == attempts:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == attempts:
                raise
        time.sleep(attempt * 10)


def fetch_runtime(bun_tag, target):
    if not re.fullmatch(r'bun-v[0-9]+\.[0-9]+\.[0-9]+', bun_tag):
        raise ValueError('Expected a stable Bun version tag')
    item = next(item for item in TARGETS if item['target'] == target)
    work = Path('.tools/tmp/bun-runtime')
    work.mkdir(parents=True, exist_ok=True)
    base = f'https://github.com/oven-sh/bun/releases/download/{bun_tag}/'
    archive = work / item['asset']
    sums = work / 'SHASUMS256.txt'
    download(base + item['asset'], archive)
    download(base + sums.name, sums)
    expected = next(line.split()[0] for line in sums.read_text(encoding='utf-8').splitlines()
                    if line.split()[-1].lstrip('*') == archive.name)
    actual = sha256_file(archive)
    if actual != expected:
        raise ValueError('Bun archive checksum mismatch')
    binary = 'bun.exe' if item['platform'] == 'win32' else 'bun'
    # Extract only the executable, never arbitrary archive paths.
    with zipfile.ZipFile(archive) as source:
        members = [name for name in source.namelist() if name.endswith('/' + binary)]
        if len(members) != 1:
            raise ValueError('Expected exactly one Bun executable')
        output = Path('bundle') / binary
        output.write_bytes(source.read(members[0]))
        output.chmod(0o755)
    (Path('bundle') / 'bun-build.json').write_text(json.dumps({
        'bun': bun_tag, 'target': target, 'runtime_sha256': actual,
        'wekan_commit': os.environ.get('WEKAN_COMMIT'),
    }, indent=2) + '\n', encoding='utf-8')


def package(tag, target):
    name = asset_name(tag, target)
    bundle = Path('bundle')
    smoke_marker = bundle / '.bun-smoke-ok'
    if not smoke_marker.is_file():
        raise ValueError('Refusing to package a bundle without successful target smoke tests')
    output = Path('dist')
    output.mkdir(exist_ok=True)
    scratch = Path('.tools/tmp')
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='bun-package-', dir=scratch) as work:
        staged_zip = Path(work) / name
        staged_sum = staged_zip.with_suffix('.zip.sha256sum')
        with zipfile.ZipFile(staged_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
            # Dereference dependency links, including directories, as the tar bundles did.
            # ZipFile.write records Unix executable permissions for Bun and launchers.
            for directory, directories, files in os.walk(bundle, followlinks=True):
                directories.sort()
                archive.write(directory)
                for filename in sorted(files):
                    file = Path(directory) / filename
                    # A macOS tar extracted on Linux may contain AppleDouble
                    # metadata. Keep application files with the same prefix.
                    if filename.startswith('._') and file.is_file():
                        with file.open('rb') as candidate:
                            if candidate.read(4) == bytes.fromhex('00051607'):
                                continue
                    if file == smoke_marker:
                        continue
                    # An updated npm package may drop a CLI while leaving its
                    # old .bin symlink behind. Preserve links to existing files.
                    if (file.parent.name == '.bin' and file.parent.parent.name == 'node_modules'
                            and file.is_symlink() and not file.exists()):
                        continue
                    archive.write(file)
        digest = sha256_file(staged_zip)
        # Keep LF on Windows so sha256sum -c can check the same filename.
        with staged_sum.open('w', encoding='utf-8', newline='\n') as sums:
            sums.write(f'{digest}  {name}\n')
        staged_zip.replace(output / staged_zip.name)
        staged_sum.replace(output / staged_sum.name)
    smoke_marker.unlink()


if __name__ == '__main__':
    command, *args = sys.argv[1:]
    if command in ('plan', 'single-file-plan'):
        repository = os.environ['GITHUB_REPOSITORY']
        tag = os.environ.get('RELEASE_TAG', '')
        if tag:
            validate_tag(tag)
        release = api(f'repos/{repository}/releases/' + ('tags/' + tag if tag else 'latest'))
        only = os.environ.get('ONLY', '')
        missing = os.environ.get('MISSING_ONLY') == 'true'
        if command == 'plan':
            result = plan(release, api('repos/oven-sh/bun/releases/latest'), only, missing)
        else:
            result = plan_single_files(release, only, missing)
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
            for key, value in result.items():
                out.write(f'{key}={json.dumps(value, separators=(",", ":")) if isinstance(value, dict) else value}\n')
    elif command == 'single-file-expected':
        tag, = args
        published = set(sys.stdin.read().splitlines())
        for item, executable in single_file_assets(tag):
            archive = asset_name(tag, item['target'])
            # Recovered single files have been tested alongside their ZIPs.
            staged = ((tag == 'v13.56' and item['platform'] in ('linux', 'darwin'))
                      or (tag == 'v13.67' and (item['platform'] == 'darwin'
                                                or item['target'] in ('linux-arm64', 'linux-arm64-musl'))))
            if (staged or {archive, archive + '.sha256sum'} <= published
                    or executable in published or executable + '.sha256sum' in published):
                print(f"bun-single-file {item['target']} {executable} sums")
    elif command == 'fetch':
        fetch_runtime(*args)
    elif command == 'package':
        package(*args)
    else:
        raise ValueError('Unknown command: ' + command)
