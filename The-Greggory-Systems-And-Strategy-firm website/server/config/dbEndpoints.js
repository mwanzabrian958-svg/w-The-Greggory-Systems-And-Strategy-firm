"use strict";

const DEFAULT_DATABASE = "the_greggory_systems_and_strategy_firm_db_main";

function isLocalHost(host) {
  return ["localhost", "127.0.0.1", "::1"].includes(String(host || "").trim().toLowerCase());
}

function endpoints() {
  const legacyHost = process.env.DB_HOST;
  const explicitLocalHost = process.env.DB_HOST_2;
  const host = explicitLocalHost || (isLocalHost(legacyHost) ? legacyHost : "127.0.0.1");

  if (!isLocalHost(host)) {
    throw new Error("Only local XAMPP MySQL is enabled; DB_HOST_2 must be localhost or 127.0.0.1.");
  }

  const useLegacyValues = !explicitLocalHost && isLocalHost(legacyHost);
  const password = process.env.DB_PASSWORD_2 !== undefined
    ? process.env.DB_PASSWORD_2
    : useLegacyValues && process.env.DB_PASSWORD !== undefined
      ? process.env.DB_PASSWORD
      : "";

  return [{
    host,
    port: Number(process.env.DB_PORT_2 || (useLegacyValues && process.env.DB_PORT) || 3306),
    user: process.env.DB_USER_2 || (useLegacyValues && process.env.DB_USER) || "root",
    password,
    database:
      process.env.DB_NAME_2 ||
      (useLegacyValues && process.env.DB_NAME) ||
      DEFAULT_DATABASE,
    label: "xampp-local",
    connectTimeout: 10000,
  }];
}

function applicationEndpoints() {
  return endpoints();
}

function clean(endpoint) {
  const { label, ...options } = endpoint;
  return options;
}

function noMySqlEndpointError() {
  return Object.assign(
    new Error("Local XAMPP MySQL is not configured. Start MySQL in XAMPP and check the local DB_* settings."),
    { code: "DB_ENDPOINTS_NOT_CONFIGURED" },
  );
}

module.exports = {
  endpoints,
  applicationEndpoints,
  clean,
  noMySqlEndpointError,
  DB_NAME: endpoints()[0].database,
};
