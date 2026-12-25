#!/bin/bash
# Called after release-website.sh has installed the versioned API archive.
set -euo pipefail

python3 - "${1:?website directory required}" "${2:?version required}" <<'PYTHON'
from pathlib import Path
import re
import sys

api = Path(sys.argv[1]) / 'api'
tag = 'v' + sys.argv[2]
if not re.fullmatch(r'v[0-9]+(?:\.[0-9]+){1,2}', tag):
    raise SystemExit(f'Invalid API version {tag}')
for filename in ('index.html', 'wekan.yml'):
    path = api / tag / filename
    if not path.is_file() or not path.stat().st_size:
        raise SystemExit(f'Missing API documentation at {path}')

page = api / 'index.html'
html, count = re.subn(r'<a href="v[0-9.]+/">v[0-9.]+</a>',
                      f'<a href="{tag}/">{tag}</a>', page.read_text())
if count != 1:
    raise SystemExit(f'Expected one current API link in {page}, found {count}')
page.write_text(html)
PYTHON
