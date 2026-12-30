# MySQL deployment

Local development uses XAMPP. The Render service uses the existing Aiven MySQL
service through `DATABASE_URL` and TLS.

## Run locally

1. Start Apache and MySQL from the XAMPP Control Panel.
2. Verify phpMyAdmin is available at `http://localhost/phpmyadmin` and that the
   existing database is present. This setup does not create, drop, or purge it.
3. Configure the website `.env` with:

   ```env
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=
   DB_NAME=the_greggory_systems_and_strategy_firm_db_main
   ```

4. From the repository root, run `npm run dev`.

## Render and Aiven

1. In Render, open the `greggory-firm` web service's **Environment** page.
2. Set `DATABASE_URL` to the Aiven MySQL service URI from Aiven's **Connection
   information**. The URI should include the database path and
   `ssl-mode=REQUIRED`.
3. Keep the service URI in Render's environment settings; never put its
   password in this repository.
4. Confirm Aiven's network access rules allow the Render service's outbound
   traffic, then deploy and check `/api/health` for `database: "connected"`.

The app reads the URI's host, port, username, password, database, and SSL mode.
It does not create or migrate the Aiven database as part of this connection
setup.
