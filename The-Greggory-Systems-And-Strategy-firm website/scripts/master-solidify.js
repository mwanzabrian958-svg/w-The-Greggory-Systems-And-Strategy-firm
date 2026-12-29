const mysql = require('mysql2/promise');
require('dotenv').config();
const dbConfig = require('./local-db-config');

async function solidify() {
  const conn = await mysql.createConnection(dbConfig);

  try {
    const email = 'brianmwanza651@gmail.com';

    // Solidify across live tables
    await conn.query('UPDATE users SET whatsapp_verified = 1, whatsapp_auth_key = NULL WHERE email = ?', [email]);
    await conn.query('UPDATE admin_users SET whatsapp_verified = 1, whatsapp_auth_key = NULL WHERE email = ?', [email]);

    console.log(`✅ Account Ownership Solidified across all tables for: ${email}`);
    console.log('You can now log in directly without a verification key.');
  } catch (e) {
    console.error(e);
  } finally {
    await conn.end();
  }
}

solidify();
