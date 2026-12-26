'use strict';

// The bundled FerretDB v1 SQLite backend maps Full to VACUUM on the
// database containing the collection. Run once, never once per collection.
async function usesSqlite(db) {
  const info = await db.command({ buildInfo: 1 });
  if (!info.ferretdbVersion) return false;
  const warnings = await db.admin().command({ getLog: 'startupWarnings' });
  return warnings.log.some(line => {
    try {
      const row = JSON.parse(line);
      return row.id === 42000 && /^Powered by FerretDB .+ and SQLite [0-9]/.test(row.msg);
    } catch (_) {
      return false;
    }
  });
}

async function compactSqlite(db) {
  if (!await usesSqlite(db)) throw new Error('not-sqlite');
  await db.command({ compact: 'boards', force: true });
}

module.exports = { usesSqlite, compactSqlite };
