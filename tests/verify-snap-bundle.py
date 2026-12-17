import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('verifier', ROOT / 'releases/verify-snap-bundle.py')
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)


class SnapBundle(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.source = self.root / 'wekan-13.67-ppc64le.zip'
        self.snap = self.root / 'wekan-ondra_13.67_ppc64el.snap'
        self.files = {
            'node': b'node', 'main.js': b'js', 'ferretdb': b'db',
            'launcher-release.json': b'{"version":"13.67","target":"ppc64le"}',
            'README': b'notes', 'mongodump': b'tool', 'programs/item [1]': b'data',
            '.node_version.txt': b'26', 'start-wekan.sh': b'omitted',
        }
        with zipfile.ZipFile(self.source, 'w') as archive:
            for name, data in self.files.items():
                archive.writestr('bundle/' + name, data)

    def test_layout(self):
        with zipfile.ZipFile(self.source) as archive:
            self.assertEqual(set(verifier.snap_members(archive)), {
                'bin/node', 'bin/mongodump', 'README.wekan', 'main.js', 'ferretdb',
                'launcher-release.json', 'programs/item [1]', '.node_version.txt',
            })

    def test_ambiguous_and_invalid_names(self):
        for name in ['bundle/bin/node', 'bundle/../file', 'other/main.js']:
            with zipfile.ZipFile(self.source, 'w') as archive:
                for key, data in self.files.items():
                    archive.writestr('bundle/' + key, data)
                archive.writestr(name, b'x')
                with self.assertRaises(ValueError):
                    verifier.snap_members(archive)


    @unittest.skipUnless(shutil.which('mksquashfs') and shutil.which('unsquashfs'), 'needs squashfs-tools')
    def test_packed_files(self):
        tree = self.root / 'tree'
        with zipfile.ZipFile(self.source) as archive:
            for name, member in verifier.snap_members(archive).items():
                path = tree / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(archive.read(member))
                path.chmod(0o755)
        metadata = tree / 'meta/snap.yaml'
        metadata.parent.mkdir()
        metadata.write_text("name: wekan-ondra\nversion: '13.67'\narchitectures:\n- ppc64el\nconfinement: strict\n")
        for folder in ('meta/gui', 'usr/share/applications'):
            desktop = tree / folder / 'wekan.desktop'
            desktop.parent.mkdir(parents=True)
            desktop.write_text('Exec=wekan-ondra.open\n')

        def verify():
            subprocess.run(['mksquashfs', tree, self.snap, '-noappend', '-quiet', '-no-progress',
                            '-no-xattrs', '-processors', '1'], check=True)
            return verifier.verify(self.snap, self.source)

        self.assertEqual(verify(), 8)
        for file, value, message in [
            ('main.js', b'XX', 'contents differ'), ('main.js', b'x', 'wrong size'),
            ('meta/gui/wekan.desktop', b'Exec=wekan.open', 'Wrong launcher'),
            ('meta/snap.yaml', metadata.read_bytes().replace(b'13.67', b'13.68'), 'Wrong Snap version'),
            ('meta/snap.yaml', metadata.read_bytes().replace(b'ppc64el', b'amd64'), 'Unexpected Snap metadata'),
        ]:
            path = tree / file
            original = path.read_bytes()
            path.write_bytes(value)
            with self.assertRaisesRegex(ValueError, message):
                verify()
            path.write_bytes(original)


if __name__ == '__main__':
    unittest.main()
