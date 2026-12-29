require('dotenv').config();
const mysql = require('mysql2/promise');
const { applicationEndpoints, clean } = require('../server/config/dbEndpoints');

(async () => {
  let conn;
  try {
    const [endpoint] = applicationEndpoints();
    conn = await mysql.createConnection(clean(endpoint));

    const [views] = await conn.query("SHOW FULL TABLES WHERE table_comment='VIEW' AND Tables_in_??? LIKE 'client_project_summary'", [endpoint.database]);
    console.log('[CHECK] client_project_summary view rows:', JSON.stringify(views));

    const [cols] = await conn.query("SELECT COLUMN_NAME, TABLE_NAME FROM information_schema.columns WHERE table_schema=? AND table_name='client_project_summary'", [endpoint.database]);
    console.log('[CHECK] columns in view:', cols.map(c => c.COLUMN_NAME).join(', '));
  } catch (e) {
    console.error('[CHECK] ERROR:', e.message);
  } finally {
    if (conn) await conn.end();
  }
})();