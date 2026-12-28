# FlowOps – Reconciliation Workbench

**An AI-assisted B2B SaaS MVP for operational reconciliation and fulfilment risk visibility.**

FlowOps helps small and medium-sized distributors reconcile customer orders, inventory, reservations and supplier confirmations in one workspace.

It identifies supply shortfalls, delivery risks, allocation conflicts and inconsistent records, while providing supporting evidence for review and decision-making.

> **Project status:** Early-stage MVP developed as an independent Product Management portfolio project. Not commercially launched or production-ready.

---

## 1. Product Overview

Distributors often manage customer orders, inventory, supplier confirmations and stock reservations across disconnected systems or spreadsheets.

FlowOps aims to bring these operational records together and help users understand whether customer commitments can be fulfilled.

### Key Capabilities

- **Operational Data Import:** Import orders, order lines, supplier confirmations and inventory through CSV files.
- **Reconciliation Engine:** Compare customer requirements against usable inventory and eligible inbound supply.
- **Conflict Detection:** Identify quantity shortfalls, delivery-date risks, allocation conflicts and missing confirmations.
- **Evidence-Based Matching:** Review suggested record matches with supporting evidence.
- **Allocation Management:** Review and approve proposed allocations.
- **Conflict Resolution:** Track, resolve and verify detected issues.
- **Audit History:** Maintain an audit trail of important operational decisions.
- **Demo Environment:** Load and reset sample workspace data for product evaluation.

---

## 2. Product Workflow

The core product workflow follows these stages:

1. Import operational records.
2. Review and match related records.
3. Run reconciliation.
4. Identify conflicts and fulfilment risks.
5. Review supporting evidence.
6. Approve or resolve proposed actions.
7. Run reconciliation again to verify the outcome.

**Core principle:** FlowOps separates source data, calculated results and human business decisions.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js, Express |
| Database | PostgreSQL 16 |
| Database Access | `pg` with SQL queries |
| Database Schema Reference | Prisma |
| Runtime | Node.js 22 |

### Architecture Overview

- The frontend communicates with the Express API.
- The backend handles authentication, imports, reconciliation and operational decisions.
- PostgreSQL stores operational records, reconciliation results and audit history.
- SQL migrations define the database structure and important database-level rules.

---

## 4. Project Structure

```text
flowops-deploy/
│
├── db/
│   ├── 001_init.sql
│   └── 002_complete.sql
│
├── prisma/
│   ├── schema.prisma
│   └── migrations/
│
├── web/
│   └── Frontend application
│
├── docs/
│   └── API.md
│
├── package.json
└── README.md
```

*Note: This is a high-level structural overview. Refer to the repository for the complete file structure.*

---

## 5. Getting Started

### Prerequisites

Install the following:

- Node.js 22
- PostgreSQL 16
- npm
- WSL for Windows users

### Step 1: Clone the Repository

```bash
git clone https://github.com/priyanshinegi05/flowops-.git
cd flowops-/flowops-deploy
```

### Step 2: Install Backend Dependencies

```bash
npm install
```

### Step 3: Create the Database

```bash
createdb flowops
```

### Step 4: Configure the Database Connection

Set the database connection string:

```bash
export DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/flowops
```

Replace `USER` and `PASSWORD` with your PostgreSQL credentials.

### Step 5: Run Database Migrations

