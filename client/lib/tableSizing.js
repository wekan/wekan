// Table view uses the rendered page, including translated headings, linked
// dates and markdown rendered as text. Never scan cards outside the page.
export function boundedSize(value, row) {
  return Math.max(row ? 36 : 52, Math.min(row ? 1200 : 1600, Math.round(value)));
}

export function columnWidths(columns, available, saved = {}) {
  const widths = columns.map(({ key, heading, content }) => {
    if (Number.isFinite(saved?.[key])) return boundedSize(saved[key], false);
    const title = key === 'title';
    const minimum = title ? 260 : 72;
    const maximum = title ? 640 : key === 'labelsKey' ? 360 : 300;
    return Math.ceil(Math.min(maximum, Math.max(minimum, heading, content)));
  });
  const title = columns.findIndex(c => c.key === 'title');
  if (title >= 0 && !Number.isFinite(saved?.title)) {
    widths[title] += Math.max(0, available - widths.reduce((a, b) => a + b, 0));
  }
  return widths;
}

export function measureColumns(table) {
  const ctx = document.createElement('canvas').getContext('2d');
  const rows = [...table.querySelectorAll('tr.js-table-view-row')];
  const font = getComputedStyle(table);
  ctx.font = font.fontSize + ' ' + font.fontFamily;
  const textWidth = el => ctx.measureText(el.textContent.trim().slice(0, 200)).width;
  return [...table.tHead.rows[0].cells].map((th, index) => {
    const button = th.querySelector('[data-field]');
    const key = button?.dataset.field || 'edit';
    const heading = button ? textWidth(button) * 1.12 + 58 : 0;
    let content = 0;
    for (const row of rows) {
      const cell = row.cells[index];
      if (!cell) continue;
      let width = textWidth(cell) + 22;
      if (key === 'title') width = width * 1.1 + 48;
      if (key === 'edit') width += 22;
      if (key === 'labelsKey') width += 26 * cell.querySelectorAll('.card-label').length;
      if (key === 'membersKey' || key === 'assigneesKey') width += 38 * cell.querySelectorAll('a.name').length;
      if (cell.classList.contains('table-view-cell-date') && cell.textContent.trim()) width = Math.max(width, 188);
      content = Math.max(content, width);
    }
    return { key, heading, content };
  });
}
