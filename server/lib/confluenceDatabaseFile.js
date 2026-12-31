'use strict';

const { Parser } = require('htmlparser2');
const Papa = require('papaparse');

// Read cell text only. Image URLs can contain bearer tokens.
async function readDatabaseFile(stream, html) {
  let name = 'Confluence';
  let headers;
  const results = [];
  const selects = new Set();
  function add(row) {
    if (!row.some(value => value.trim())) return;
    if (!headers) {
      headers = row;
      if (headers.length < 2 || headers.length > 500) throw new Error('Invalid Confluence database header.');
      return;
    }
    if (row.length !== headers.length || results.length >= 10000) throw new Error('Invalid Confluence database row.');
    const values = {};
    row.forEach((value, i) => { if (value) values[i] = { value }; });
    results.push({ id: String(results.length + 1), values });
  }
  if (html) {
    let row, cell, title, inside = false;
    const parser = new Parser({
      onopentag(tag, attrs) {
        if (tag === 'title') title = '';
        if (tag === 'table') inside = /\bconfluenceTable\b/.test(attrs.class);
        if (!inside) return;
        if (tag === 'tr') row = [];
        if (row && (tag === 'th' || tag === 'td')) cell = '';
        if (row && /\bnct-databases-value-select\b/.test(attrs.class)) selects.add(row.length);
        if (cell !== undefined && tag === 'br') cell += '\n';
      },
      ontext(text) {
        if (title !== undefined) title += text;
        if (cell !== undefined) cell += text;
      },
      onclosetag(tag) {
        if (tag === 'title') { name = title.trim() || name; title = undefined; }
        if (tag === 'table') inside = false;
        if (!inside || !row) return;
        if (tag === 'td' || tag === 'th') { row.push(cell.trim()); cell = undefined; }
        if (tag === 'tr') { add(row); row = undefined; }
      },
    });
    for await (const chunk of stream) parser.write(chunk);
    parser.end();
  } else {
    const csv = Papa.parse(Papa.NODE_STREAM_INPUT, { delimiter: ',', skipEmptyLines: true });
    stream.on('error', error => csv.destroy(error));
    for await (const row of stream.pipe(csv)) add(row);
  }
  if (!results.length) throw new Error('No Confluence database entries.');
  const fields = headers.map((header, i) => ({
    id: String(i), name: header.replace(/^\uFEFF/, '').trim(),
    type: selects.has(i) ? 'select' : 'text',
  }));
  return { database: { name, file: true }, fields, results };
}

module.exports = { readDatabaseFile };
