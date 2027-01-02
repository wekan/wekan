"""Embed the settings bridge and the shared dashboard translations."""
import json
from pathlib import Path
from languages import LABELS, catalogs

print('static const char bridge[] =')
for line in Path('openbsd-settings.cjs').read_text().splitlines(True):
    print(json.dumps(line))
print(';')
print('enum { ' + ', '.join('tx' + label for label in LABELS) + ', txCount };')
print('static const struct { const char *code, *name, *labels[txCount]; } langs[] = {')
for code, name, _, labels in catalogs():
    print('{%s,%s,{%s}},' % (json.dumps(code), json.dumps(name, ensure_ascii=False),
          ','.join(json.dumps(value, ensure_ascii=False) for value in labels)))
print('};')

# The existing favicon contains one bottom-up, 24-bit Windows bitmap.
icon = Path('../../public/favicon.ico').read_bytes()
if icon[6:8] != bytes([48, 48]) or icon[12:14] != bytes([24, 0]):
    raise ValueError('Expected the 48x48 BGR favicon')
start = int.from_bytes(icon[18:22], 'little') + 40
print('static const unsigned long icon[] = {24,24,')
for y in range(47, 0, -2):
    for x in range(0, 48, 2):
        pos = start + (48 * y + x) * 3
        print('0xff%02x%02x%02x,' % tuple(reversed(icon[pos:pos+3])))
print('};')
