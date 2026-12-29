const mysql = require('mysql2');
const { applicationEndpoints, clean } = require('../../server/config/dbEndpoints');

const [configuredEndpoint] = applicationEndpoints();
const endpoint = clean(configuredEndpoint);

const db = mysql.createPool({
  ...endpoint,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  multipleStatements: true,
  connectTimeout: 10000,
});

module.exports = db;
