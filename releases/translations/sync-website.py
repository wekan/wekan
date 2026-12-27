"""Refresh shared WeKan labels without replacing website-owned translations."""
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
    for key, code, tag, native_name, rtl in metadata:
        name = loaders[key]
        if f'{name}.i18n.json' not in files:
            raise ValueError(f'Missing {name} catalog')
        for alias in (key, tag):
            locales.setdefault(alias.replace('_', '-').lower(), [name, rtl, native_name])
        if counts[code] == 1:
            locales.setdefault(code, [name, rtl, native_name])

    # Validate all sources, including aliases, before updating any label.
    for path in files.values():
        labels = json.loads(path.read_bytes())
        if not isinstance(labels, dict):
            raise ValueError(f'Invalid catalog {path.name}')
        if any(key.startswith('wekan-fi-') for key in labels):
            raise ValueError(f'Website strings belong in wekan.fi, not {path.name}')
    target = website / 'i18n' / 'data'
    target.mkdir(parents=True, exist_ok=True)
    for name, path in files.items():
        dest = target / name
        labels = json.loads(path.read_bytes())
        # The site owns the wekan-fi-* namespace and its scoped docs.
        if dest.exists():
            previous = json.loads(dest.read_bytes())
            labels.update((k, v) for k, v in previous.items() if k.startswith('wekan-fi-'))
            if not dest.is_symlink() and previous == labels:
                continue
        if dest.is_symlink():
            dest.unlink()
        dest.write_text(json.dumps(labels, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    for stale in target.glob('*.i18n.json'):
        if stale.name not in files and not any(
                k.startswith('wekan-fi-') for k in json.loads(stale.read_bytes())):
            stale.unlink()
    index = target.parent / 'locales.json'
    index.write_text(json.dumps(locales, indent=2, sort_keys=True, ensure_ascii=False) + '\n',
                     encoding='utf-8')
    print(f'Copied {len(files)} WeKan catalogs to {target}')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    sync(root / 'imports/i18n', Path(sys.argv[1]) if len(sys.argv) > 1 else root / '.tools/w/wekan.fi')
