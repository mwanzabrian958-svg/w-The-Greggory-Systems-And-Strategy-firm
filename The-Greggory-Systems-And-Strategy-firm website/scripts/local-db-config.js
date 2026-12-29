"use strict";

require("dotenv").config();

const { applicationEndpoints, clean } = require("../server/config/dbEndpoints");
const endpoint = applicationEndpoints()[0];

if (!endpoint) {
  throw new Error("Local XAMPP MySQL is not configured.");
}

module.exports = clean(endpoint);
