"use strict";

const DEFAULT_LOCAL_DATABASE = "the_greggory_systems_and_strategy_firm_db_main";
const DEFAULT_REMOTE_DATABASE = "defaultdb";

function isLocalHost(host) {
  return ["localhost", "127.0.0.1", "::1"].includes(String(host || "").trim().toLowerCase());
}

function remoteSslOptions(mode) {
  const sslMode = String(mode || "REQUIRED").trim().toUpperCase();
  if (["DISABLED", "DISABLE", "FALSE", "0", "OFF"].includes(sslMode)) {
    throw new Error("Remote MySQL connections require TLS; set ssl-mode=REQUIRED or stronger.");
  }

  const ca = process.env.DB_CA_PEM ? process.env.DB_CA_PEM.replace(/\\n/g, "\n") : "";
  if (["VERIFY_CA", "VERIFY_IDENTITY"].includes(sslMode)) {
    if (!ca) {
      throw new Error("DB_CA_PEM is required when DB_SSL_MODE verifies the database certificate.");
    }
    return { minVersion: "TLSv1.2", ca };
  }

  if (!["REQUIRED", "PREFERRED"].includes(sslMode)) {
    throw new Error("DB SSL mode must be REQUIRED, VERIFY_CA, or VERIFY_IDENTITY.");
  }

  // Aiven's ssl-mode=REQUIRED encrypts the session without validating its CA.
  // For certificate validation, set DB_SSL_MODE=VERIFY_CA and provide DB_CA_PEM.
  return { minVersion: "TLSv1.2", rejectUnauthorized: false };
}

function parseDatabaseUrl(connectionString) {
  if (!connectionString) return null;

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid mysql:// connection URI.");
  }
  if (url.protocol !== "mysql:" && url.protocol !== "mysql2:") {
    throw new Error("DATABASE_URL must use the mysql:// or mysql2:// scheme.");
  }

  let user;
  let password;
  let uriDatabase;
  try {
    user = decodeURIComponent(url.username || "");
    password = decodeURIComponent(url.password || "");
    uriDatabase = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("DATABASE_URL contains invalid percent-encoding.");
  }

  const host = url.hostname;
  const database = uriDatabase || process.env.DB_NAME || DEFAULT_REMOTE_DATABASE;
  if (!host || !user || !database) {
    throw new Error("DATABASE_URL must include a hostname, username, and database name.");
  }

  const sslMode =
    url.searchParams.get("ssl-mode") ||
    url.searchParams.get("sslmode") ||
    process.env.DB_SSL_MODE ||
    (String(process.env.DB_SSL || "").toLowerCase() === "false" ? "DISABLED" : "REQUIRED");

  return {
    host,
    port: Number(url.port || 3306),
    user,
    password,
    database,
    ssl: remoteSslOptions(sslMode),
    label: host.endsWith(".aivencloud.com") ? "aiven-mysql" : "remote-mysql",
    connectTimeout: 15000,
  };
}

function localEndpoint() {
  const legacyHost = process.env.DB_HOST;
  const explicitLocalHost = String(process.env.DB_HOST_2 || "").trim();
  const host = explicitLocalHost || (isLocalHost(legacyHost) ? legacyHost : "127.0.0.1");

  if (!isLocalHost(host)) {
    throw new Error("Only local XAMPP MySQL is enabled for DB_HOST_2; set it to localhost or 127.0.0.1.");
  }

  const useLegacyValues = !explicitLocalHost && isLocalHost(legacyHost);
  return {
    host,
    port: Number(process.env.DB_PORT_2 || (useLegacyValues && process.env.DB_PORT) || 3306),
    user: process.env.DB_USER_2 || (useLegacyValues && process.env.DB_USER) || "root",
    password:
      process.env.DB_PASSWORD_2 !== undefined
        ? process.env.DB_PASSWORD_2
        : useLegacyValues && process.env.DB_PASSWORD !== undefined
          ? process.env.DB_PASSWORD
          : "",
    database:
      process.env.DB_NAME_2 ||
      (useLegacyValues && process.env.DB_NAME) ||
      DEFAULT_LOCAL_DATABASE,
    label: "xampp-local",
    connectTimeout: 10000,
  };
}

function remoteEndpointFromEnv(host) {
  const sslMode =
    process.env.DB_SSL_MODE ||
    (String(process.env.DB_SSL || "").toLowerCase() === "false" ? "DISABLED" : "REQUIRED");
  return {
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || DEFAULT_REMOTE_DATABASE,
    ssl: remoteSslOptions(sslMode),
    label: host.endsWith(".aivencloud.com") ? "aiven-mysql" : "remote-mysql",
    connectTimeout: 15000,
  };
}

function endpoints() {
  const connectionString = process.env.DATABASE_URL || process.env.AIVEN_DATABASE_URL;
  if (connectionString) return [parseDatabaseUrl(connectionString)];

  // DB_HOST_2 is an explicit local override used by XAMPP development tools.
  if (String(process.env.DB_HOST_2 || "").trim()) return [localEndpoint()];

  const host = String(process.env.DB_HOST || "").trim();
  if (host && !isLocalHost(host)) return [remoteEndpointFromEnv(host)];

  return [localEndpoint()];
}

function applicationEndpoints() {
  return endpoints();
}

function liveEndpoints() {
  // Keep endpoint selection asynchronous for server.js. The MySQL pool reports
  // actual reachability on query, preserving authentication and TLS errors.
  return Promise.resolve().then(applicationEndpoints);
}

function clean(endpoint) {
  const { label, ...options } = endpoint;
  return options;
}

function noMySqlEndpointError() {
  return Object.assign(
    new Error("No MySQL endpoint is configured. Set DATABASE_URL for Aiven or local DB_* settings for XAMPP."),
    { code: "DB_ENDPOINTS_NOT_CONFIGURED" },
  );
}

module.exports = {
  endpoints,
  applicationEndpoints,
  localEndpoint,
  liveEndpoints,
  clean,
  noMySqlEndpointError,
  DB_NAME: applicationEndpoints()[0].database,
};
