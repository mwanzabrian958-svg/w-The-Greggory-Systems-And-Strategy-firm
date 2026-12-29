#!/usr/bin/env node
/**
 * Schema sync — keeps the deployed database structurally identical to the
 * local XAMPP database (the one visible in phpMyAdmin).
 *
 * Two modes:
 *   node scripts/sync-db-schema.js --capture
 *       Reads the LOCAL database and writes a full schema manifest to
 *       database/schema-sync.json. Run on the dev machine whenever the
 *       phpMyAdmin schema changes, then commit the manifest.
 *
 *   node scripts/sync-db-schema.js
 *       Applies the manifest to the configured local XAMPP database.
 *       Idempotent: creates only missing tables, adds only missing columns,
 *       and never changes row data.
 */
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

require("dotenv").config();

const {
  applicationEndpoints: dbEndpoints,
  noMySqlEndpointError,
} = require("../server/config/dbEndpoints");

const DB = dbEndpoints()[0]?.database;
if (!DB) throw noMySqlEndpointError();
const MANIFEST = path.join(__dirname, "..", "database", "schema-sync.json");

// Columns the application code requires on mpesa_transactions, independent of
// any dump/schema drift (mirrors scripts/migrate-mpesa-columns.js).
const MPESA_REQUIRED = {
  merchant_request_id: "VARCHAR(100)",
  checkout_request_id: "VARCHAR(100)",
  invoice_id: "BIGINT NULL",
  project_id: "BIGINT NULL",
  currency: "VARCHAR(3) DEFAULT 'KES'",
  result_code: "INT",
  result_desc: "VARCHAR(255)",
  completion_time: "TIMESTAMP NULL",
  payment_method: "ENUM('paybill','till_number','buy_goods') DEFAULT 'paybill'",
  business_number: "VARCHAR(20) DEFAULT '174379'",
  account_reference: "VARCHAR(255)",
  client_id: "BIGINT",
  client_name: "VARCHAR(255)",
  client_email: "VARCHAR(255)",
  reconciled: "BOOLEAN DEFAULT FALSE",
  reconciled_at: "TIMESTAMP NULL",
  reconciled_by: "BIGINT NULL",
  reconciliation_notes: "TEXT",
  mpesa_receipt: "VARCHAR(50)",
  updated_at: "TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
  updated_by: "BIGINT",
};

// Columns the application code requires on `users`, independent of manifest
// freshness — the same list capture() folds into the manifest.
//
// WHY THIS EXISTS: the committed manifest may predate these columns, and the
// SQL dump may not include them.
// register does `INSERT INTO users (... auth_token ...)`, login does
// `UPDATE users SET auth_token = ? ...`, and authenticateUser/clientAuth read
// that column as the legacy token fallback — so a users table without it
// answers EVERY signup and every login with
//   500 {"success":false,"message":"Unknown column 'auth_token' in 'field list'"}
// Adding them here means the boot-time sync heals that on any database it is
// pointed at, instead of only on the machine that ran --capture.
const USERS_CODE_COLUMNS = {
  name: "users",
  columns: [
    { name: "auth_token", def: "varchar(255)" },
    { name: "last_login_at", def: "timestamp NULL" },
    { name: "last_login_ip", def: "varchar(45)" },
    { name: "primary_role", def: "varchar(50)" },
    { name: "role", def: "varchar(50)" },
    { name: "phone_number", def: "varchar(20)" },
    { name: "profile_photo_blob", def: "longblob" },
    { name: "profile_photo_mime_type", def: "varchar(100)" },
    { name: "profile_photo_file_name", def: "varchar(255)" },
    // WhatsApp portal/APK verification codes (backend/routes/whatsappAuth.js):
    // request-code stores the SHA-256 hash + expiry, verify-code burns them.
    { name: "whatsapp_verified", def: "BOOLEAN DEFAULT FALSE" },
    { name: "whatsapp_auth_key", def: "VARCHAR(10) DEFAULT NULL" },
    { name: "whatsapp_code_hash", def: "VARCHAR(64) DEFAULT NULL" },
    { name: "whatsapp_code_expires", def: "DATETIME DEFAULT NULL" },
    { name: "whatsapp_code_attempts", def: "TINYINT UNSIGNED NOT NULL DEFAULT 0" },
    { name: "whatsapp_code_sent_at", def: "DATETIME DEFAULT NULL" },
  ],
};

// Validate the configured local database once before applying the manifest.
let _resolved;
async function resolveEndpoint() {
  if (_resolved) return _resolved;
  const configuredEndpoints = dbEndpoints();
  if (configuredEndpoints.length === 0) throw noMySqlEndpointError();
  const { label, ...opts } = configuredEndpoints[0];
  const probe = await mysql.createConnection({ ...opts, database: DB, connectTimeout: 4000 });
  await probe.end();
  _resolved = opts;
  console.log(`[sync] using local XAMPP database ${DB}`);
  return _resolved;
}

async function baseConfig() {
  const cfg = await resolveEndpoint();
  return { ...cfg, connectTimeout: 15000 };
}

