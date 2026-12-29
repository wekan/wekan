// Opens and writes monday.com's Excel workbook; what its rows mean is
// models/lib/mondayFormat.js. Server only: ExcelJS is a server dependency.

// Every sheet, in order, as { name, rows }: the board sheet first, then the
// "<board>-updates" sheet when the export has one. Rows keep their sheet
// positions (rows[0] is row 1, an empty row is []), and a date cell stays a
// Date, so its day is not lost to String(date)'s local time.
async function readMondayWorkbook(excelBase64) {
  if (typeof excelBase64 !== 'string' || !excelBase64) throw new Error('monday.com workbook is empty');
  const ExcelJS = require('@wekanteam/exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(excelBase64, 'base64'));
  return workbook.worksheets.map(sheet => {
    const rows = [];
    sheet.eachRow((row, number) => {
      while (rows.length < number - 1) rows.push([]);
      rows.push(row.values.slice(1));
    });
    return { name: sheet.name, rows };
  });
}

// A .xlsx Buffer from formatMondaySheets()'s { sheets }.
const { writeSheetWorkbook: writeMondayWorkbook } = require('./streamSheetWorkbook');

// The same workbook written to `stream` a page at a time
// (server/lib/streamSheetWorkbook.js).
const streamMondayWorkbook = (stream, pages) => require('./streamSheetWorkbook').streamSheetWorkbook(stream, pages);

module.exports = { readMondayWorkbook, writeMondayWorkbook, streamMondayWorkbook };
