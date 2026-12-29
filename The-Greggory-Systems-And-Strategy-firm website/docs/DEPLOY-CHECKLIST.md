# Local XAMPP checklist

The application has one configured database: local XAMPP MySQL. Follow
[DEPLOYMENT-FREE-STACK.md](./DEPLOYMENT-FREE-STACK.md) for setup.

- [ ] Start MySQL in the XAMPP Control Panel.
- [ ] Confirm the existing `the_greggory_systems_and_strategy_firm_db_main`
      database appears in phpMyAdmin.
- [ ] Configure `.env` for `127.0.0.1:3306` and the existing database.
- [ ] Run `npm run dev` from the repository root.
- [ ] Check `http://localhost:3000/api/health`.

No cloud DB credentials, public MySQL port, or database import/purge is needed.
Render cannot reach XAMPP on your PC, so database-backed API features run
locally only.
