import importlib.util
import os
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('bun_assets', ROOT / 'releases/bun/assets.py')
assets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assets)


class BunReleaseTests(unittest.TestCase):
    def setUp(self):
        self.release = {'tag_name': 'v12.34', 'assets': []}
        self.bun = {'tag_name': 'bun-v1.4.3', 'assets': [{'name': row['asset']} for row in assets.TARGETS]}

    def test_all_runtime_targets_are_planned(self):
        self.assertEqual(assets.plan(self.release, self.bun)['count'], 12)

    def test_release_chains_and_checksum_only_recovery(self):
        full = assets.plan(self.release, self.bun)['chains']['include']
        self.assertEqual(len(full), 12)
        self.assertTrue(all(row['runtime'] for row in full))
        self.assertEqual(sum(row['compile'] for row in full), 8)
        files = [assets.asset_name('v12.34', item['target']) for item in assets.TARGETS]
        files += [name for _, name in assets.single_file_assets('v12.34')]
        files += [assets.aot_asset_name('v12.34', item['target']) for item in assets.aot_targets()]
        self.release['assets'] = [{'name': name + suffix} for name in files
                                  for suffix in ('', '.sha256sum')]
        self.assertEqual(assets.plan(self.release, self.bun, missing=True)['chains']['include'], [])
        self.release['assets'].remove({'name': 'wekan-12.34-bunaot-linux-x64.zip.sha256sum'})
        repair = assets.plan(self.release, self.bun, missing=True)
        self.assertEqual(repair['count'], 0)
        self.assertEqual(repair['chains']['include'], [
            {'target': 'linux-x64', 'runtime': False, 'compile': True}])
        self.assertEqual(assets.plan_aot(self.release, True, '["linux-x64"]')['count'], 1)
        self.assertEqual(assets.plan_aot(self.release, True, '["windows-x64"]')['count'], 0)

    def test_installer_version_is_separate_from_download_tag(self):
        for version in ['1.4.3', '12.34.56']:
            self.bun['tag_name'] = 'bun-v' + version
            result = assets.plan(self.release, self.bun)
            self.assertEqual(result['bun_version'], version)
            self.assertEqual(result['bun_tag'], 'bun-v' + version)
        for tag in ['1.4.3', 'bun-v1.4', 'bun-v1.4.3-canary', 'bun-v1.4.3\n']:
            self.bun['tag_name'] = tag
            with self.assertRaises(ValueError): assets.plan(self.release, self.bun)

    def test_aliases_and_profiles_are_not_platforms(self):
        self.bun['assets'] += [{'name': 'bun-linux-x64-baseline.zip'}, {'name': 'bun-linux-x64-profile.zip'}]
        self.assertEqual(assets.plan(self.release, self.bun)['count'], 12)

    def test_new_or_removed_platform_fails_visibly(self):
        self.bun['assets'].append({'name': 'bun-linux-riscv64.zip'})
        with self.assertRaises(ValueError): assets.plan(self.release, self.bun)
        self.bun['assets'] = self.bun['assets'][1:-1]
        with self.assertRaises(ValueError): assets.plan(self.release, self.bun)

    def test_missing_checksum_requires_rebuild(self):
        name = assets.asset_name('v12.34', 'android-arm64')
        self.release['assets'] = [{'name': name}]
        self.assertEqual(assets.plan(self.release, self.bun, '["android-arm64"]', True)['count'], 1)
        self.release['assets'].append({'name': name + '.sha256sum'})
        self.assertEqual(assets.plan(self.release, self.bun, '["android-arm64"]', True)['count'], 0)
        self.assertEqual(assets.plan(self.release, self.bun, '["android-arm64"]')['count'], 1)

    def test_aot_plan_uses_only_supported_targets_and_requires_jit_inputs(self):
        self.release['assets'] = [
            {'name': name}
            for item in assets.aot_targets()
            for name in (
                assets.asset_name('v12.34', item['target']),
                assets.asset_name('v12.34', item['target']) + '.sha256sum',
            )
        ]
        result = assets.plan_aot(self.release)
        self.assertEqual(result['tag'], 'v12.34')
        self.assertEqual(result['version'], '12.34')
        self.assertEqual(result['count'], 8)
        self.assertEqual(
            {row['target'] for row in result['matrix']['include']},
            {item['target'] for item in assets.aot_targets()},
        )
        self.assertFalse(any(row['platform'] in ('android', 'freebsd')
                             for row in result['matrix']['include']))
        self.release['assets'].pop()
        self.assertEqual(assets.plan_aot(self.release)['count'], 7)
        for item in assets.aot_targets():
            name = assets.aot_asset_name('v12.34', item['target'])
            self.release['assets'].extend([{'name': name}, {'name': name + '.sha256sum'}])
        self.assertEqual(assets.plan_aot(self.release, True)['count'], 0)
        self.assertEqual(assets.plan_aot(self.release)['count'], 7)
        for suffix in ('', '.sha256sum'):
            name = assets.aot_asset_name('v12.34', 'windows-x64') + suffix
            self.release['assets'].remove({'name': name})
            rows = assets.plan_aot(self.release, True)['matrix']['include']
            self.assertEqual([row['target'] for row in rows], ['windows-x64'])
            self.release['assets'].append({'name': name})
        self.release['prerelease'] = True
        with self.assertRaisesRegex(ValueError, 'published WeKan release'):
            assets.plan_aot(self.release)

    def test_aot_archive_contains_executable_and_matching_checksum(self):
        import hashlib
        import zipfile
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            previous = Path.cwd()
            try:
                os.chdir(tmp)
                bundle = Path('bundle')
                bundle.mkdir()
                with self.assertRaisesRegex(ValueError, 'without successful startup'):
                    assets.package_aot('v12.34', 'linux-x64', bundle, 'dist')
                (bundle / 'state.json').write_text('build state')
                (bundle / 'desktop-libs').mkdir()
                (bundle / 'desktop-libs/libgdk-x11-2.0.so.0').write_text('gtk')
                executable = bundle / 'bunaot'
                executable.write_bytes(b'native executable')
                executable.chmod(0o755)
                (bundle / '.bunaot-smoke-ok').write_text('ok')
                (bundle / 'wekan-asset.txt').write_text('wekan-12.34-bun-linux-x64.zip')
                (bundle / 'index.mjs').write_text('await start();\n')
                (bundle / 'programs').mkdir()
                (bundle / 'programs/server').mkdir()
                (bundle / 'programs/server/program.json').write_text('{}')
                assets.package_aot('v12.34', 'linux-x64', bundle, 'dist')
                name = assets.aot_asset_name('v12.34', 'linux-x64')
                archive = Path('dist') / name
                with zipfile.ZipFile(archive) as zipped:
                    self.assertIsNone(zipped.testzip())
                    self.assertNotIn(archive.stem + '/bundle/state.json', zipped.namelist())
                    self.assertIn(archive.stem + '/bundle/desktop-libs/libgdk-x11-2.0.so.0', zipped.namelist())
                    self.assertEqual(zipped.read(archive.stem + '/bundle/bunaot'), b'native executable')
                    self.assertEqual(zipped.read(archive.stem + '/bundle/programs/server/program.json'), b'{}')
                    self.assertEqual(zipped.getinfo(archive.stem + '/bundle/bunaot').external_attr >> 16 & 0o777, 0o755)
                    self.assertNotIn(archive.stem + '/bundle/.bunaot-smoke-ok', zipped.namelist())
                    self.assertEqual(zipped.namelist().count(archive.stem + '/bundle/wekan-asset.txt'), 1)
                    self.assertEqual(zipped.read(archive.stem + '/bundle/wekan-asset.txt').decode(), name)
                self.assertFalse((bundle / '.bunaot-smoke-ok').exists())
                self.assertEqual(
                    Path(str(archive) + '.sha256sum').read_text(),
                    hashlib.sha256(archive.read_bytes()).hexdigest() + '  ' + name + '\n',
                )
                (bundle / '.bunaot-smoke-ok').write_text('ok')
                with self.assertRaisesRegex(ValueError, 'without its native executable'):
                    assets.package_aot('v12.34', 'windows-x64', bundle, 'dist')
            finally:
                os.chdir(previous)

    def test_aot_archive_normalizes_absolute_bundle_paths(self):
        import zipfile
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            bundle = Path(tmp) / 'bundle'
            bundle.mkdir()
            executable = bundle / 'bunaot'
            executable.write_bytes(b'native executable')
            executable.chmod(0o755)
            (bundle / '.bunaot-smoke-ok').write_text('ok')
            (bundle / 'programs/server').mkdir(parents=True)
            (bundle / 'programs/server/program.json').write_text('{}')
            output = Path(tmp) / 'dist'
            assets.package_aot('v12.34', 'macos-arm64', bundle, output)
            archive = output / assets.aot_asset_name('v12.34', 'macos-arm64')
            with zipfile.ZipFile(archive) as zipped:
                self.assertIn(archive.stem + '/bundle/bunaot', zipped.namelist())
                self.assertIn(archive.stem + '/bundle/programs/server/program.json', zipped.namelist())
                self.assertFalse(any(name.startswith('/') or str(bundle) in name
                                     for name in zipped.namelist()))

    def test_aot_fetch_verifies_and_safely_extracts_release_bundle(self):
        import hashlib
        import io
        import zipfile

        def bundle_zip(entries):
            output = io.BytesIO()
            with zipfile.ZipFile(output, 'w') as archive:
                for name, content in entries:
                    archive.writestr(name, content)
            return output.getvalue()

        def release_with(archive_bytes):
            name = assets.asset_name('v12.34', 'linux-x64')
            checksum = hashlib.sha256(archive_bytes).hexdigest() + '  ' + name + '\n'
            return ({
                'tag_name': 'v12.34',
                'assets': [
                    {'name': name, 'browser_download_url': 'archive'},
                    {'name': name + '.sha256sum', 'browser_download_url': 'checksum'},
                ],
            }, {'archive': archive_bytes, 'checksum': checksum.encode()})

        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            previous = Path.cwd()
            try:
                os.chdir(tmp)
                Path('.tools/tmp').mkdir(parents=True)
                valid, valid_downloads = release_with(bundle_zip([
                    ('bundle/', b''),
                    ('bundle/bun', b'runtime'),
                    ('bundle/index.mjs', b'await boot();'),
                ]))
                malicious, malicious_downloads = release_with(bundle_zip([
                    ('bundle/../outside.txt', b'escape'),
                ]))

                def fake_download(url, destination):
                    Path(destination).write_bytes(current_downloads[url])

                current_downloads = valid_downloads
                with patch.object(assets, 'api', side_effect=[valid, malicious]), \
                        patch.object(assets, 'download', fake_download):
                    self.assertEqual(assets.fetch_aot_bundle('linux-x64', 'bundle'), 'v12.34')
                    self.assertEqual(Path('bundle/bun').read_bytes(), b'runtime')
                    self.assertEqual(Path('bundle/index.mjs').read_bytes(), b'await boot();')
                    current_downloads = malicious_downloads
                    with self.assertRaisesRegex(ValueError, 'path outside bundle'):
                        assets.fetch_aot_bundle('linux-x64', 'bad-bundle')
                self.assertFalse(Path('bad-bundle').exists())
                self.assertFalse(Path('outside.txt').exists())
                self.assertEqual(list(Path('.tools/tmp').iterdir()), [])
            finally:
                os.chdir(previous)

    def test_missing_single_files_require_checksummed_inputs(self):
        names = [
            'wekan-12.34-bun-windows-arm64.zip',
            'wekan-12.34-bun-windows-arm64.zip.sha256sum',
            'wekan-12.34-bun-windows-arm64-single-file.exe',
            'wekan-12.34-bun-windows-x64.zip',
            'wekan-12.34-bun-linux-x64.zip',
            'wekan-12.34-bun-linux-x64.zip.sha256sum',
            'wekan-12.34-bun-linux-x64-single-file',
            'wekan-12.34-bun-linux-x64-single-file.sha256sum',
            'wekan-12.34-bun-android-arm64.zip',
            'wekan-12.34-bun-android-arm64.zip.sha256sum',
        ]
        self.release['assets'] = [{'name': name} for name in names]
        result = assets.plan_single_files(self.release, missing=True)
        self.assertEqual(result['count'], 1)
        self.assertEqual(result['matrix']['include'][0]['target'], 'windows-arm64')
        self.assertEqual(assets.plan_single_files(self.release, '["windows-x64"]', True)['count'], 0)
        self.assertEqual(assets.plan_single_files(self.release, '["windows-x64"]')['count'], 1)
        names.append('wekan-12.34-bun-windows-arm64-single-file.exe.sha256sum')
        self.release['assets'] = [{'name': name} for name in names]
        self.assertEqual(assets.plan_single_files(self.release, missing=True)['matrix'], {'include': []})

    def test_single_file_inventory_keeps_staged_and_partial_outputs(self):
        def expected(tag, names):
            result = subprocess.run(
                [sys.executable, str(ROOT / 'releases/bun/assets.py'), 'single-file-expected', tag],
                input='\n'.join(names), capture_output=True, text=True, check=True)
            return [line.split()[1] for line in result.stdout.splitlines()]

        staged = [
            'linux-x64', 'linux-arm64', 'linux-x64-musl', 'linux-arm64-musl',
            'macos-x64', 'macos-arm64',
        ]
        for version in ('13.56', '13.67'):
            for names in ([], [f'wekan-{version}-bun-{target}-single-file.sha256sum' for target in staged]):
                self.assertCountEqual(expected('v' + version, names), staged)
        self.assertEqual(expected('v13.68', []), [])
        for version, count in [('13.56', 6), ('13.67', 6), ('13.68', 0)]:
            inventory = subprocess.check_output(
                ['bash', 'releases/expected-assets.sh', version], cwd=ROOT, text=True)
            self.assertEqual(sum(row.startswith('bun-single-file ') for row in inventory.splitlines()), count)
        partial = 'wekan-13.57-bun-windows-arm64-single-file.exe.sha256sum'
        self.assertEqual(expected('v13.57', [partial]), ['windows-arm64'])
        self.assertEqual(expected('v13.57', ['wekan-13.57-bun-windows-arm64.zip']), [])
        self.assertEqual(assets.plan_single_files(
            {'tag_name': 'v13.57', 'assets': [{'name': partial}]}, missing=True)['count'], 0)

    def test_single_file_selector_rejects_malformed_and_unsupported_targets(self):
        for value in ('"windows-x64"', '[]', '{}', '4', 'null', '[4]', '["bogus"]', '["android-arm64"]'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                assets.plan_single_files(self.release, value)
        planned = assets.plan_single_files(self.release, '["windows-x64","windows-arm64"]')
        self.assertEqual({row['target'] for row in planned['matrix']['include']}, {'windows-x64', 'windows-arm64'})

    def test_old_tar_assets_do_not_skip_zip_builds(self):
        name = 'wekan-12.34-bun-linux-x64.tar.gz'
        self.release['assets'] = [{'name': name}, {'name': name + '.sha256sum'}]
        self.assertEqual(assets.plan(self.release, self.bun, '["linux-x64"]', True)['count'], 1)

    def test_bad_selectors_and_tags_fail(self):
        for value in ['[]', '{}', '["unknown"]', '[12]', '"linux-x64"']:
            with self.assertRaises(ValueError): assets.plan(self.release, self.bun, value)
        for tag in ['main', '../v12.34', 'v12.34\nx=y', 'v12.34;echo hello']:
            with self.assertRaises(ValueError): assets.asset_name(tag, 'linux-x64')
        self.release['draft'] = True
        with self.assertRaises(ValueError): assets.plan(self.release, self.bun)

    def test_archive_requires_smoke_and_preserves_launcher_mode(self):
        import hashlib
        import zipfile
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            previous = Path.cwd()
            try:
                os.chdir(tmp)
                Path('bundle').mkdir()
                with self.assertRaises(ValueError): assets.package('v12.34', 'linux-x64')
                Path('bundle/.bun-smoke-ok').write_text('ok')
                Path('bundle/._start-wekan.sh').write_bytes(bytes.fromhex('0005160700020000'))
                Path('bundle/._config').write_text('keep')
                launcher = Path('bundle/start-wekan.sh')
                launcher.write_text('#!/bin/sh\nexit 0\n')
                launcher.chmod(0o755)
                Path('bundle/index.mjs').touch()
                Path('bundle/WeKanDesktop').write_text('dashboard')
                Path('bundle/WeKanDesktop').chmod(0o755)
                Path('bundle/empty').mkdir()
                Path('bundle/dependency').mkdir()
                Path('bundle/dependency/index.js').write_text('module.exports = 42;')
                Path('bundle/linked-dependency').symlink_to('dependency', target_is_directory=True)
                Path('bundle/linked-launcher').symlink_to('start-wekan.sh')
                bin_dir = Path('bundle/node_modules/.bin')
                bin_dir.mkdir(parents=True)
                (bin_dir / 'uuid').symlink_to('../uuid/dist/bin/uuid')
                (bin_dir / 'launcher').symlink_to('../../start-wekan.sh')
                assets.package('v12.34', 'linux-x64')
                name = assets.asset_name('v12.34', 'linux-x64')
                archive = Path('dist') / name
                self.assertEqual(name, 'wekan-12.34-bun-linux-x64.zip')
                with zipfile.ZipFile(archive) as zipped:
                    self.assertIsNone(zipped.testzip())
                    self.assertEqual(zipped.getinfo(archive.stem + '/bundle/start-wekan.sh').external_attr >> 16 & 0o777, 0o755)
                    self.assertEqual(zipped.read(archive.stem + '/bundle/linked-launcher'), launcher.read_bytes())
                    self.assertEqual(zipped.read(archive.stem + '/bundle/linked-dependency/index.js'), b'module.exports = 42;')
                    self.assertIn(archive.stem + '/bundle/empty/', zipped.namelist())
                    self.assertEqual(zipped.read(archive.stem + '/bundle/node_modules/.bin/launcher'), launcher.read_bytes())
                    self.assertNotIn(archive.stem + '/bundle/node_modules/.bin/uuid', zipped.namelist())
                    self.assertNotIn(archive.stem + '/bundle/.bun-smoke-ok', zipped.namelist())
                    self.assertEqual(zipped.namelist().count(archive.stem + '/bundle/wekan-asset.txt'), 1)
                    self.assertEqual(zipped.read(archive.stem + '/bundle/wekan-asset.txt').decode(), name)
                    self.assertNotIn(archive.stem + '/bundle/._start-wekan.sh', zipped.namelist())
                    self.assertEqual(zipped.read(archive.stem + '/bundle/._config'), b'keep')
                    self.assertIn(archive.stem + '/WeKanDesktop', zipped.namelist())
                    self.assertNotIn(archive.stem + '/bundle/WeKanDesktop', zipped.namelist())
                assets.extract_aot_bundle(archive, Path('restored'))
                self.assertTrue(os.access('restored/WeKanDesktop', os.X_OK))
                self.assertFalse(Path('restored/scripts').exists())
                self.assertEqual(Path(str(archive) + '.sha256sum').read_text(),
                                 hashlib.sha256(archive.read_bytes()).hexdigest() + '  ' + name + '\n')
            finally:
                os.chdir(previous)

    def test_failed_zip_keeps_smoke_result_and_can_be_retried(self):
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            previous = Path.cwd()
            try:
                os.chdir(tmp)
                Path('bundle').mkdir()
                marker = Path('bundle/.bun-smoke-ok')
                marker.touch()
                Path('bundle/main.js').write_text('app')
                name = assets.asset_name('v13.56', 'linux-x64')
                with patch.object(assets, 'sha256_file', side_effect=OSError('Read failed')):
                    with self.assertRaisesRegex(OSError, 'Read failed'):
                        assets.package('v13.56', 'linux-x64')
                self.assertTrue(marker.exists())
                self.assertEqual(list(Path('dist').iterdir()), [])
                self.assertEqual(list(Path('.tools/tmp').iterdir()), [])
                assets.package('v13.56', 'linux-x64')
                self.assertFalse(marker.exists())
                self.assertEqual({path.name for path in Path('dist').iterdir()}, {name, name + '.sha256sum'})
            finally:
                os.chdir(previous)

    def test_wrong_runtime_checksum_is_rejected(self):
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            previous = Path.cwd()
            def fake_download(url, dest):
                Path(dest).write_bytes(b'bad archive' if url.endswith('.zip') else b'0000  bun-linux-x64.zip\n')
            try:
                os.chdir(tmp)
                with patch.object(assets, 'download', fake_download):
                    with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                        assets.fetch_runtime('bun-v1.4.3', 'linux-x64')
                self.assertFalse(Path('bundle/bun').exists())
            finally:
                os.chdir(previous)

    def test_release_archive_checksum_verification_is_portable_and_exact(self):
        import hashlib
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp:
            archive = Path(tmp) / 'wekan-v.zip'
            checksum = Path(tmp) / 'wekan-v.zip.sha256sum'
            archive.write_bytes(b'verified archive')
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            checksum.write_text(f'{digest}  {archive.name}\n')
            assets.verify_checksum(archive, checksum)
            checksum.write_text(f'{digest}  other.zip\n')
            with self.assertRaisesRegex(ValueError, 'does not name'):
                assets.verify_checksum(archive, checksum)
            checksum.write_text(f'{"0" * 64}  {archive.name}\n')
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                assets.verify_checksum(archive, checksum)

    def test_checksum_file_is_lf_on_every_platform(self):
        # Windows text mode wrote CRLF, and `sha256sum -c` then looked for a
        # file named "<zip>\\r" (bun-single-file windows-arm64, v12.44).
        # open(newline=), not Path.write_text(newline=): the latter is Python
        # 3.10+, and macOS's python3 is 3.9, where it raised TypeError.
        source = (ROOT / 'releases/bun/assets.py').read_text()
        self.assertIn("staged_sum.open('w', encoding='utf-8', newline='\\n')", source)
        self.assertNotIn('write_text(', source.split('def package', 1)[1].split('.sha256sum', 1)[1][:200])
        self.assertNotIn('file_digest', source.replace('# hashlib.file_digest', ''))

    def test_download_retries_a_server_error_but_not_a_missing_asset(self):
        import urllib.error
        calls = []
        def failing(code):
            def urlopen(url, timeout):
                calls.append(code)
                raise urllib.error.HTTPError(url, code, 'x', {}, None)
            return urlopen
        with tempfile.TemporaryDirectory(dir=ROOT / '.tools/tmp') as tmp, patch.object(assets.time, 'sleep', lambda s: None):
            with patch.object(assets.urllib.request, 'urlopen', failing(500)):
                with self.assertRaises(urllib.error.HTTPError):
                    assets.download('https://example.invalid/a', Path(tmp) / 'a')
            self.assertEqual(len(calls), 5, 'a 500 is tried five times')
            calls.clear()
            with patch.object(assets.urllib.request, 'urlopen', failing(404)):
                with self.assertRaises(urllib.error.HTTPError):
                    assets.download('https://example.invalid/a', Path(tmp) / 'a')
            self.assertEqual(len(calls), 1, 'a 404 is not retried')


if __name__ == '__main__':
    unittest.main()
