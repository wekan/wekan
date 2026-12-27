'use strict';

// An empty SQLite filename creates a private temporary database. SQLite can
// spill pages to disk and removes the database on close, including on errors.
// Never attach the application's database or use user-provided table names.
const { serialize, deserialize } = require('node:v8');

function fileAuditIndex() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync('');
  let serial = 0;
  try {
    db.exec('PRAGMA cache_size=-4096; PRAGMA temp_store=FILE; PRAGMA synchronous=OFF; BEGIN');
  } catch (error) {
    db.close();
    throw error;
  }

  function table(codec = { serialize, deserialize }) {
    const name = 'records' + serial++;
    db.exec('CREATE TABLE ' + name + ' (k TEXT UNIQUE, v BLOB)');
    const write = db.prepare('INSERT OR REPLACE INTO ' + name + ' VALUES (?, ?)');
    const read = db.prepare('SELECT v FROM ' + name + ' WHERE k=?');
    const exists = db.prepare('SELECT 1 FROM ' + name + ' WHERE k=?');
    const scan = db.prepare('SELECT k,v FROM ' + name + ' ORDER BY rowid');
    const clear = db.prepare('DELETE FROM ' + name);
    const count = db.prepare('SELECT COUNT(*) AS n FROM ' + name);
    return {
      clear() { clear.run(); },
      get size() { return count.get().n; },
      has(key) { return !!exists.get(String(key)); },
      get(key) {
        const row = read.get(String(key));
        return row && codec.deserialize(row.v);
      },
      set(key, value) { write.run(String(key), codec.serialize(value)); },
      add(key) { write.run(String(key), null); },
      *values() {
        for (const row of scan.iterate()) yield codec.deserialize(row.v);
      },
      *[Symbol.iterator]() {
        for (const row of scan.iterate()) yield [row.k, codec.deserialize(row.v)];
      },
    };
  }

  // Store individual matches, even for thousands of identical empty files
  // or a large GridFS object. Never materialize the full group in JS.
  function pairs() {
    const name = 'pairs' + serial++;
    db.exec('CREATE TABLE ' + name + ' (k TEXT, v TEXT, PRIMARY KEY(k,v)) WITHOUT ROWID');
    const insert = db.prepare('INSERT OR IGNORE INTO ' + name + ' VALUES (?,?)');
    const read = db.prepare('SELECT v FROM ' + name + ' WHERE k=? LIMIT ?');
    const keys = db.prepare('SELECT k, COUNT(*) AS n FROM ' + name + ' GROUP BY k');
    const stats = db.prepare('SELECT COUNT(*) AS n, MAX(CAST(v AS INTEGER)) AS last FROM ' + name + ' WHERE k=?');
    return {
      add(key, value) { return insert.run(String(key), String(value)).changes > 0; },
      *get(key, limit = -1) {
        for (const row of read.iterate(String(key), limit)) yield row.v;
      },
      groups() { return keys.iterate(); },
      stats(key) { return stats.get(String(key)); },
    };
  }
  return { table, pairs, close() { db.close(); } };
}

module.exports = { fileAuditIndex };
