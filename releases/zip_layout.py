"""Public WeKan ZIP layout. Build tools still work with a plain bundle/."""
from pathlib import Path
import re
import subprocess
import sys
import zipfile

DESKTOP = ('WeKanDesktop', 'WeKanDesktop.exe')


def extras(bundle, name):
    """User-facing files shared by the native and Bun ZIP writers."""
    windows = (bundle / 'node.exe').exists() or 'windows-' in name or '-win' in name
    desktop = DESKTOP[int(windows)]
    bun = '-bun-' in name or '-bunaot-' in name
    ext = ('cmd' if bun else 'bat') if windows else 'sh'
    start = 'start-wekan' + ('-bunaot' if '-bunaot-' in name else '') + '.' + ext
    command = 'scripts/' + start
    # A local Meteor build can be a plain server without the offline launcher.
    plain = not bun and not (bundle / start).is_file()
    first = f'Open {desktop} and choose Start, then Open WeKan.' if (bundle / desktop).is_file() else f'Start the server with {command}.'
    if '-openbsd-' in name and (bundle / desktop).is_file():
        first = ('Run ./WeKanDesktop in X11. The server waits for Start.\n'
                 'Edit Settings in the dashboard and choose Save, then Start. Choose Open when ready.\n'
                 'The dashboard needs the OpenBSD X sets. For a terminal use ' + command + '.')
    if plain:
        first = f'Install Node.js, set MONGO_URL, ROOT_URL and PORT, then run {command}.'
    if not plain and name.endswith('-win32.zip'):
        first += ('\nWin32 means 32-bit x86. Windows XP compatibility is experimental.\n'
                  'If Explorer asks for a password, use 7-Zip to extract to a short path such as C:\\WeKan. '
                  'This ZIP is not encrypted.')
    yield 'README.txt', f'''WeKan
=====

{first}
Keep this folder together. The bundle directory contains the application runtime.

Command line: {command}
Data: files (database, attachments, avatars and settings)
Use the Storage tab to find the configured paths. Back up your data before
upgrading. Keep existing data outside any directory you replace during upgrades.
''', 0o644
    if windows:
        launch = 'node "%~dp0..\\bundle\\main.js"' if plain else f'call "%~dp0..\\bundle\\{start}"'
        script = f"""@echo off
setlocal
if not defined WRITABLE_PATH if exist "%~dp0..\\wekan-files\\" set "WRITABLE_PATH=%~dp0..\\wekan-files"
if not defined WRITABLE_PATH set "WRITABLE_PATH=%~dp0..\\files"
set "WEKAN_NO_UI=1"
{launch} %*
exit /b %errorlevel%
""".replace('\n', '\r\n')
    else:
        launch = 'node "$root/bundle/main.js"' if plain else f'"$root/bundle/{start}"'
        script = f"""#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
if [ -z "${{WRITABLE_PATH:-}}" ] && [ -d "$root/wekan-files" ]; then WRITABLE_PATH="$root/wekan-files"; fi
export WRITABLE_PATH="${{WRITABLE_PATH:-$root/files}}" WEKAN_NO_UI=1
exec {launch} "$@"
"""
    yield command, script, 0o755
    if '-bunaot-' in name:
        yield command.replace('-bunaot', ''), script.replace('-bunaot', ''), 0o755


def add_front(archive, bundle, name):
    prefix = name[:-4] + '/'
    for member, content, mode in [('files/', '', 0o755), *extras(bundle, name)]:
        entry = zipfile.ZipInfo(prefix + member)
        entry.create_system = 3
        entry.external_attr = ((0o040000 if member.endswith('/') else 0o100000) | mode) << 16
        if member.endswith('/'):
            entry.external_attr |= 0x10
        archive.writestr(entry, content)
    return prefix


def member_name(prefix, relative):
    rel = relative.as_posix()
    if rel in DESKTOP:
        return prefix + rel
    return prefix + 'bundle' + ('' if rel == '.' else '/' + rel)


def pack(output, links=False):
    # Keep native ZIP tools and their existing compression and symlink modes.
    # Stage by rename on the same filesystem, with no second copy of the app.
    if not re.fullmatch(r'wekan(?:-[0-9.]+-[a-zA-Z0-9_-]+)?\.zip', output.name):
        raise ValueError('Invalid release filename')
    bundle = Path('bundle')
    if not (bundle / 'main.js').is_file():
        raise ValueError('Missing bundle/main.js')
    root = Path(output.stem)
    root.mkdir()
    created = []
    try:
        (root / 'files').mkdir()
        (root / 'scripts').mkdir()
        for member, content, mode in extras(bundle, output.name):
            dest = root / member
            created.append(dest)
            dest.write_bytes(content.encode('utf-8'))
            dest.chmod(mode)
        bundle.rename(root / 'bundle')
        for desktop in DESKTOP:
            source = root / 'bundle' / desktop
            if source.is_file():
                source.rename(root / desktop)
        staged = output.with_suffix('.partial.zip')
        if staged.exists():
            raise FileExistsError(staged)
        try:
            if sys.platform == 'win32':
                subprocess.run(['7z', 'a', str(staged), root.name], check=True)
            else:
                subprocess.run(['zip', '-qry' if links else '-qr', str(staged), root.name], check=True)
            staged.replace(output)
        finally:
            staged.unlink(missing_ok=True)
    finally:
        if (root / 'bundle').is_dir():
            for desktop in DESKTOP:
                if (root / desktop).is_file():
                    (root / desktop).rename(root / 'bundle' / desktop)
            (root / 'bundle').rename(bundle)
        for file in created:
            file.unlink(missing_ok=True)
        for sub in ('scripts', 'files'):
            folder = root / sub
            if folder.exists():
                folder.rmdir()
        root.rmdir()


if __name__ == '__main__':
    pack(Path(sys.argv[1]), '--links' in sys.argv[2:])
