const mysql = require('mysql2/promise');
const { applicationEndpoints, clean } = require('./dbEndpoints');

const [configuredEndpoint] = applicationEndpoints();
const endpoint = clean(configuredEndpoint);

module.exports = mysql.createPool({
  ...endpoint,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});
