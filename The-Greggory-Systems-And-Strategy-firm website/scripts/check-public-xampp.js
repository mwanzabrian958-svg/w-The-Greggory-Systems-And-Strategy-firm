'use strict';

require('dotenv').config();
const net = require('net');
const mysql = require('mysql2/promise');

async function tcpReachable(host, port, timeoutMs = 8000) {
    return new Promise((resolve) => {
        const socket = net.createConnection({ host, port });
        let settled = false;
        const finish = (ok) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(timeoutMs);
        socket.once('connect', () => finish(true));
        socket.once('timeout', () => finish(false));
        socket.once('error', () => finish(false));
    });
}

async function main() {
    const host = process.env.DB_FALLBACK_HOST;
    const port = Number(process.env.DB_FALLBACK_PORT || 3306);
    const user = process.env.DB_FALLBACK_USER;
    const password = process.env.DB_FALLBACK_PASSWORD;
    const database = process.env.DB_FALLBACK_NAME || process.env.DB_NAME_2 || process.env.DB_NAME;

    if (!host || !user || !password || !database) {
        throw new Error('Set DB_FALLBACK_HOST, DB_FALLBACK_USER, DB_FALLBACK_PASSWORD, and DB_FALLBACK_NAME before testing.');
    }

    const reachable = await tcpReachable(host, port);
    if (!reachable) throw new Error(`Public XAMPP MySQL is not reachable at ${host}:${port}.`);

    const connection = await mysql.createConnection({
        host,
        port,
        user,
        password,
        database,
        connectTimeout: 8000,
    });

    const [[result]] = await connection.query('SELECT 1 AS ok, DATABASE() AS database_name');
    await connection.end();
    console.log(JSON.stringify({ ok: result.ok === 1, host, port, database: result.database_name }, null, 2));
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