async function targetConfig() {
  const cfg = await baseConfig();
  return { ...cfg, database: DB };
}

async function ensureDatabase(cfg) {
  const connection = await mysql.createConnection(cfg);
  await connection.end();
}

// Build a column definition from information_schema metadata. Generated
// columns (VIRTUAL/STORED GENERATED) are skipped by the caller — they carry
// their own expressions inside SHOW CREATE TABLE.
function buildDef(c) {
  const type = String(c.COLUMN_TYPE || "").toLowerCase();
  const nullable = c.IS_NULLABLE === "NO" ? " NOT NULL" : "";
  let dflt = "";
  const d = c.COLUMN_DEFAULT;
  if (d !== null && d !== undefined) {
    const s = String(d);
    if (/^null$/i.test(s)) dflt = ""; // MariaDB reports "NULL" for no default
    else if (/^current_timestamp/i.test(s)) dflt = " DEFAULT CURRENT_TIMESTAMP";
    else if (/^-?\d+(\.\d+)?$/.test(s)) dflt = ` DEFAULT ${s}`;
    else if (/^'.*'$/.test(s)) dflt = ` DEFAULT ${s}`; // MariaDB pre-quotes literals
    else dflt = ` DEFAULT '${s.replace(/'/g, "''")}'`;
  }
  const extra = String(c.EXTRA || "");
  const onUpd = /on update/i.test(extra) ? " ON UPDATE CURRENT_TIMESTAMP" : "";
  const ai = /auto_increment/i.test(extra) ? " AUTO_INCREMENT" : "";
  return `${type}${nullable}${dflt}${onUpd}${ai}`;
}

async function capture() {
  // Was `{ ...(await baseConfig()), database: DB }`, which kept whatever TLS the
  // endpoint had — correct, but it also meant this function silently ignored the
  // SSL resolution every other path goes through. Use targetConfig() so capture
  // and apply are guaranteed to talk to the server the same way.
  const conn = await mysql.createConnection(await targetConfig());
  const [tabs] = await conn.query(
    "SELECT TABLE_NAME name FROM information_schema.tables WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
    [DB]
  );
  const tables = {};
  for (const t of tabs) {
    const name = t.name || t.NAME;
    const [create] = await conn.query(`SHOW CREATE TABLE \`${name}\``);
    const ddl = create[0]["Create Table"];
    const [cols] = await conn.query(
      "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA FROM information_schema.columns WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION",
      [DB, name]
    );
    const columns = cols
      .filter((c) => !/(virtual|stored)\s+generated/i.test(String(c.EXTRA || "")))
      .map((c) => ({ name: c.COLUMN_NAME, def: buildDef(c) }));
    tables[name] = { create: ddl, columns };
  }
  await conn.end();
  // Code-required users columns are declared once at module scope
  // (USERS_CODE_COLUMNS) and used by BOTH this capture step and apply(), so a
  // manifest can never be written without the columns apply() would add.
  if (USERS_CODE_COLUMNS.columns) {
    const existingCols = new Set((tables["users"] && tables["users"].columns || []).map((c) => c.name));
    for (const col of USERS_CODE_COLUMNS.columns) {
      if (!existingCols.has(col.name)) {
        (tables["users"] = tables["users"] || { create: null, columns: [] }).columns.push(col);
      }
    }
  }
  const manifest = {
    generatedAt: new Date().toISOString(),
    source: "local XAMPP (phpMyAdmin) database",
    database: DB,
    tables,
  };
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  console.log(
    `[sync] captured ${Object.keys(tables).length} tables -> ${path.relative(process.cwd(), MANIFEST)}`
  );
}

