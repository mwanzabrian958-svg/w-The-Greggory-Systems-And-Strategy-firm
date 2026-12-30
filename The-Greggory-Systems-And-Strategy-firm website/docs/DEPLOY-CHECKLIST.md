# Database checklist

Follow [DEPLOYMENT-FREE-STACK.md](./DEPLOYMENT-FREE-STACK.md) for the full
local and Render/Aiven setup.

- [ ] For Render, set `DATABASE_URL` to the Aiven service URI in the Render
      Environment page. Keep its password out of Git.
- [ ] Confirm the URI names the existing `defaultdb` database and includes
      `ssl-mode=REQUIRED`.
- [ ] Confirm Aiven's network access rules permit Render's outbound traffic.
- [ ] Check the deployed `/api/health` response for `database: "connected"`.

For local development:

- [ ] Start MySQL in the XAMPP Control Panel.
- [ ] Confirm the existing `the_greggory_systems_and_strategy_firm_db_main`
      database appears in phpMyAdmin.
- [ ] Configure `.env` for `127.0.0.1:3306` and the existing database.
- [ ] Run `npm run dev` from the repository root.
- [ ] Check `http://localhost:3000/api/health`.
