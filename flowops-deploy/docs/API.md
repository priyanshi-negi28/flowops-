# API contract v1 (frozen)
Base http://localhost:4000. JSON. `Authorization: Bearer <token>` except register/login. Errors: `{error}` with 400, 401, 403, 404, 409, 429 (auth limit), 500. Sessions last 8 hours.
Roles: OWNER manages members and demo; OWNER/MANAGER approve, resolve, split, decide matches.

| Method, path | Body or query | Returns |
|---|---|---|
| POST /register, /login, /logout | email, password, workspace | {token} or {ok} |
| GET POST /members; PATCH DELETE /members/:id | email, password, role | members |
| GET /templates/:type; GET /imports; POST /imports/:type | csv, commit, filename | preview, imported, rejected[] |
| GET POST /records/:type; PATCH /records/:type/:ref | record columns (see db/) | rows or {ok} |
| POST /confirmations/:ref/splits | splits[{order_line_ref, quantity}] | {ok} |
| GET POST /allocations; POST /allocations/:id/approve, /cancel | order_line_ref, quantity; reason | allocation |
| GET /matches; POST /matches/decide | key, status | suggestions |
| POST /runs; GET /runs/:id | | run, findings, newAlerts, ledger |
| GET /conflicts, /dashboard | type, severity, status, customer, product, from, to | results; metrics |
| GET /conflicts/:id | | finding, evidence, history, resolutions |
| POST /results/:id/resolve | action_type, notes | {status} |
| GET /audit; POST /demo/load, /demo/reset | | |

type: orders, lines, confirmations, inventory. New optional columns: dispatch_lead_days, receiving_lead_days.
