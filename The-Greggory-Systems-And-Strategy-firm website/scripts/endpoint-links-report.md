# Endpoint link report
Backend endpoints: 295 (207 paths) | Website call paths: 127

## 1. Backend endpoints NOT called by the website (64)
- `DELETE /api/admin-complete/accounting/entries/*` — backend\routes\admin-complete.js:78
- `DELETE /api/admin-complete/blog-articles/*` — backend\routes\admin-complete.js:80
- `GET /api/admin-complete/budget-overview` — backend\routes\admin-complete.js:33
- `GET /api/admin-complete/crm-telemetry` — backend\routes\admin-complete.js:74
- `DELETE /api/admin-complete/invoices/*` — backend\routes\admin-complete.js:79
- `GET /api/admin-complete/ledger` — backend\routes\admin-complete.js:76
- `GET /api/admin-complete/mpesa/transactions` — backend\routes\admin-complete.js:77
- `GET /api/admin-complete/node-settings` — backend\routes\admin-complete.js:75
- `POST /api/admin-complete/project` — backend\routes\admin-complete.js:71
- `PUT /api/admin-complete/project/*` — backend\routes\admin-complete.js:73
- `GET /api/admin-complete/search` — backend\routes\admin-complete.js:68
- `POST /api/admin-complete/team` — backend\routes\admin-complete.js:69
- `GET /api/admin-verification/health` — backend\routes\admin-verification.js:387
- `DELETE /api/admin/accounting/entries/*` — backend\routes\admin.js:1601
- `GET /api/admin/admin-users` — backend\routes\admin.js:150
- `GET /api/admin/assigned-tasks` — backend\routes\admin.js:1285
- `DELETE /api/admin/blog-articles/*` — backend\routes\admin.js:1611
- `POST /api/admin/create-admin` — backend\routes\admin.js:257
- `GET /api/admin/crm-telemetry` — backend\routes\admin.js:1292
- `PUT /api/admin/crm/contacts/*` — backend\routes\admin.js:1462
- `DELETE /api/admin/crm/contacts/*` — backend\routes\admin.js:1478
- `DELETE /api/admin/invoices/*` — backend\routes\admin.js:1606
- `GET /api/admin/invoices/*/pdf` — backend\routes\admin.js:440
- `GET /api/admin/live-users` — backend\routes\admin.js:58
- `GET /api/admin/mpesa/transactions` — backend\routes\admin.js:1565
- `POST /api/admin/relay-alert` — backend\routes\admin.js:1395
- `GET /api/admin/risk-alerts` — backend\routes\admin.js:1237
- `GET /api/admin/users/*/export-pdf` — backend\routes\admin.js:328
- `PUT /api/admin/users/*/status` — backend\routes\admin.js:568
- `POST /api/fcm/register-token` — backend\routes\fcm.js:170
- `POST /api/fcm/unregister-token` — backend\routes\fcm.js:254
- `POST /api/notify/send` — backend\routes\notify.js:34
- `POST /api/notify/test-otp` — backend\routes\notify.js:53
- `GET /api/posts/portfolio/media/*` — backend\routes\posts.js:358
- `POST /api/sms/send` — backend\routes\sms.js:39
- `POST /api/sms/send-all` — backend\routes\sms.js:178
- `POST /api/sms/send-bulk` — backend\routes\sms.js:115
- `GET /api/sms/test` — backend\routes\sms.js:34
- `POST /api/whatsapp/send` — backend\routes\whatsapp.js:39
- `POST /api/whatsapp/send-bulk` — backend\routes\whatsapp.js:115
- `GET /api/whatsapp/test` — backend\routes\whatsapp.js:34
- `POST /api/auth/whatsapp/request-code` — backend\routes\whatsappAuth.js:235
- `GET /api/auth/whatsapp/status` — backend\routes\whatsappAuth.js:375
- `POST /api/auth/whatsapp/verify-code` — backend\routes\whatsappAuth.js:295
- `GET /api/admin/applications` — server.js:8724
- `GET /api/admin/crm/contacts` — server.js:8672
- `POST /api/admin/crm/contacts` — server.js:8677
- `GET /api/admin/permissions` — server.js:8744
- `GET /api/admin/projects/all` — server.js:8518
- `POST /api/currencies/*/set-default` — server.js:5839
- `POST /api/currencies/convert` — server.js:5876
- `GET /api/db/*/table/*` — server.js:1601
- `GET /api/db/*/tables` — server.js:1586
- `GET /api/documents/client/*` — server.js:5334
- `POST /api/pdf/generate-completion` — server.js:5591
- `GET /api/projects/*/documents` — server.js:5377
- `GET /api/projects/*/photos` — server.js:2952
- `POST /api/projects/*/photos` — server.js:3002
- `DELETE /api/projects/*/photos/*` — server.js:3082
- `GET /api/quotes/*/activities` — server.js:4857
- `POST /api/quotes/*/convert-to-invoice` — server.js:4655
- `GET /api/quotes/*/items` — server.js:4776
- `POST /api/quotes/*/items` — server.js:4799
- `GET /api/videos/stream/*` — server.js:6983

## 2. Website calls with NO backend route (404 risk) (0)

## 3. Method gaps (path linked, some verbs never called) (2)
- `/api/admin/reports` — website uses POST; unused verbs: GET
- `/api/admin/client-feedback` — website uses POST; unused verbs: GET
