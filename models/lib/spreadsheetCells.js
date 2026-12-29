// Each CSV format defines its own formula prefixes. Quote the resulting
// text according to RFC 4180 after guarding the prefix.
export function csvField(value, needsQuote) {
  let text = value === undefined || value === null ? '' : String(value);
  if (needsQuote.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// ExcelJS cell values may contain rich text, hyperlinks or formula results.
export function cellText(value) {
  if (value === undefined || value === null) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value === 'object') {
    // ExcelJS rich text, hyperlink and formula cells.
    if (Array.isArray(value.richText)) return value.richText.map(part => part.text || '').join('');
    if (value.text !== undefined) return cellText(value.text);
    if (value.result !== undefined) return cellText(value.result);
    return '';
  }
  return String(value).trim();
}
