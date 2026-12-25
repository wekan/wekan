"""Export WeKan's application and website catalogs into the wekan.fi checkout."""
from collections import Counter
import json
from pathlib import Path
import re
import sys


def sync(source, website):
    # Use the registered import filenames, including ca@valencia and zh_SG.
    registry = (source / 'languages.js').read_text(encoding='utf-8')
    match = re.search(r'const languageMetadata = (\[.*?\n\]);', registry, re.S)
    if not match:
        raise ValueError('Missing language metadata')
    metadata = json.loads(re.sub(r',\s*\]$', ']', match[1]))
    loaders = dict(re.findall(
        r'"([^"]+)": \(\) => import\("\./data/([\w@-]+)\.i18n\.json"\)', registry))
    files = {p.name: p for p in (source / 'data').glob('*.i18n.json')}
    if not metadata or 'en.i18n.json' not in files or set(loaders) != {row[0] for row in metadata}:
        raise ValueError('Incomplete WeKan language registry or missing English catalog')

    locales = {}
    counts = Counter(row[1] for row in metadata)
    for key, code, tag, _, rtl in metadata:
        name = loaders[key]
        if f'{name}.i18n.json' not in files:
            raise ValueError(f'Missing {name} catalog')
        for alias in (key, tag):
            locales.setdefault(alias.replace('_', '-').lower(), [name, rtl])
        if counts[code] == 1:
            locales.setdefault(code, [name, rtl])

    # Validate the source before replacing the previous snapshot. Copy bytes,
    # including the content of aliases that are symlinks in the source tree.
    for path in files.values():
        if not isinstance(json.loads(path.read_bytes()), dict):
            raise ValueError(f'Invalid catalog {path.name}')
    target = website / 'i18n' / 'data'
    target.mkdir(parents=True, exist_ok=True)
    for name, path in files.items():
        dest = target / name
        data = path.read_bytes()
        if dest.is_symlink():
            dest.unlink()
        if not dest.exists() or dest.read_bytes() != data:
            dest.write_bytes(data)
    for stale in target.glob('*.i18n.json'):
        if stale.name not in files:
            stale.unlink()
    index = target.parent / 'locales.json'
    index.write_text(json.dumps(locales, indent=2, sort_keys=True, ensure_ascii=False) + '\n',
                     encoding='utf-8')
    print(f'Copied {len(files)} WeKan catalogs to {target}')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    sync(root / 'imports/i18n', Path(sys.argv[1]) if len(sys.argv) > 1 else root / '.tools/w/wekan.fi')