```bash
for f in db/0*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

The SQL migration files create the database structure and associated database-level rules.

### Step 6: Start the Backend

```bash
npm start
```

The API runs on port `4000` by default.

To use a different port:

```bash
PORT=5000 npm start
```

### Step 7: Run Type Checking and Tests

```bash
npm run typecheck
```

Run the test suite:

```bash
npm test -- --no-file-parallelism
```

**Important:** Run tests against a separate, freshly migrated test database. Do not use a database containing important application data.

---

## 6. Frontend Setup

The frontend runs separately from the backend.

First, make sure the backend is running.

Then open another terminal:

```bash
cd web
npm install
npm run dev
```

Open the application:

```text
http://localhost:3000
```

By default, the frontend connects to the API at:

```text
http://localhost:4000
```

The API URL can be overridden using the `API_URL` environment variable.

For additional configuration details, refer to:

`docs/API.md`

---

## 7. Authentication and Demo Setup

### Authentication Flow

Register a new workspace:

```http
POST /register
```

Example request:

```json
{
  "email": "user@example.com",
  "password": "your-password",
  "workspace": "Demo Workspace"
}
```

After authentication, use the returned token:

```http
Authorization: Bearer <token>
```

### Load Demo Data

```http
POST /demo/load
```

This populates the workspace with sample operational records.

### Run Reconciliation

```http
POST /runs
```

### Retrieve Detected Conflicts

```http
GET /conflicts
```

The demo environment can be reset using:

```http
POST /demo/reset
```

Demo reset is restricted to workspaces populated through the demo-loading workflow. Existing audit history is retained.

---

## 8. API Reference

The backend exposes REST API endpoints for authentication, operational records, imports, reconciliation and conflict management.

| Category | Endpoints |
|---|---|
| Authentication | `/register`, `/login`, `/logout` |
| Workspace Members | `/members`, `/members/:id` |
| Templates | `/templates/:type` |
| CSV Imports | `/imports`, `/imports/:type` |
| Operational Records | `/records/:type`, `/records/:type/:ref` |
| Supplier Confirmations | `/confirmations/:ref/splits` |
| Allocations | `/allocations`, `/allocations/:id/approve` |
| Reconciliation | `/runs`, `/runs/:id` |
| Conflicts | `/conflicts`, `/conflicts/:id` |
| Dashboard | `/dashboard` |
| Resolution | `/results/:id/resolve` |
| Audit | `/audit` |
| Demo | `/demo/load`, `/demo/reset` |

The conflicts and dashboard endpoints support filtering by fields such as:

- Type
- Severity
- Status
- Customer
- Product
- Date range

For complete request and response details, refer to [`docs/API.md`](docs/API.md).

---

## 9. Important Business Rules

FlowOps incorporates explicit business rules to maintain consistency during reconciliation and decision-making.

### Supplier Confirmation Splits

- Saving a new set of splits replaces the previous set.
- A manager or owner saving the splits constitutes approval.
- A revision without new splits inherits the existing splits.

### Approved Actions and Verification

- An approved action remains quiet unless the shortfall increases.
- An issue is verified only when a new reconciliation run using fresh, unambiguous data no longer detects the problem.

### Conflict Dismissals

- Dismissed conflicts can reappear when the underlying evidence changes.

### CSV Import Behaviour

- Valid rows are inserted.
- Rejected rows are reported.
- Existing records are not overwritten.

### Demo Reset

- Reset is available only for workspaces populated through demo loading.
- Audit history is retained after reset.

---

## 10. Database Design and Prisma Decision

FlowOps uses PostgreSQL with direct SQL queries through the `pg` library.

The Prisma schema is maintained as a database reference, but Prisma is not currently used by the API runtime.

### Why Direct SQL?

The MVP relies on database behaviours including:

- Explicit transactions.
- Advisory locks.
- Savepoint-based previews.
- Append-only database triggers.

Moving the existing implementation to Prisma would require a substantial rewrite without providing sufficient benefit at this stage.

### Prisma Validation

The Prisma schema passes:

```bash
npx prisma validate
```

The Prisma migrations mirror the SQL migration files.

For an already migrated database, Prisma migration history can be reconciled using:

```bash
npx prisma migrate resolve --applied 1_init
npx prisma migrate resolve --applied 2_complete
```

Then inspect the database:

```bash
npx prisma db pull
```

These commands are intended for reconciling Prisma's migration history with a database already migrated using the SQL scripts. They do not execute the SQL migrations again.

**Important:** SQL files in `db/` remain the source of truth. Database constraints and triggers are defined there and should be reviewed separately.

---

## 11. Security Considerations

- Passwords are hashed using scrypt.
- API requests use bearer-token authentication.
- Login rate limiting is maintained in memory per API instance.
- Deployed environments should use HTTPS.

The current in-memory login limiter is not shared across multiple API instances. Additional production security and operational hardening would be required before commercial deployment.

---

## 12. Current Limitations

FlowOps is an early-stage MVP, not a production-ready commercial platform.

Current limitations include:

- CSV-based data imports rather than live ERP integrations.
- Manual reconciliation runs rather than scheduled automation.
- In-memory login rate limiting.
- Prisma is maintained as a reference rather than the runtime database layer.
- Additional validation, usability testing and production hardening remain necessary.

The product concept and workflows have not yet been validated through real distributor deployments.

---

## 13. Future Improvements

Potential future development areas include:

1. Validate the reconciliation workflow with real distributors.
2. Improve usability through workflow testing.
3. Expand operational reporting and decision support.
4. Explore ERP and inventory-system integrations.
5. Introduce scheduled reconciliation and improved notifications.
6. Strengthen security, scalability and production readiness.

These are proposed directions, not completed capabilities.

---

## 14. Project Information

**Project:** FlowOps – Reconciliation Workbench  
**Category:** Independent Product Management Portfolio Project  
**Product Type:** B2B SaaS  
**Target Users:** Small and medium-sized distributors  
**Stage:** Early-stage AI-assisted MVP

### Project Links

- **GitHub Repository:** https://github.com/priyanshinegi05/flowops-
- **Hosted Demo:** https://flowops-app-6r1f.onrender.com/

---

*FlowOps explores how structured reconciliation, transparent business logic and human-reviewed decisions can help distributors gain better visibility into their operational commitments.*
