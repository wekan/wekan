#!/usr/bin/env python3
"""Compare a release Snap to its WeKan ZIP without installing or mounting it."""
import argparse
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import zipfile


BINARIES = {
    'node', 'mongo-tools', 'bsondump', 'mongodump', 'mongoexport', 'mongofiles',
    'mongoimport', 'mongorestore', 'mongostat', 'mongotop',
}


def snap_members(archive):
    """Apply the bundle layout in snapcraft.yaml's override-build step."""
    files = {}
    prefix = Path(archive.filename).stem + '/' if getattr(archive, 'filename', None) else ''
    if prefix + 'bundle/main.js' not in archive.namelist():
        prefix = ''
    for entry in archive.infolist():
        if entry.is_dir():
            continue
        name = entry.filename.removeprefix(prefix)
        if prefix and entry.filename.startswith(prefix) and (name in ('README.txt', 'WeKanDesktop') or
                (name.startswith('scripts/') and '..' not in PurePosixPath(name).parts)):
            continue
        if not name.startswith('bundle/') or '..' in PurePosixPath(name).parts:
            raise ValueError(f'Unexpected ZIP member: {name}')
        name = name[len('bundle/'):]
        if not name or name.startswith('/') or str(PurePosixPath(name)) != name:
            raise ValueError(f'Invalid bundle path: {name}')
        if name.startswith('desktop-libs/'):
            continue
        if name in ('start-wekan.sh', 'start-wekan.bat') or (
                name.startswith('.') and name != '.node_version.txt'):
            continue
        if name in BINARIES:
            name = 'bin/' + name
        elif name == 'README':
            name = 'README.wekan'
        if name in files:
            raise ValueError(f'Duplicate Snap destination: {name}')
        files[name] = entry
    for name in ('main.js', 'bin/node', 'ferretdb', 'launcher-release.json'):
        if name not in files or not files[name].file_size:
            raise ValueError(f'Missing bundle file: {name}')
    return files


def read_snap(snap, name):
    return subprocess.check_output(['unsquashfs', '-no-wildcards', '-cat', snap, name]).decode()


def verify(snap, source):
    snap = snap.absolute()
    match = re.fullmatch(r'(wekan(?:-ondra)?)_(\d+\.\d+(?:\.\d+)?)_([a-z0-9]+)\.snap', snap.name)
    if not match:
        raise ValueError('Expected wekan_VERSION_ARCH.snap or wekan-ondra_VERSION_ARCH.snap')
    brand, version, arch = match.groups()
    target = 'ppc64le' if arch == 'ppc64el' else arch
    metadata = read_snap(snap, 'meta/snap.yaml')
    for line in (f'name: {brand}', 'confinement: strict', f'architectures:\n- {arch}'):
        if '\n' + line + '\n' not in '\n' + metadata + '\n':
            raise ValueError(f'Unexpected Snap metadata, expected {line}')
    if not re.search(r"""^version: (['"]?)""" + re.escape(version) + r"\1$", metadata, re.M):
        raise ValueError('Wrong Snap version')
    for desktop in ('meta/gui/wekan.desktop', 'usr/share/applications/wekan.desktop'):
        if not re.search(r'^Exec=' + re.escape(brand + '.open') + r'(?:[ \t]|$)', read_snap(snap, desktop), re.M):
            raise ValueError(f'Wrong launcher in {desktop}')
    with zipfile.ZipFile(source) as archive:
        files = snap_members(archive)
        info = json.loads(archive.read(files['launcher-release.json']))
        if info.get('version') != version or info.get('target') != target:
            raise ValueError('ZIP version or architecture does not match the Snap')
        # Verify file boundaries before comparing concatenated unsquashfs output.
        listing = subprocess.check_output(['unsquashfs', '-lln', snap], text=True)
        members = {}
        for line in listing.splitlines():
            if line.startswith('-'):
                mode, _, size, _, _, path = line.split(maxsplit=5)
                members[path.removeprefix('squashfs-root/')] = (int(size), mode)
        for name, entry in files.items():
            size, mode = members.get(name, (None, ''))
            if size != entry.file_size:
                raise ValueError(f'Missing or wrong size: {name}')
            if name in ('bin/node', 'ferretdb') and mode[3] != 'x':
                raise ValueError(f'Not executable: {name}')
        # Bound argument size and stream output so large binaries need no extraction.
        names = sorted(files)
        for start in range(0, len(names), 256):
            group = names[start:start + 256]
            with subprocess.Popen(['unsquashfs', '-no-wildcards', '-cat', snap, *group],
                                  stdout=subprocess.PIPE) as proc:
                for name in group:
                    with archive.open(files[name]) as expected:
                        for chunk in iter(lambda: expected.read(1024 * 1024), b''):
                            if proc.stdout.read(len(chunk)) != chunk:
                                raise ValueError(f'Snap contents differ at {name}')
                if proc.stdout.read(1) or proc.wait():
                    raise ValueError(f'Could not verify files starting at {group[0]}')
        return len(files)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='WeKan release ZIP')
    parser.add_argument('snaps', nargs='+', type=Path)
    args = parser.parse_args()
    for package in args.snaps:
        print(f'{package.name}: {verify(package, args.source)} files match {args.source.name}')
