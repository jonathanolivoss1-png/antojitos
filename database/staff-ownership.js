'use strict';

const { randomUUID } = require('node:crypto');

// Stable even when a deleted account's numeric ID is reused after a restore.
// No FK to a live account: deletion must not remove or reassign history.
async function migrateAccounts(pg, db) {
  if (pg) {
    await pg.query(`
      ALTER TABLE meseros_usuarios ADD COLUMN IF NOT EXISTS personal_uid TEXT;
      ALTER TABLE meseros_usuarios ALTER COLUMN personal_uid SET DEFAULT gen_random_uuid()::text;
      UPDATE meseros_usuarios SET personal_uid = gen_random_uuid()::text WHERE personal_uid IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS meseros_uid_unique ON meseros_usuarios(personal_uid);
    `);
    return;
  }
  db.transaction(() => {
    if (!db.pragma('table_info(meseros_usuarios)').some(c => c.name === 'personal_uid')) {
      db.exec('ALTER TABLE meseros_usuarios ADD COLUMN personal_uid TEXT');
    }
    const update = db.prepare('UPDATE meseros_usuarios SET personal_uid = ? WHERE id = ?');
    for (const { id } of db.prepare('SELECT id FROM meseros_usuarios WHERE personal_uid IS NULL').all()) {
      update.run(randomUUID(), id);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS meseros_uid_unique ON meseros_usuarios(personal_uid)');
  }).immediate();
}

function migrateLocalOrders(db) {
  db.transaction(() => {
    for (const table of ['pedidos', 'pedidos_archivados']) {
      const columns = db.pragma(`table_info(${table})`);
      for (const field of ['personal_uid', 'personal_nombre']) {
        if (!columns.some(column => column.name === field)) {
          db.exec(`ALTER TABLE ${table} ADD COLUMN ${field} TEXT`);
        }
      }
      db.exec(`CREATE INDEX IF NOT EXISTS ${table}_personal_fecha ON ${table}(personal_uid, fecha)
        WHERE personal_uid IS NOT NULL`);
    }
  }).immediate();
}

async function migrateOrders(pg, db) {
  if (!pg) return migrateLocalOrders(db);
  await pg.query(`
    ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS personal_uid TEXT,
      ADD COLUMN IF NOT EXISTS personal_nombre TEXT;
    ALTER TABLE pedidos_archivados ADD COLUMN IF NOT EXISTS personal_uid TEXT,
      ADD COLUMN IF NOT EXISTS personal_nombre TEXT;
    CREATE INDEX IF NOT EXISTS pedidos_personal_fecha ON pedidos(personal_uid, fecha)
      WHERE personal_uid IS NOT NULL;
    CREATE INDEX IF NOT EXISTS pedidos_archivados_personal_fecha
      ON pedidos_archivados(personal_uid, fecha) WHERE personal_uid IS NOT NULL;
  `);
}

module.exports = { migrateAccounts, migrateOrders, migrateLocalOrders };
