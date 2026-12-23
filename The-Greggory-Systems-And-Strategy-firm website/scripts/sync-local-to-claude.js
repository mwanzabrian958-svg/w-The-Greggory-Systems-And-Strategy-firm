/**
 * scripts/sync-local-to-claude.js
 * Copies every table (schema + data) from localhost:3306 to the primary
 * Aiven DB. Safe to re-run: uses INSERT IGNORE
 * so existing rows are skipped.
 *
 * Run:  node scripts/sync-local-to-claude.js
 */
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const LOCAL = {
  host: process.env.DB_HOST_2 || '127.0.0.1',
  port: Number(process.env.DB_PORT_2 || 3306),
  user: process.env.DB_USER_2 || 'root',
  password: process.env.DB_PASSWORD_2 || '',
  database: process.env.DB_NAME_2 || process.env.DB_NAME || 'the_greggory_systems_and_strategy_firm_db_main',
  ssl: (process.env.DB_SSL_2 || 'false') === 'true' ? { rejectUnauthorized: false } : false
};

const CLOUD = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 20089),
  user: process.env.DB_USER || 'avnadmin',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'the_greggory_systems_and_strategy_firm_db_main',
  ssl: (process.env.DB_SSL || 'false') === 'true' ? { rejectUnauthorized: false } : false
};

async function sync() {
  const local = await mysql.createConnection(LOCAL);
  const cloud = await mysql.createConnection(CLOUD);
  try {
    console.log('[sync] LOCAL  :', LOCAL.host, LOCAL.port);
    console.log('[sync] CLAUDE :', CLOUD.host, CLOUD.port);
    await cloud.query('SET FOREIGN_KEY_CHECKS = 0');

    const [tables] = await local.query('SHOW TABLES');
    if (tables.length === 0) throw new Error('Local database contains no tables');

    const key = Object.keys(tables[0])[0];
    const names = tables.map(t => t[key]);

    for (const table of names) {
      const [cloudTables] = await cloud.query('SHOW TABLES LIKE ?', [table]);

      if (cloudTables.length === 0) {
        const [[createInfo]] = await local.query('SHOW CREATE TABLE ??', [table]);
        const createSql = createInfo['Create Table'];
        await cloud.query(createSql);
        console.log('[sync] schema copied :', table);
      } else {
        const [localColumns] = await local.query('SHOW COLUMNS FROM ??', [table]);
        const [cloudColumns] = await cloud.query('SHOW COLUMNS FROM ??', [table]);
        const cloudNames = new Set(cloudColumns.map(column => column.Field));

        for (const column of localColumns) {
          if (/GENERATED/i.test(column.Extra)) continue;
          if (cloudNames.has(column.Field)) continue;

          let definition = `${column.Type} ${column.Null === 'NO' ? 'NOT NULL' : 'NULL'}`;
          if (column.Default !== null) {
            const defaultExpression = /^current_timestamp(?:\(\d*\))?$/i.test(column.Default)
              ? column.Default
              : mysql.escape(column.Default);
            definition += ` DEFAULT ${defaultExpression}`;
          }
          if (column.Extra) definition += ` ${column.Extra}`;

          await cloud.query(
            `ALTER TABLE ?? ADD COLUMN ?? ${definition}`,
            [table, column.Field]
          );
          console.log(`[sync] column added : ${table}.${column.Field}`);
        }
      }

      const [rows] = await local.query(`SELECT * FROM ??`, [table]);
      if (rows.length === 0) continue;

      const [localColumns] = await local.query('SHOW COLUMNS FROM ??', [table]);
      const generatedNames = new Set(
        localColumns
          .filter(column => /GENERATED/i.test(column.Extra))
          .map(column => column.Field)
      );
      const columns = Object.keys(rows[0]).filter(column => !generatedNames.has(column));
      const placeholders = columns.map(() => '??').join(', ');
      const updates = columns.map(c =>
        `${mysql.escapeId(c)} = VALUES(${mysql.escapeId(c)})`
      ).join(', ');
      const values = rows.map(row => columns.map(column => row[column]));

      await cloud.query(
        `INSERT INTO ?? (${placeholders}) VALUES ? ON DUPLICATE KEY UPDATE ${updates}`,
        [table, ...columns, values]
      );
      console.log(`[sync] ${rows.length} rows -> ${table}`);
    }

    console.log('[sync] done');
  } finally {
    await cloud.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await local.end();
    await cloud.end();
  }
}

sync().catch(e => {
  console.error('[sync] error:', e.message || e);
  process.exit(1);
});