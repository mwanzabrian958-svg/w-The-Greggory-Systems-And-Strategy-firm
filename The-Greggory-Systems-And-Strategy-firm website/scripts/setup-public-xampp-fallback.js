'use strict';

require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');

function fetchPublicIp() {
    return new Promise((resolve, reject) => {
        https.get('https://api.ipify.org?format=json', (response) => {
            let body = '';
            response.on('data', (chunk) => { body += chunk; });
            response.on('end', () => {
                try { resolve(JSON.parse(body).ip); } catch (error) { reject(error); }
            });
        }).on('error', reject);
    });
}

function quoteIdentifier(value) {
    return '`' + String(value).replace(/`/g, '``') + '`';
}

function setEnvValue(contents, key, value) {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('^' + escapedKey + '=.*$', 'm');
    const line = key + '=' + value;
    return re.test(contents) ? contents.replace(re, line) : contents.replace(/\s*$/, '') + '\n' + line;
}

async function main() {
    const xamppRoot = 'C:\\xampp';
    const myIni = path.join(xamppRoot, 'mysql', 'bin', 'my.ini');
    const envPath = path.resolve(__dirname, '..', '.env');
    const database = process.env.DB_NAME_2 || 'the_greggory_systems_and_strategy_firm_db_main';
    const publicIp = await fetchPublicIp();
    const remoteUser = 'tgssf_remote';
    const remotePassword = crypto.randomBytes(24).toString('base64url');

    const local = await mysql.createConnection({
        host: '127.0.0.1',
        port: Number(process.env.DB_PORT_2 || 3306),
        user: process.env.DB_USER_2 || 'root',
        password: process.env.DB_PASSWORD_2 || '',
        database,
    });

    await local.query("CREATE USER IF NOT EXISTS `tgssf_remote`@`%` IDENTIFIED BY ?", [remotePassword]);
    await local.query("ALTER USER `tgssf_remote`@`%` IDENTIFIED BY ?", [remotePassword]);
    await local.query(`GRANT ALL PRIVILEGES ON ${quoteIdentifier(database)}.* TO \`tgssf_remote\`@\`%\``);
    await local.query('FLUSH PRIVILEGES');
    await local.end();

    if (fs.existsSync(myIni)) {
        let myIniText = fs.readFileSync(myIni, 'utf8');
        if (/^\s*bind-address\s*=.*$/mi.test(myIniText)) {
            myIniText = myIniText.replace(/^\s*bind-address\s*=.*$/mi, 'bind-address=0.0.0.0');
        } else {
            myIniText = myIniText.replace(/^\[mysqld\]\s*/mi, '[mysqld]\nbind-address=0.0.0.0\n');
        }
        fs.writeFileSync(myIni, myIniText, 'utf8');
    }

    try {
        execFileSync('netsh', [
            'advfirewall', 'firewall', 'add', 'rule',
            'name=Public XAMPP MySQL 3306', 'dir=in', 'action=allow',
            'protocol=TCP', 'localport=3306', 'profile=any',
        ], { stdio: 'ignore' });
    } catch (error) {
        console.warn('[setup] Windows firewall rule could not be added automatically. Run as Administrator.');
    }

    let envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    envText = setEnvValue(envText, 'DB_FALLBACK_HOST', publicIp);
    envText = setEnvValue(envText, 'DB_FALLBACK_PORT', '3306');
    envText = setEnvValue(envText, 'DB_FALLBACK_USER', remoteUser);
    envText = setEnvValue(envText, 'DB_FALLBACK_PASSWORD', remotePassword);
    envText = setEnvValue(envText, 'DB_FALLBACK_NAME', database);
    envText = setEnvValue(envText, 'DB_FALLBACK_SSL', 'false');
    fs.writeFileSync(envPath, envText, 'utf8');

    console.log(JSON.stringify({
        publicIp,
        host: publicIp,
        port: 3306,
        database,
        user: remoteUser,
        passwordStoredIn: '.env',
        next: 'Configure router port forwarding TCP 3306 to this PC, allow the firewall rule, and restart XAMPP MySQL.'
    }, null, 2));
}

main().catch((error) => {
    console.error('[setup-public-xampp] ' + error.message);
    process.exit(1);
});