async function apply() {
  if (!fs.existsSync(MANIFEST)) {
    console.log("[sync] no manifest found - skipping (run --capture on the dev machine)");
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  await ensureDatabase(await targetConfig());
  const conn = await mysql.createConnection(await targetConfig());
  const [tabs] = await conn.query(
    "SELECT TABLE_NAME name FROM information_schema.tables WHERE TABLE_SCHEMA = ?",
    [DB]
  );
  const existing = new Set(tabs.map((t) => t.name || t.NAME));
  let created = 0;
  let addedCols = 0;
  const errors = [];
  await conn.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const [name, def] of Object.entries(manifest.tables)) {
    try {
      if (!existing.has(name)) {
        await conn.query(def.create);
        created++;
        existing.add(name);
        console.log(`[sync] created table ${name}`);
      }
    } catch (e) {
      errors.push(`create ${name}: ${e.message}`);
    }
  }
  for (const [name, def] of Object.entries(manifest.tables)) {
    if (!existing.has(name)) continue;
    let have;
    try {
      const [c] = await conn.query(`SHOW COLUMNS FROM \`${name}\``);
      have = new Set(c.map((r) => r.Field));
    } catch (e) {
      errors.push(`show columns ${name}: ${e.message}`);
      continue;
    }
    for (const col of def.columns || []) {
      if (have.has(col.name)) continue;
      if (/^(case|when|then|else|end)$/i.test(col.name)) {
        console.log(`[sync] skipped suspicious column ${name}.${col.name}`);
        continue;
      }
      try {
        await conn.query(`ALTER TABLE \`${name}\` ADD COLUMN \`${col.name}\` ${col.def}`);
        addedCols++;
      } catch (e) {
        errors.push(`add ${name}.${col.name}: ${e.message}`);
      }
    }
  }
  // Code-required mpesa columns, independent of manifest freshness.
  try {
    const [c] = await conn.query("SHOW COLUMNS FROM `mpesa_transactions`");
    const have = new Set(c.map((r) => r.Field));
    for (const [n, d] of Object.entries(MPESA_REQUIRED)) {
      if (have.has(n)) continue;
      await conn.query(`ALTER TABLE \`mpesa_transactions\` ADD COLUMN \`${n}\` ${d}`);
      addedCols++;
    }
  } catch (e) {
    if (!/doesn't exist/i.test(e.message)) errors.push(`mpesa_transactions: ${e.message}`);
  }
  // Code-required users columns, independent of manifest freshness — same list
  // capture() folds into the manifest. Without this, a users table provisioned
  // from the SQL dump has no auth_token and every register/login answers 500
  // "Unknown column 'auth_token' in 'field list'" (the exact failure this fixes:
  // signup and sign-in were both dead until the column existed).
  try {
    const [c] = await conn.query("SHOW COLUMNS FROM `users`");
    const have = new Set(c.map((r) => r.Field));
    for (const col of USERS_CODE_COLUMNS.columns) {
      if (have.has(col.name)) continue;
      await conn.query(`ALTER TABLE \`users\` ADD COLUMN \`${col.name}\` ${col.def}`);
      addedCols++;
    }
  } catch (e) {
    errors.push(`users: ${e.message}`);
  }
  // Code-required tables missing from the seed dump and captured manifest.
  // CREATE TABLE IF NOT EXISTS is idempotent and never touches existing data.
  const CODE_REQUIRED_TABLES = [
    {
      name: 'testimonials',
      create: `CREATE TABLE IF NOT EXISTS testimonials (
  id BIGINT NOT NULL AUTO_INCREMENT,
  quote TEXT NOT NULL,
  author_name VARCHAR(255) NOT NULL,
  author_role VARCHAR(255) NULL,
  author_company VARCHAR(255) NULL,
  rating INT NOT NULL DEFAULT 5,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT NULL,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_posts_public (status, is_active, deleted_at),
  KEY idx_posts_sort (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    },
    {
      name: 'portfolio_items',
      create: `CREATE TABLE IF NOT EXISTS portfolio_items (
  id BIGINT NOT NULL AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  client_name VARCHAR(255) NULL,
  sector VARCHAR(160) NULL,
  summary VARCHAR(500) NULL,
  body MEDIUMTEXT NULL,
  image_url VARCHAR(512) NULL,
  outcomes TEXT NULL,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  sort_order INT NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by BIGINT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by BIGINT NULL,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_posts_public (status, is_active, deleted_at),
  KEY idx_posts_sort (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    },
    {
      name: 'portfolio_media',
      create: `CREATE TABLE IF NOT EXISTS portfolio_media (
  id BIGINT NOT NULL AUTO_INCREMENT,
  portfolio_id BIGINT NOT NULL,
  media_type ENUM('image','video') NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  file_data MEDIUMBLOB NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_portfolio_media_parent (portfolio_id, sort_order),
  CONSTRAINT fk_portfolio_media_parent FOREIGN KEY (portfolio_id)
    REFERENCES portfolio_items (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    },
    {
      name: 'crm_contacts',
      create: `CREATE TABLE IF NOT EXISTS crm_contacts (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) DEFAULT NULL,
  phone VARCHAR(50) DEFAULT NULL,
  company VARCHAR(255) DEFAULT NULL,
  status VARCHAR(50) DEFAULT 'lead',
  notes TEXT DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    },
    {
      name: 'management_info',
      create: `CREATE TABLE IF NOT EXISTS management_info (
  id BIGINT NOT NULL AUTO_INCREMENT,
  company_id BIGINT NOT NULL,
  station_manager VARCHAR(200) DEFAULT 'Not specified',
  service_area VARCHAR(500) DEFAULT 'Not specified',
  base_location VARCHAR(500) DEFAULT 'Not specified',
  updated_by BIGINT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_management_company (company_id),
  KEY idx_management_company (company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    },
  ];
  for (const t of CODE_REQUIRED_TABLES) {
    try {
      await conn.query(t.create);
    } catch (e) {
      errors.push(`create ${t.name}: ${e.message}`);
    }
  }

  await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  await conn.end();
  console.log(
    `[sync] done - tables created: ${created}, columns added: ${addedCols}${errors.length ? `, ERRORS: ${errors.length}` : ""}`
  );
  errors.forEach((e) => console.error(`[sync]   !! ${e}`));
  // Never block the server boot on schema sync problems.
}

(async () => {
  try {
    if (process.argv.includes("--capture")) {
      await capture();
    } else {
      await apply();
    }
    process.exit(0);
  } catch (e) {
    console.error("[sync] ERROR:", e.message);
    process.exitCode = 1;
  }
})();
