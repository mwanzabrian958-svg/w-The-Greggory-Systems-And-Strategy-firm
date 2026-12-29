# Local XAMPP deployment

The application uses a single MySQL database: the local XAMPP database
`the_greggory_systems_and_strategy_firm_db_main`. There is no cloud database
connection, remote XAMPP fallback, or database failover.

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

## Remote hosting

Render can serve the frontend and run the Express server, but its server cannot
reach XAMPP on your PC. Database-backed API functionality is therefore local to
the machine running XAMPP. This project does not expose MySQL to the internet
or configure a tunnel.
