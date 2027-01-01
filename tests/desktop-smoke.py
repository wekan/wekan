"""Run from the repo root on macOS with a GUI session and Node on PATH."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

SERVER = """#!/bin/sh
if [ "$1" = --databases ]; then echo '["sqlite"]'; exit 0; fi
echo start >> "$WRITABLE_PATH/events"
trap 'echo stop >> "$WRITABLE_PATH/events";exit 0' TERM
while true; do sleep .2; done
"""


def check(binary, root, mode):
    data = root / ('wekan-files' if mode in ('sea', 'bun') else 'data')
    gui = resources = bundle = root
    if mode == 'mac':
        gui = root / 'Contents/MacOS'
        resources = root / 'Contents/Resources'
        bundle = resources / 'bundle'
    gui.mkdir(parents=True)
    bundle.mkdir(parents=True, exist_ok=True)
    exe = gui / 'WeKanDesktop'
    shutil.copy2(binary, exe)
    env = dict(os.environ, WRITABLE_PATH=str(data))
    for key in ('MONGO_URL', 'WEKAN_DB', 'FERRETDB_HANDLER', 'FERRETDB_SQLITE_DIR'):
        env.pop(key, None)
    env.pop('WEKAN_DESKTOP_SEA', None)
    env.pop('WEKAN_BUN_RUNTIME', None)
    if mode == 'sea':
        runner = root / 'sea'
        env['WEKAN_DESKTOP_SEA'] = str(runner)
    elif mode == 'bun':
        (bundle / 'start-bun.cjs').touch()
        runner = bundle / 'bun'
    else:
        (bundle / 'node').symlink_to(shutil.which('node'))
        (bundle / 'ferretdb').symlink_to('/usr/bin/true')
        shutil.copyfile('releases/server-launch-settings.cjs', resources / 'run-wekan.cjs')
        shutil.copyfile('releases/standalone-updates.cjs', resources / 'standalone-updates.cjs')
        runner = bundle / 'start-wekan.sh'
    runner.write_text(SERVER)
    runner.chmod(0o755)
    files = data if data.name == 'wekan-files' else data / 'files'
    def storage(**overrides):
        result = subprocess.run([exe, '--smoke-ui'], env={**env, **overrides},
                                capture_output=True, text=True, timeout=12, check=True)
        return result.stdout.splitlines()
    paths = storage()
    for item in [data, data / 'settings.json', files / 'db/wekan.sqlite', files / 'attachments', files / 'avatars']:
        assert str(item) in paths, (paths, item)
    if mode == 'sea':
        assert 'External or non-SQLite database' in storage(WEKAN_DESKTOP_LOCAL_DB='external')
    if mode == 'bun':
        custom = root / 'custom db'
        assert str(custom / 'wekan.sqlite') in storage(FERRETDB_SQLITE_DIR=str(custom))
        external = storage(MONGO_URL='mongodb://user:password@localhost/remote')
        assert not any('password' in line or '.sqlite' in line for line in external)
    subprocess.run([exe, '--smoke-stack'], env=env, timeout=18, check=True)
    assert (data / 'events').read_text().splitlines() == ['start', 'stop'] * 2
    assert json.loads((data / 'settings.json').read_text())['port'] == (3000 if mode == 'bun' else 8080)
    print(mode, 'passed', flush=True)


if __name__ == '__main__':
    scratch = Path('.tools/tmp').resolve()
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as work:
        for layout in ('zip', 'mac', 'bun', 'sea'):
            check(sys.argv[1], Path(work) / layout, layout)
