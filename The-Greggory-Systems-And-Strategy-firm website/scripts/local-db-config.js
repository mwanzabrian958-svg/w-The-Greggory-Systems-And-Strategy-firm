"use strict";

require("dotenv").config();

const { localEndpoint, clean } = require("../server/config/dbEndpoints");
const endpoint = localEndpoint();

if (!endpoint) {
  throw new Error("Local XAMPP MySQL is not configured.");
}

module.exports = clean(endpoint);
