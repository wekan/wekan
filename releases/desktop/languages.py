"""Generate just the native dashboard strings from WeKan's web catalogs."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2] / 'imports/i18n'
# Keep product names, configuration values and URLs literal. Use the same
# translation keys as the corresponding controls in the web interface.
LABELS = {
    'Dashboard': '{board-view-dashboard}', 'Save': '{save}', 'Run': '{r-run}',
    'Stop': '{stop}', 'Restart': '↻ {stop} → {r-run}', 'Open': 'WeKan ↗',
    'Settings': '{settings}', 'Exit': '{blockly-SHORTCUTS_ESCAPE}',
    'Log': '{continuous-backup-logs}', 'Storage': '{storage}', 'Language': '{language}',
    'Port': '{cloud-panel-database-port}', 'PublicURL': '{public} URL',
    'Running': '{continuous-backup-running}', 'Stopped': '{continuous-backup-stopped}',
    'Saved': '{email-to-card-saved} {login-setting-after-restart}',
    'DataDir': 'WRITABLE_PATH', 'Attachments': '{attachments}', 'Avatars': '{avatars}',
    'Folder': '↗ {webdav-folder}', 'Other': '{Database} · {instrumentation-other}',
    'Connection': 'URL / {path}', 'Token': '{api-import-token}',
    'KeepSecret': '{email-to-card-secret-saved}', 'Automatic': '{continuous-backup-engine-auto}',
    'Check': '{check-version}', 'Download': '{download}',
    'Install': '+ {OS} → WeKan', 'Remove': '− {OS} → WeKan',
    'DatabaseNote': '{storage} ≠ {database-migration}. {login-setting-after-restart}',
    'Off': '{webhooks-report-off}', 'Public': '{public}', 'Error': '{error}',
    'Database': '{Database}', 'Default': '{default}',
}


def catalogs():
    source = (ROOT / 'languages.js').read_text(encoding='utf-8')
    metadata = source.split('const languageMetadata = [', 1)[1].split('];', 1)[0]
    rows = json.loads('[' + metadata.strip().rstrip(',') + ']')
    loaders = dict(re.findall(r'"([^"]+)": \(\) => import\("\./data/([^"]+)\.i18n\.json"\)', source))
    if {row[0] for row in rows} != loaders.keys():
        raise ValueError('Desktop language list differs from the web loaders')
    for key, code, tag, name, rtl in sorted(rows, key=lambda row: row[3].casefold()):
        data = json.loads((ROOT / 'data' / (loaders[key] + '.i18n.json')).read_text(encoding='utf-8'))
        values = [template.format_map(data).strip() for template in LABELS.values()]
        if not all(values):
            raise ValueError('Empty desktop translation for ' + key)
        yield key, name, rtl, values


def quote(text):
    return "'" + ' '.join(text.splitlines()).replace("'", "''") + "'"


def generate():
    rows = list(catalogs())
    print('type TCaptionID = (' + ','.join('tx' + label for label in LABELS) + ');')
    print('  TDesktopLanguage = record')
    print('    Code, Name: string; RTL: Boolean; Labels: array[TCaptionID] of string;')
    print('  end;')
    print(f'const Catalog: array[0..{len(rows)-1}] of TDesktopLanguage = (')
    for i, (key, name, rtl, values) in enumerate(rows):
        print(f'  (Code:{quote(key)};Name:{quote(name)};RTL:{rtl};Labels:(')
        print(','.join(map(quote, values)) + '))' + (',' if i+1 < len(rows) else ');'))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    generate()
