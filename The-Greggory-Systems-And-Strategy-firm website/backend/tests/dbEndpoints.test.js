const test = require('node:test');
const assert = require('node:assert/strict');

const envKeys = [
  'DATABASE_URL', 'AIVEN_DATABASE_URL', 'DB_SSL_MODE', 'DB_CA_PEM',
  'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
  'DB_HOST_2', 'DB_PORT_2', 'DB_USER_2', 'DB_PASSWORD_2', 'DB_NAME_2',
];
const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
for (const key of envKeys) delete process.env[key];

const { DB_NAME, endpoints, applicationEndpoints, clean } =
  require('../../server/config/dbEndpoints');

test('only returns the configured local XAMPP endpoint', () => {
  Object.assign(process.env, {
    DB_HOST: 'mysql.remote.example',
    DB_PORT: '24567',
    DB_USER: 'cloud-user',
    DB_PASSWORD: 'cloud-password',
    DB_NAME: 'remote_database',
    DB_HOST_2: '127.0.0.1',
    DB_PORT_2: '3307',
    DB_USER_2: 'xampp-user',
    DB_PASSWORD_2: '',
    DB_NAME_2: 'the_greggory_systems_and_strategy_firm_db_main',
  });

  const [endpoint] = applicationEndpoints();
  assert.deepEqual(endpoints(), applicationEndpoints());
  assert.equal(applicationEndpoints().length, 1);
  assert.deepEqual(
    { host: endpoint.host, port: endpoint.port, user: endpoint.user, password: endpoint.password, database: endpoint.database },
    {
      host: '127.0.0.1',
      port: 3307,
      user: 'xampp-user',
      password: '',
      database: 'the_greggory_systems_and_strategy_firm_db_main',
    },
  );
  assert.equal(endpoint.label, 'xampp-local');
  assert.deepEqual(clean(endpoint), {
    host: '127.0.0.1',
    port: 3307,
    user: 'xampp-user',
    password: '',
    database: 'the_greggory_systems_and_strategy_firm_db_main',
    connectTimeout: 10000,
  });
});

test('remote hosts are never accepted as the XAMPP endpoint', () => {
  process.env.DB_HOST_2 = 'remote.example.net';
  assert.throws(() => endpoints(), /Only local XAMPP MySQL is enabled/);
});

test('uses local DB_HOST settings for the XAMPP application database', () => {
  for (const key of envKeys) delete process.env[key];
  Object.assign(process.env, {
    DB_HOST: 'localhost',
    DB_PORT: '3307',
    DB_USER: 'xampp-user',
    DB_PASSWORD: 'local-password',
    DB_NAME: 'existing_xampp_db',
  });

  const [endpoint] = endpoints();
  assert.deepEqual(
    { host: endpoint.host, port: endpoint.port, user: endpoint.user, password: endpoint.password, database: endpoint.database },
    {
      host: 'localhost',
      port: 3307,
      user: 'xampp-user',
      password: 'local-password',
      database: 'existing_xampp_db',
    },
  );
});

test('defaults to the standard local XAMPP database when no DB settings exist', () => {
  for (const key of envKeys) delete process.env[key];
  const [endpoint] = endpoints();
  assert.equal(endpoint.host, '127.0.0.1');
  assert.equal(endpoint.port, 3306);
  assert.equal(endpoint.user, 'root');
  assert.equal(endpoint.database, DB_NAME);
  assert.equal(DB_NAME, 'the_greggory_systems_and_strategy_firm_db_main');
});

process.on('exit', () => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
