"""Exercise the same one-way export used by Release All, without a remote."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sync = runpy.run_path(str(ROOT / 'releases/translations/sync-website.py'))['sync']


class WebsiteTranslations(unittest.TestCase):
    def test_release_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            website = Path(tmp)
            source = ROOT / 'imports/i18n'
            target = website / 'i18n/data'
            target.mkdir(parents=True)
            (target / 'obsolete.i18n.json').write_text('{}')
            (target / 'other.json').write_text('{}')
            (target / 'fi.i18n.json').write_text('{"wekan-fi-install":"Asenna","home":"old"}')
            docs = website / 'i18n/docs'
            docs.mkdir()
            (docs / 'fi.json').write_text('{"*":{"Guide":"Opas"}}')
            (target / 'retired.i18n.json').write_text('{"wekan-fi-home":"Koti"}')
            sync(source, website)
            self.assertTrue((target / 'other.json').exists())
            files = sorted((source / 'data').glob('*.i18n.json'))
            self.assertFalse((target / 'obsolete.i18n.json').exists())
            self.assertTrue((target / 'retired.i18n.json').exists())
            for path in files:
                shared = json.loads(path.read_bytes())
                self.assertFalse(any(k.startswith('wekan-fi-') for k in shared), path.name)
                if path.name == 'fi.i18n.json':
                    shared['wekan-fi-install'] = 'Asenna'
                self.assertEqual(shared, json.loads((target / path.name).read_bytes()), path.name)
                # Pages composes searchable journal descriptions from these labels.
                if path.name in ('hi.i18n.json', 'hi-IN.i18n.json'):
                    self.assertEqual(shared['r-d-remove-checklist'], 'चिह्नांकन-सूची हटाएँ')
                    self.assertEqual(shared['discard'], 'छोड़ें')
                self.assertIn('S3/MinIO', shared['s3-minio-storage'], path.name)
            self.assertEqual((docs / 'fi.json').read_text(), '{"*":{"Guide":"Opas"}}')
            self.assertFalse(list((source / 'docs').glob('*.json')))
            aliases = json.loads((website / 'i18n/locales.json').read_text())
            self.assertTrue(all(entry[2].strip() for entry in aliases.values()))
            self.assertEqual(aliases['ve-pp'], ['ve-PP', False, 'Vepsän kelʹ'])
            self.assertEqual(aliases['fi'][2], 'Suomi')
            self.assertEqual(aliases['ar'][:2], ['ar', True])
            self.assertEqual(aliases['zh-sg'][:2], ['zh_SG', False])
            self.assertEqual(aliases['ca-valencia'][:2], ['ca@valencia', False])

    def test_incomplete_source_keeps_previous_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'languages.js').write_bytes((ROOT / 'imports/i18n/languages.js').read_bytes())
            (root / 'data').mkdir()
            (root / 'data/en.i18n.json').write_text('{}')
            previous = root / 'site/i18n/data/fi.i18n.json'
            previous.parent.mkdir(parents=True)
            previous.write_text('{"home":"Koti"}')
            with self.assertRaisesRegex(ValueError, 'Missing .* catalog'):
                sync(root, root / 'site')
            self.assertEqual(previous.read_text(), '{"home":"Koti"}')

    def test_export_precedes_website_commit(self):
        release = (ROOT / 'releases/release-website.sh').read_text()
        self.assertLess(release.index('translations/sync-website.py" "$WEBDIR"'),
                        release.index('git add --all'))
        workflow = (ROOT / '.github/workflows/release-all.yml').read_text()
        self.assertIn('./releases/release-website.sh', workflow)


if __name__ == '__main__':
    unittest.main()
