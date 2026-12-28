#!/usr/bin/env python3
"""Offline positive/negative coverage for source and release artifact gates."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile
sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT / 'releases/check-telemetry.py'
if not CHECK.exists():
    CHECK = ROOT / 'build/ferretdb/check-telemetry.py'
spec = importlib.util.spec_from_file_location('audit', CHECK)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class ReleaseTelemetry(unittest.TestCase):
    def test_shallow_copy_reads_sibling_policy_without_index_error(self):
        # Fake __file__ values for the path logic; nothing is written there.
        for location in ('/check-telemetry.py', '/tmp/check-telemetry.py'):  # nosec B108
            with patch.object(audit, '__file__', location), \
                 patch.object(Path, 'is_file', return_value=True), \
                 patch.object(Path, 'read_text', return_value='{"denyHashes":["denied"]}'):
                audit.known_bad_hashes.cache_clear()
                self.assertEqual(audit.known_bad_hashes(), {'denied'})
            with patch.object(audit, '__file__', location), \
                 patch.object(Path, 'is_file', return_value=False):
                audit.known_bad_hashes.cache_clear()
                self.assertEqual(audit.known_bad_hashes(), set())
        audit.known_bad_hashes.cache_clear()

    def test_artifacts_reject_reporters_preserve_logging(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'binary'
            path.write_bytes(b'local telemetry diagnostics logger metrics otel optional exporter')
            for kind in ('wekan', 'mongo-tools', 'ferretdb', 'mongosh'):
                audit.scan_file(path, kind)
            for kind, tokens in [('wekan', audit.COMMON), ('mongosh', audit.MONGOSH),
                                 ('mongo-tools', audit.CLOUD + audit.NATIVE_CLOUD), ('ferretdb', audit.FERRET)]:
                for token in tokens:
                    path.write_bytes(b'\x00native-code\x00' + token.encode() + b'\x00')
                    with self.assertRaisesRegex(ValueError, 'Telemetry implementation remains'):
                        audit.scan_file(path, kind)
            path.write_bytes(b'')
            with self.assertRaises(ValueError):
                audit.scan_file(path, 'wekan')

    def test_error_is_fatal_and_annotated(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'ferretdb'
            path.write_bytes(b'beacon.ferretdb.com')
            result = subprocess.run([sys.executable, str(CHECK), '--kind', 'ferretdb', str(path)],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('::error::Telemetry audit failed:', result.stderr)
            self.assertIn(str(path), result.stderr)

    def test_source_drift_and_version_normalization(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'server').mkdir()
            source = root / 'server/logger.js'
            source.write_text('console.log("local metrics");\n')
            package = root / 'package.json'
            package.write_text('{"version":"v1","dependencies":{"logger":"1"}}')
            policy = dict(roots=['server'], files=['package.json'], normalizeAppVersion=True)
            policy['reviewed'] = audit.snapshot(root, policy)
            audit.audit_source(root, policy)
            package.write_text('{"version":"v2","dependencies":{"logger":"1"}}')
            audit.audit_source(root, policy)
            added = root / 'server/new-reporter.js'
            added.write_text('code without known keywords')
            with self.assertRaises(ValueError):
                audit.audit_source(root, policy)
            added.unlink()
            source.write_text('changed')
            with self.assertRaises(ValueError):
                audit.audit_source(root, policy)
            source.unlink()
            with self.assertRaises(ValueError):
                audit.audit_source(root, policy)

    def test_generated_rspack_files_are_artifacts_not_source(self):
        policy = json.loads((ROOT / 'releases/telemetry-source.json').read_text())
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in policy['roots']:
                (root / name).mkdir(parents=True)
            for name in policy['files']:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('{}' if name.endswith('.json') else 'source')
            before = audit.snapshot(root, policy)
            for name in ('public/build-assets', 'public/build-chunks'):
                folder = root / name
                folder.mkdir()
                artifact = folder / 'generated.js'
                artifact.write_text('api.segment.io/v1/')
                self.assertEqual(audit.snapshot(root, policy), before)
                with self.assertRaisesRegex(ValueError, 'Telemetry implementation remains'):
                    audit.scan_file(artifact, 'wekan')
            (root / 'public/new.js').write_text('unreviewed runtime code')
            self.assertNotEqual(audit.snapshot(root, policy), before)

    def test_required_archive_member_must_exist_once_and_contain_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / 'payload.zip'
            required = 'bundle/node.exe'
            for payload, message in [(None, 'missing'), (b'', 'empty'), (b'Node.js', 'valid')]:
                with zipfile.ZipFile(archive, 'w') as out:
                    out.writestr('bundle/main.js', 'console.log("WeKan");')
                    out.writestr('bundle/programs/server/boot.js', 'boot')
                    if payload is not None:
                        out.writestr(required, payload)
                if message == 'valid':
                    audit.scan_archive(archive, [required])
                else:
                    with self.assertRaisesRegex(ValueError, 'exactly one non-empty bundle/node.exe', msg=message):
                        audit.scan_archive(archive, [required])
            complete_archive = archive.read_bytes()
            archive.write_bytes(complete_archive.replace(b'Node.js', b'Corrupt', 1))
            with self.assertRaises(zipfile.BadZipFile):
                audit.scan_archive(archive, [required])
            archive.write_bytes(complete_archive)
            with self.assertWarns(UserWarning):
                with zipfile.ZipFile(archive, 'a') as out:
                    out.writestr(required, b'Duplicate')
            with self.assertRaisesRegex(ValueError, 'exactly one non-empty bundle/node.exe'):
                audit.scan_archive(archive, [required])

    def test_ferretdb_instance_state_is_local_to_each_installation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'bundle'
            server = root / 'programs/server'
            server.mkdir(parents=True)
            (root / 'main.js').write_text('start()')
            (server / 'state.json').write_text('{}')
            audit.scan_bundle(root)
            state = root / 'state.json'
            state.write_text('{"uuid":"build-machine"}')
            with self.assertRaisesRegex(ValueError, 'FerretDB'):
                audit.scan_bundle(root)
            state.unlink()
            state.symlink_to('absent')
            with self.assertRaisesRegex(ValueError, 'FerretDB'):
                audit.scan_bundle(root)
            archive = Path(tmp) / 'bundle.zip'
            for name in (None, 'bundle/state.json', './bundle/./state.json', 'bundle\\state.json'):
                with zipfile.ZipFile(archive, 'w') as out:
                    out.writestr('bundle/main.js', 'start()')
                    out.writestr('bundle/programs/server/state.json', '{}')
                    if name:
                        out.writestr(name, '')
                if name:
                    with self.assertRaisesRegex(ValueError, 'FerretDB'):
                        audit.scan_archive(archive)
                else:
                    audit.scan_archive(archive)

    def test_sandstorm_aot_bundle(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'programs/server').mkdir(parents=True)
            (root / 'index.mjs').write_text('boot()')
            with self.assertRaisesRegex(ValueError, 'Not a complete'):
                audit.scan_bundle(root)
            (root / 'bunaot').write_bytes(b'compiled server')
            audit.scan_bundle(root)
            (root / 'bunaot').write_bytes(b'beacon.ferretdb.com')
            with self.assertRaisesRegex(ValueError, 'bunaot'):
                audit.scan_bundle(root)

    def test_bundle_and_compressed_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'bundle'
            (root / 'programs/server').mkdir(parents=True)
            (root / 'main.js').write_text('console.log("local telemetry");')
            audit.scan_bundle(root)
            binary = root / 'ferretdb'
            binary.write_bytes(b'beacon.ferretdb.com')
            with self.assertRaises(ValueError):
                audit.scan_bundle(root)
            archive = Path(tmp) / 'payload.zip'
            with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as out:
                out.write(root / 'main.js', 'bundle/main.js')
                # Marker crosses the streaming chunk boundary.
                out.writestr('bundle/programs/server/binary', b'x' * (1024 * 1024 - 5) + binary.read_bytes())
            with self.assertRaisesRegex(ValueError, 'payload.zip!bundle/programs/server/binary'):
                audit.scan_archive(archive)
            binary.unlink()
            outside = Path(tmp) / 'outside.js'
            outside.write_text('hidden payload')
            (root / 'escape').symlink_to(outside)
            with self.assertRaisesRegex(ValueError, 'escapes'):
                audit.scan_bundle(root)


if __name__ == '__main__':
    unittest.main()
