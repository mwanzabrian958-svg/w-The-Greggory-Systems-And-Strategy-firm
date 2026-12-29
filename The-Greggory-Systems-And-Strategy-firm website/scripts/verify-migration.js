// Post-migration verification: local XAMPP table count and row counts.
require('dotenv').config();
const mysql = require('mysql2/promise');
const dbConfig = require('./local-db-config');
(async () => {
  const conn = await mysql.createConnection(dbConfig);
  const [tabs] = await conn.query(
    "SELECT table_name AS tName, table_type AS tType FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name"
  );
  console.log(`objects in ${dbConfig.database}:`, tabs.length);
  let total = 0;
  const populated = [];
  for (const row of tabs) {
    const t = row.tName || row.TNAME || row.table_name || row.TABLE_NAME;
    const ty = row.tType || row.TTYPE || row.table_type || row.TABLE_TYPE;
    if (ty !== 'BASE TABLE') { console.log('   (skip ' + ty + ' ' + t + ')'); continue; }
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM `' + t + '`');
    const c = Number(n);
    total += c;
    if (c > 0) populated.push(`${t}=${c}`);
  }
  console.log('base tables with rows:', populated.length);
  populated.forEach((p) => console.log('   ', p));
  console.log('TOTAL ROWS:', total);
  await conn.end();
})().catch((e) => {
  console.error('VERIFY FAILED:', e.code || e.message);
  process.exit(1);
});