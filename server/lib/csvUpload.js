// Server-only file size check and disk read before shared CSV/TSV parsing.
import { parseCsvImportText } from '/models/lib/csvImportMapping';

const MAX_TEXT_BYTES = 256 * 1024 * 1024;

export async function readCsvUploadRows(file) {
  const fs = require('fs');
  const { size } = await fs.promises.stat(file);
  if (size > MAX_TEXT_BYTES) {
    const error = new Error(`A CSV file is read as one text, at most ${MAX_TEXT_BYTES} bytes`);
    error.code = 'import-too-large';
    throw error;
  }
  return parseCsvImportText(await fs.promises.readFile(file, 'utf8'));
}
