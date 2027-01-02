'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('portable ZIP keeps one desktop and a working CLI, then restores the build tree',
  { skip: process.platform === 'win32' }, () => {
    const tmp = path.resolve(__dirname, '../.tools/tmp');
    fs.mkdirSync(tmp, { recursive: true });
    const cwd = fs.mkdtempSync(path.join(tmp, 'portable zip '));
    const root = 'wekan-14.28-arm64';
    const zip = root + '.zip';
    const tools = path.resolve(__dirname, '../releases');
    const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' });
    try {
      const bundle = path.join(cwd, 'bundle');
      fs.mkdirSync(bundle);
      for (const file of ['main.js', 'WeKanDesktop']) fs.writeFileSync(path.join(bundle, file), 'test', { mode: 0o755 });
      fs.writeFileSync(path.join(bundle, 'start-wekan.sh'),
        '#!/bin/sh\necho "$WRITABLE_PATH|$WEKAN_NO_UI|$1"\n', { mode: 0o755 });
      run('python3', '-B', path.join(tools, 'zip_layout.py'), zip);
      assert.ok(fs.existsSync(path.join(bundle, 'WeKanDesktop')));
      run('unzip', '-q', zip, '-d', 'unpacked');
      const unpacked = path.join(cwd, 'unpacked');
      assert.deepEqual(fs.readdirSync(unpacked), [root]);
      const dir = path.join(unpacked, root);
      assert.deepEqual(fs.readdirSync(dir).sort(), ['README.txt', 'WeKanDesktop', 'bundle', 'files', 'scripts']);
      assert.ok(!fs.existsSync(path.join(dir, 'bundle/WeKanDesktop')));
      const cli = path.join(dir, 'scripts/start-wekan.sh');
      assert.equal(execFileSync(cli, ['one two'], { cwd, env: { PATH: process.env.PATH }, encoding: 'utf8' }).trim(),
        path.join(dir, 'files') + '|1|one two');
      fs.mkdirSync(path.join(dir, 'wekan-files'));
      assert.equal(execFileSync(cli, [], { cwd, env: { PATH: process.env.PATH }, encoding: 'utf8' }).trim(),
        path.join(dir, 'wekan-files') + '|1|');
      const restore = path.join(tools, 'restore-bundle.sh');
      run('sh', restore, zip, unpacked);
      run('sh', restore, 'legacy.zip', unpacked);
      assert.equal(fs.readFileSync(path.join(unpacked, 'bundle/WeKanDesktop'), 'utf8'), 'test');
    } finally {
      fs.rmSync(cwd, { force: true, recursive: true });
    }
  });

test('BSD packaging collects ports libraries and launches from a relocated ZIP', {
  skip: process.platform === 'win32',
}, () => {
  const tmp = path.resolve(__dirname, '../.tools/tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmp, 'bsd desktop '));
  const script = path.resolve(__dirname, '../releases/desktop/desktop-libs.sh');
  const bundle = path.join(dir, 'bundle');
  const gui = path.join(bundle, 'WeKanDesktop');
  try {
    fs.mkdirSync(bundle);
    fs.writeFileSync(gui, '#!/bin/sh\necho "$WRITABLE_PATH|$LD_LIBRARY_PATH|$1"\n', { mode: 0o755 });
    const pack = deps => execFileSync('bash', ['-ec', `
      ldd() { printf '%s\\n' "$DEPS"; }
      cp() { touch "$3/$(basename "$2")"; }
      ld() { test "$1 $2 $3" = "-shared --no-as-needed -o"; echo "$5" > "$4"; }
      source "$0"
    `, script, bundle, 'freebsd-x64'], { env: { ...process.env, DEPS: deps }, stdio: 'pipe' });
    assert.throws(() => pack('libgtk-x11-2.0.so.0 => not found'));
    pack([
      'libgtk-x11-2.0.so.0 => /usr/local/lib/libgtk-x11-2.0.so.0 (0x1234)',
      '0000 0000 dlib 0 0 /usr/pkg/lib/libgdk-x11-2.0.so.0',
      'libc.so.7 => /lib/libc.so.7 (0x2345)',
    ].join('\n'));
    const libs = path.join(bundle, 'desktop-libs');
    assert.deepEqual(fs.readdirSync(libs).sort(), ['dashboard', 'libgdk-x11-2.0.so', 'libgdk-x11-2.0.so.0', 'libgtk-x11-2.0.so.0']);
    assert.equal(fs.readFileSync(path.join(libs, 'libgdk-x11-2.0.so'), 'utf8').trim(), 'libgdk-x11-2.0.so.0');
    const moved = path.join(dir, 'WeKanDesktop');
    fs.renameSync(gui, moved);
    const out = execFileSync(moved, ['--test'], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.equal(out.trim(), path.join(dir, 'files') + '|' + libs + '|--test');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Linux desktop uses the target loader when ldd cannot verify an emulated executable',
  { skip: process.platform === 'win32' }, () => {
    const dir = fs.mkdtempSync(path.resolve(__dirname, '../.tools/tmp/arm desktop '));
    const script = path.resolve(__dirname, '../releases/desktop/desktop-libs.sh');
    try {
      fs.writeFileSync(path.join(dir, 'WeKanDesktop'), 'ELF', { mode: 0o755 });
      const pack = (deps, arch = 'armv7') => execFileSync('bash', ['-ec', `
        patched=no
        ldd() { return 1; }
        patchelf() {
          case "$1" in
            --print-interpreter) echo loader ;;
            --force-rpath) patched=yes ;;
            *) return 1 ;;
          esac
        }
        loader() {
          test "$1" = --list && test "$2" = "$gui" || return 1
          test "$target" = amd64 || return 127
          trace
        }
        env() {
          test "$target" != amd64 || return 1
          test "$1" = LD_TRACE_LOADED_OBJECTS=1 && test "$2" = "$gui" || return 1
          trace
        }
        trace() {
          if [[ $patched == yes ]]; then
            echo "libgdk-x11-2.0.so.0 => $libs/libgdk-x11-2.0.so.0"
          else
            echo "$DEPS"
          fi
        }
        cp() { echo library > "$3"; }
        ld() { echo "$5" > "$4"; }
        source "$0"
      `, script, dir, arch], { env: { ...process.env, DEPS: deps }, stdio: 'pipe' });
      assert.throws(() => pack('libgtk-x11-2.0.so.0 => not found'));
      const deps = 'libgtk-x11-2.0.so.0 => /lib/gtk\nlibgdk-x11-2.0.so.0 => /lib/gdk';
      pack(deps, 'amd64');
      for (const arch of ['armv6', 'armv7', 'armhf']) {
        pack(deps, arch);
        assert.throws(() => pack('libgtk-x11-2.0.so.0 => not found', arch));
      }
      assert.throws(() => pack(deps, 's390x'));
      assert.ok(fs.existsSync(path.join(dir, 'desktop-libs/libgdk-x11-2.0.so')));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

test('Win32 ZIP explains XP compatibility and extraction without changing Win64 instructions', () => {
  const script = `
import sys
from pathlib import Path
sys.path.insert(0, 'releases')
from zip_layout import extras
for arch in ('win32', 'win64'):
    print(next(extras(Path('releases/ferretdb'), 'wekan-14.31-' + arch + '.zip'))[1])
`;
  const text = execFileSync('python3', ['-B', '-c', script], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8',
  });
  const [, win32, win64] = text.split('WeKan\n=====\n');
  assert.match(win32, /Windows XP/);
  assert.match(win32, /7-Zip.*not encrypted/);
  assert.doesNotMatch(win64, /Windows XP/);
});
