# ENV Keys — Where to Get Each Value (with links)

> **Database note:** Local development can use XAMPP MySQL. The deployed Render
> service uses the Aiven MySQL URI from its `DATABASE_URL` environment variable.
> Keep the URI in Render's Environment page, not in source control.

Companion to `scripts/validate-env.js` and `docs/DEPLOYMENT-FREE-STACK.md`.
Every key in `.env` / `render.yaml`, bucketed by where it belongs, with the
exact page to grab the value from and the page to paste it into.

**Paste destination for all "Render" values:**
<https://dashboard.render.com/> → your web service → **Environment** tab.
(If the service is owned by a Blueprint, `render.yaml` declares the keys with
`sync: false` — meaning the dashboard entry is the real value holder.)

> ⚠️ Your real Render origin is shown on that same page ("SERVICE URL").
> `greggory-systems-strategy.onrender.com` is only the render.yaml name — it
> 404'd when probed 2026-09-29, so copy the actual hostname from the dashboard.

---

## 1. Local database and required application settings

| Key | Get it from | Notes |
|---|---|---|
| `DATABASE_URL` | Aiven service → Connection information → Service URI | Set the full `mysql://` URI in the Render Environment page. The Aiven URI's database path and `ssl-mode=REQUIRED` are used by the app. Do not commit this value. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Local XAMPP MySQL / phpMyAdmin | Local defaults: `127.0.0.1`, `3306`, `root`, empty password, and `the_greggory_systems_and_strategy_firm_db_main`. |
| `DB_SSL_MODE`, `DB_CA_PEM` | Aiven service → Connection information → SSL settings | Render defaults to `REQUIRED` TLS from the URI. Set the CA and use `VERIFY_CA` only when you want certificate verification. |
| `JWT_SECRET` | Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` | |
| `ADMIN_SESSION_SECRET` | Same generate command | Signs the admin session token (`backend/utils/sessionToken.js`). |
| `SESSION_SECRET` | Same generate command | |
| `ADMIN_CODE` | **You invent it** (the code typed in the auth modal's Admin button) | Must match what your admins type; same value used by `admin-verification` register. |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TO` | [Gmail App Password](https://myaccount.google.com/apppasswords) (2FA must be on) | `SMTP_PASS` is the 16-char app password, NOT the account password. `SMTP_HOST/PORT/SECURE` are already set in render.yaml. |
| `FRONTEND_URL` | Your deployment URL, if deploying | Does not provide a remote database connection. |
| `SITE_URL` | Your public site URL, if deploying | Used for build-time SEO URLs. |

## 2. OPTIONAL integrations — declared in render.yaml, degrade gracefully if unset

| Feature | Keys | Get it from |
|---|---|---|
| Sign in with Google | `GOOGLE_CLIENT_ID` + `VITE_GOOGLE_CLIENT_ID` (SAME value; VITE one needs rebuild) | [Google Cloud → Credentials](https://console.cloud.google.com/apis/credentials) → OAuth 2.0 Client ID (Web). Add BOTH the Render origin and `http://localhost:5173` to *Authorized JavaScript origins*. Full guide: [GOOGLE_SIGNIN_SETUP.md](../GOOGLE_SIGNIN_SETUP.md) |
| M-Pesa (live) | `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_PASSKEY`, `MPESA_SHORTCODE`, `MPESA_CALLBACK_URL` | [Safaricom Daraja portal](https://developer.safaricom.co.ke/) → My apps → your app → Fetch Consumer Key/Secret. Sandbox Passkey: [M-Pesa Express Simulate page](https://developer.safaricom.co.ke/APIs/MpesaExpressSimulate). `MPESA_CALLBACK_URL` = `https://<your-service>.onrender.com/api/mpesa/callback` |
| SMS | `AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY` | [AfricasTalking console](https://account.africastalking.com/) → User settings → API Keys |
| WhatsApp (Infobip, PREFERRED) | `WHATSAPP_INFOBIP_BASE_URL`, `WHATSAPP_INFOBIP_API_KEY`, `WHATSAPP_INFOBIP_SENDER` (optional — defaults to Infobip's test sender `447860088970`) | Infobip portal → account → **API base URL** (e.g. `4kzn46.api.infobip.com`) + **My account → API keys** (`Authorization: App <key>`). Selected FIRST by `backend/services/whatsappService.js` when both are set; OTP codes go out via `POST /whatsapp/1/message/template` when `WHATSAPP_OTP_TEMPLATE_NAME` is set, else plain text inside the 24h window. Test-sender recipients opt in by messaging the sender first (keyword shown by `GET /whatsapp/1/senders`). Health probe `GET /api/auth/whatsapp/status`. |
| WhatsApp (Meta Cloud) | `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_CLOUD_PHONE_ID`, `WHATSAPP_CLOUD_API_VERSION` (optional, defaults v20.0), `WHATSAPP_OTP_TEMPLATE_NAME` (optional — Authentication/Utility template with ONE body param = the code; unset = codes send as plain text, only delivered inside the 24h window) | Used only when Infobip is NOT configured. [Meta for Developers](https://developers.facebook.com/apps/) → your app → WhatsApp → **API Setup** (Phone number ID + token; `PHONE_ID` must be the NUMERIC ID, not a phone number). Templates: WhatsApp Manager → Message templates → create Authentication/Utility template with one `{{1}}` param. For a non-expiring token use a System User: [business.facebook.com/settings/system-users](https://business.facebook.com/settings/system-users). Guide: [developers.facebook.com/docs/whatsapp/cloud-api/get-started](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started). Client-portal code flow: `POST /api/auth/whatsapp/request-code` + `POST /api/auth/whatsapp/verify-code` (see `backend/routes/whatsappAuth.js`); health probe `GET /api/auth/whatsapp/status`. |
| Company contacts (shown on site/links) | `COMPANY_PHONE_NUMBER`, `COMPANY_WHATSAPP_NUMBER` | Your own numbers, E.164 format (`+254…`) — validate-env.js enforces it |
| SEO / analytics | `VITE_GA_MEASUREMENT_ID` (G-XXXX), `VITE_BING_SITE_VERIFICATION` | [GA4 Admin → Data stream](https://analytics.google.com/) · [Bing Webmaster Tools](https://www.bing.com/webmasters) — both optional; tags omitted when unset |

## 3. Optional and local-only settings

| Keys | Why local only |
|---|---|
| `DB_HOST_2` … `DB_NAME_2` | Optional local-only settings for XAMPP maintenance scripts. |
| `REDIS_URL` | Intentionally omitted — server falls back to in-memory stores (see render.yaml note). |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to a service-account JSON **on your PC** → [IAM service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts). File is never deployed. |
| `STORAGE_BUCKET_MEDIA` | Optional media upload integration; unrelated to the local XAMPP database. |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | Not read by the server at all (limits hardcoded). |
| `PORT` | Render injects it; local XAMPP guide uses 3000. |

## 4. Verify after setting anything

1. Start MySQL from the XAMPP Control Panel.
2. Verify local `.env` contains the correct XAMPP host, port, user, password,
   and database name.
3. Check `http://localhost:3000/api/health` for database status.
4. Local `.env` sanity: `node scripts/validate-env.js`.

Related: [scripts/validate-env.js](../scripts/validate-env.js) ·
[DEPLOYMENT-FREE-STACK.md](./DEPLOYMENT-FREE-STACK.md) ·
[render.yaml](../render.yaml)
