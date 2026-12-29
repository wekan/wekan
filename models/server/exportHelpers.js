export function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', chunk => chunks.push(Buffer.from(chunk)));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export function exportLabel(i18n, language, key, fallback) {
  try {
    const translated = i18n.__(key, '', language);
    if (translated && translated !== key) return translated;
  } catch (error) { /* A missing bundle should not prevent an export. */ }
  return fallback;
}

export function formatExcelDate(value, timezone, dateFormat, formatDate) {
  if (!value) return '';
  const formatted = formatDate(value, dateFormat, true, timezone || 'UTC');
  if (!formatted) return '';
  return timezone ? formatted : `${formatted} UTC`;
}
