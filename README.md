# FlowOps backend
Node 22, PostgreSQL 16.

## Run
    npm install
    createdb flowops
    export DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/flowops
    for f in db/0*.sql; do psql $DATABASE_URL -v ON_ERROR_STOP=1 -f $f; done
    npm start          # port 4000, or set PORT
    npm run typecheck
    npm test -- --no-file-parallelism   # use a separate, freshly migrated database
Windows: run these in WSL. Then: POST /register {email,password,workspace}, send "Authorization: Bearer <token>", POST /demo/load, POST /runs, GET /conflicts.

## Prisma (preparation)
prisma/schema.prisma passes `prisma validate`; prisma/migrations copies db/. The API still uses SQL via `pg`, and Prisma migrate has not been run.
On a database already migrated as above: `npx prisma migrate resolve --applied 1_init`, then the same for `2_complete`, then `npx prisma db pull` to confirm no drift. Check constraints and triggers live only in SQL.

## API
/register /login /logout, /members[/:id]
/templates/:type, /imports[/:type] {csv, commit} (type: orders, lines, confirmations, inventory)
/records/:type[/:ref], /confirmations/:ref/splits, /allocations[/:id/approve]
/runs[/:id], /conflicts[/:id]?type,severity,status,customer,product,from,to, /dashboard (same filters)
/results/:id/resolve, /audit, /demo/load, /demo/reset

## Rules
- Splits replace the previous set; a manager or owner saving them is the approval. A revision without splits inherits them.
- An approved action stays quiet unless the shortfall grows. It is verified only when a rerun on fresh, unambiguous data no longer finds the problem.
- Dismissals return if the evidence changes.
- CSV import inserts valid rows and reports rejected ones; existing records are never overwritten.
- Demo reset works only on a workspace filled by demo load; the audit log is kept.

## Data access decision
SQL through `pg` stays for this MVP: the code depends on explicit transactions, advisory locks, savepoint previews and append-only triggers, so a Prisma port would be a rewrite with little user benefit. prisma/schema.prisma is a reference; db/*.sql is the source of truth.
The login limiter is in memory (one API instance). Serve over HTTPS if deployed.

## Frontend
Start the API, then `cd web && npm install && npm run dev` and open http://localhost:3000 (API_URL overrides http://localhost:4000). See docs/API.md.
