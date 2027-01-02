#!/usr/bin/env python3
"""Resolve release inputs once, verify Bun downloads, and package tested bundles."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import PurePosixPath

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from zip_layout import DESKTOP, add_front, member_name

TARGETS = json.loads((ROOT / 'targets.json').read_text(encoding='utf-8'))


def sha256_file(path):
    # hashlib.file_digest is Python 3.11+, and macOS still ships 3.9 as python3.
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def verify_checksum(path, checksum_path):
    fields = Path(checksum_path).read_text(encoding='utf-8').split()
    if len(fields) != 2 or fields[1].lstrip('*') != Path(path).name:
        raise ValueError('Checksum file does not name the expected archive')
    expected, = fields[:1]
    if not re.fullmatch(r'[0-9a-fA-F]{64}', expected):
        raise ValueError('Checksum file does not contain a SHA-256 digest')
    if sha256_file(path) != expected.lower():
        raise ValueError('Archive checksum mismatch')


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
    # Release callers run one independent chain per platform. Recovery must
    # include downstream-only repairs even when no ESM build is needed.
    chains = []
    downstream = {item['target']: (name, aot_asset_name(tag, item['target']))
                  for item, name in single_file_assets(tag) if item in aot_targets()}
    for item in TARGETS:
        runtime = item in rows
        outputs = downstream.get(item['target'], ())
        if item['target'] in selectors and (runtime or any(
                not {name, name + '.sha256sum'} <= existing for name in outputs)):
            chains.append({'target': item['target'], 'runtime': runtime,
                           'compile': bool(outputs)})
    # setup-bun expects semver; GitHub runtime download URLs need the full tag.
    return {'tag': tag, 'bun_tag': bun_release['tag_name'],
            'bun_version': bun_release['tag_name'].removeprefix('bun-v'),
            'matrix': {'include': rows}, 'count': len(rows),
            'chains': {'include': chains}, 'chain_count': len(chains)}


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


def aot_targets():
    return [item for item in TARGETS
            if item['kind'] in ('native', 'musl')
            and item['platform'] in ('linux', 'darwin', 'win32')]


def aot_asset_name(tag, target):
    validate_tag(tag)
    if target not in {item['target'] for item in aot_targets()}:
        raise ValueError('Unknown or unsupported Bun AOT target: ' + target)
    return f'wekan-{tag[1:]}-bunaot-{target}.zip'


def plan_aot(release, missing=False, only=''):
    tag = validate_tag(release['tag_name'])
    if release.get('draft') or release.get('prerelease'):
        raise ValueError('Bun AOT assets require a published WeKan release')
    published = {item['name'] for item in release['assets']}
    rows = []
    selected = selected_targets(only, {item['target'] for item in aot_targets()})
    for item in aot_targets():
        if item['target'] not in selected:
            continue
        output = aot_asset_name(tag, item['target'])
        if missing and {output, output + '.sha256sum'} <= published:
            continue
        archive = asset_name(tag, item['target'])
        if not {archive, archive + '.sha256sum'} <= published:
            print(f'::warning::Skipping AOT for {archive} until both ZIP and checksum are available')
            continue
        rows.append(item)
    return {'tag': tag, 'version': tag[1:], 'matrix': {'include': rows}, 'count': len(rows)}


def extract_aot_bundle(archive_path, bundle_path):
    bundle = Path(bundle_path)
    if bundle.exists():
        raise ValueError('Refusing to overwrite an existing Bun AOT bundle directory')
    bundle.mkdir(parents=True)
    root = bundle.resolve()
    try:
        with zipfile.ZipFile(archive_path) as archive:
            for item in archive.infolist():
                if '\\' in item.filename:
                    raise ValueError('Bun release archive contains a non-portable path')
                path = PurePosixPath(item.filename)
                if '..' in path.parts or path.is_absolute():
                    raise ValueError('Bun release archive contains a path outside bundle/')
                if path.parts and path.parts[0] == Path(archive_path).stem:
                    path = PurePosixPath(*path.parts[1:])
                    if not path.parts or path.parts[0] in ('README.txt', 'scripts', 'files', 'wekan-files'):
                        continue
                    if str(path) in DESKTOP:
                        path = PurePosixPath('bundle') / path
                if not path.parts or path.parts[0] != 'bundle':
                    raise ValueError('Bun release archive contains a path outside bundle/')
                relative = Path(*path.parts[1:])
                destination = bundle / relative
                resolved = destination.resolve()
                if resolved != root and root not in resolved.parents:
                    raise ValueError('Bun release archive contains a path outside bundle/')
                mode = item.external_attr >> 16
                if stat.S_ISLNK(mode):
                    raise ValueError('Bun release archive contains a symbolic link')
                if item.is_dir():
                    destination.mkdir(parents=True, exist_ok=True)
                    continue
                destination.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as source_file, destination.open('wb') as output_file:
                    shutil.copyfileobj(source_file, output_file)
                if mode & 0o111:
                    destination.chmod(mode & 0o777)
        if not (bundle / 'index.mjs').is_file():
            raise ValueError('Bun release archive is missing bundle/index.mjs')
    except Exception:
        shutil.rmtree(bundle)
        raise


def fetch_aot_bundle(target, bundle_path, tag='', repository='wekan/wekan'):
    if tag:
        validate_tag(tag)
    release = api(f'repos/{repository}/releases/' + ('tags/' + tag if tag else 'latest'))
    tag = validate_tag(release['tag_name'])
    if release.get('draft') or release.get('prerelease'):
        raise ValueError('Bun AOT inputs must come from a published WeKan release')
    name = asset_name(tag, target)
    published = {item['name']: item for item in release['assets']}
    checksum_name = name + '.sha256sum'
    if name not in published or checksum_name not in published:
        raise ValueError(f'Release {tag} is missing the Bun input bundle or checksum: {name}')
    scratch = Path('.tools/tmp')
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='bunaot-input-', dir=scratch) as work:
        archive = Path(work) / name
        checksum = Path(work) / checksum_name
        download(published[name]['browser_download_url'], archive)
        download(published[checksum_name]['browser_download_url'], checksum)
        verify_checksum(archive, checksum)
        extract_aot_bundle(archive, bundle_path)
    return tag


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
            prefix = add_front(archive, bundle, name)
            archive.writestr(prefix + 'bundle/wekan-asset.txt', name)
            # Dereference dependency links, including directories, as the tar bundles did.
            # ZipFile.write records Unix executable permissions for Bun and launchers.
            for directory, directories, files in os.walk(bundle, followlinks=True):
                directories.sort()
                archive.write(directory, member_name(prefix, Path(directory).relative_to(bundle)))
                for filename in sorted(files):
                    file = Path(directory) / filename
                    # A macOS tar extracted on Linux may contain AppleDouble
                    # metadata. Keep application files with the same prefix.
                    if filename.startswith('._') and file.is_file():
                        with file.open('rb') as candidate:
                            if candidate.read(4) == bytes.fromhex('00051607'):
                                continue
                    if file in (smoke_marker, bundle / 'wekan-asset.txt', bundle / 'state.json'):
                        continue
                    # An updated npm package may drop a CLI while leaving its
                    # old .bin symlink behind. Preserve links to existing files.
                    if (file.parent.name == '.bin' and file.parent.parent.name == 'node_modules'
                            and file.is_symlink() and not file.exists()):
                        continue
                    archive.write(file, member_name(prefix, file.relative_to(bundle)))
        digest = sha256_file(staged_zip)
        # Keep LF on Windows so sha256sum -c can check the same filename.
        with staged_sum.open('w', encoding='utf-8', newline='\n') as sums:
            sums.write(f'{digest}  {name}\n')
        staged_zip.replace(output / staged_zip.name)
        staged_sum.replace(output / staged_sum.name)
    smoke_marker.unlink()


def package_aot(tag, target, bundle_path, output_path):
    name = aot_asset_name(tag, target)
    bundle = Path(bundle_path)
    smoke_marker = bundle / '.bunaot-smoke-ok'
    if not smoke_marker.is_file():
        raise ValueError('Refusing to package a Bun AOT bundle without successful startup smoke tests')
    executable = bundle / ('bunaot.exe' if target.startswith('windows-') else 'bunaot')
    if not executable.is_file():
        raise ValueError('Refusing to package a Bun AOT bundle without its native executable')
    output = Path(output_path)
    output.mkdir(parents=True, exist_ok=True)
    scratch = Path('.tools/tmp')
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='bunaot-package-', dir=scratch) as work:
        staged_zip = Path(work) / name
        staged_sum = Path(work) / (name + '.sha256sum')
        root = bundle.resolve()
        with zipfile.ZipFile(staged_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=1) as archive:
            prefix = add_front(archive, bundle, name)
            archive.writestr(prefix + 'bundle/wekan-asset.txt', name)
            for directory, directories, files in os.walk(bundle, followlinks=True):
                directories.sort()
                relative_directory = Path(directory).relative_to(bundle)
                for entry in [directory, *(str(Path(directory) / item) for item in directories + files)]:
                    path = Path(entry)
                    resolved = path.resolve()
                    try:
                        resolved.relative_to(root)
                    except ValueError as error:
                        raise ValueError(f'Bun AOT bundle contains a path outside its root: {path}') from error
                archive.write(directory, member_name(prefix, relative_directory))
                for filename in sorted(files):
                    file = Path(directory) / filename
                    if file.is_file() and file not in (smoke_marker, bundle / 'wekan-asset.txt', bundle / 'state.json'):
                        relative_file = file.relative_to(bundle)
                        archive.write(file, member_name(prefix, relative_file))
        digest = sha256_file(staged_zip)
        with staged_sum.open('w', encoding='utf-8', newline='\n') as sums:
            sums.write(f'{digest}  {name}\n')
        staged_zip.replace(output / name)
        staged_sum.replace(output / (name + '.sha256sum'))
    smoke_marker.unlink()


if __name__ == '__main__':
    command, *args = sys.argv[1:]
    if command in ('plan', 'single-file-plan', 'aot-plan'):
        repository = os.environ['GITHUB_REPOSITORY']
        tag = os.environ.get('RELEASE_TAG', '')
        if tag:
            validate_tag(tag)
        release = api(f'repos/{repository}/releases/' + ('tags/' + tag if tag else 'latest'))
        only = os.environ.get('ONLY', '')
        missing = os.environ.get('MISSING_ONLY') == 'true'
        if command == 'plan':
            bun_tag = os.environ.get('PREPARED_BUN_TAG', '')
            endpoint = 'tags/' + bun_tag if bun_tag else 'latest'
            result = plan(release, api('repos/oven-sh/bun/releases/' + endpoint), only, missing)
        elif command == 'single-file-plan':
            result = plan_single_files(release, only, missing)
        else:
            result = plan_aot(release, missing, only)
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
            for key, value in result.items():
                out.write(f'{key}={json.dumps(value, separators=(",", ":")) if isinstance(value, dict) else value}\n')
    elif command == 'aot-expected':
        tag, = args
        for item in aot_targets():
            print(f"bunaot {item['target']} {aot_asset_name(tag, item['target'])} sums")
    elif command == 'single-file-expected':
        tag, = args
        published = set(sys.stdin.read().splitlines())
        for item, executable in single_file_assets(tag):
            archive = asset_name(tag, item['target'])
            # Recovered single files have been tested alongside their ZIPs.
            staged = tag in ('v13.56', 'v13.67') and item['platform'] in ('linux', 'darwin')
            if (staged or {archive, archive + '.sha256sum'} <= published
                    or executable in published or executable + '.sha256sum' in published):
                print(f"bun-single-file {item['target']} {executable} sums")
    elif command == 'fetch':
        fetch_runtime(*args)
    elif command == 'package':
        package(*args)
    elif command == 'aot-package':
        package_aot(*args)
    elif command == 'aot-fetch':
        target, bundle_path, *optional = args
        print(fetch_aot_bundle(target, bundle_path, *(optional or ['', 'wekan/wekan'])))
    elif command == 'aot-names':
        tag, target = args
        print(asset_name(tag, target))
        print(aot_asset_name(tag, target))
    elif command == 'verify-checksum':
        verify_checksum(*args)
    else:
        raise ValueError('Unknown command: ' + command)
