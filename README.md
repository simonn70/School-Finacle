# SchoolLedger

A full-stack Next.js school fee management application using the selected TailAdmin Finance design language. The interface is independently implemented; no TailAdmin paid template source or assets are included.

## Run with MongoDB Atlas

The application uses the native MongoDB Node.js driver. MongoDB Atlas Free (M0) is supported; it provides 512 MB of storage including indexes, shared resources, and a 100 operations/second limit. See [Atlas Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/). Monitor usage as school records and audit history grow. Free clusters do not include managed backups; arrange exports and verify restoration before storing live school records.

1. Create an Atlas Free cluster. Create a database user with access to the `schoolledger` database and configure Atlas Network Access for your application host.
2. Copy `.env.example` to `.env.local` (merge the new MongoDB settings if the file already exists). Set `MONGODB_URI` using Atlas's Drivers connection string and `MONGODB_DATABASE=schoolledger`. URL-encode special characters in the database password. Keep the connection string private.
3. Set `ADMIN_EMAIL`, an `ADMIN_PASSWORD` of at least 12 characters, and your school name/currency. Leave `SEED_DEMO=false` for real records. Set it to `true` only for a separate development database with fictional records.
4. Run:

```bash
npm install
npm run setup
npm run dev
```

Open http://localhost:3000. Sign in with the administrator credentials you configured and change the password in Settings. Bootstrap credentials only create the first administrator; changing environment values later does not change an existing password. Setup can be rerun without resetting records or receipt counters. Run setup as one job at a time.

Node.js 22 or later is required. A project-local Node 22 development dependency lets npm scripts run on older development hosts. Install a supported runtime normally for deployment.

MongoDB transactions require Atlas or another replica set; a standalone local `mongod` is insufficient. Local development can use a separate Atlas database. The application no longer uses `DATABASE_URL`, `LOCAL_DATABASE_PATH`, or embedded PostgreSQL. Existing `.data/` files and legacy SQL migrations are preserved but are not imported into MongoDB by setup. Export and migrate existing records separately before switching a live school.

## Implemented workflows

- Login, expiring revocable server-side sessions, account login throttling, password changes and ADMIN/FINANCE/VIEWER permissions.
- Student registration and editing, guardian reuse across siblings, multiple guardian links and historical class enrollments.
- Academic periods, teachers and class assignments.
- Class fee schedules, repeat-safe bill issuance and individual charges.
- Partial payments, FIFO allocation across academic periods, unallocated credit, unique receipts and printable statements.
- Administrator payment reversals and billing adjustments with audit events.
- Period-based dashboard, payment method breakdown, class collection comparison, outstanding/overdue balances and arrears aging.
- Authenticated CSV export, student search and filtering, responsive interface and dark theme.

## Workspace and journeys

The main navigation is Overview, Students, Fees, Payments and Reports, with School setup, Staff & access and Activity under Administration. Guardians live under Students; outstanding balances live under Fees. Existing route URLs remain available.

Overview reconciles fees billed, payments applied to those fees and the remaining balance for the selected term. Overdue is shown as a subset of the balance. Actual receipts for the collection period are shown separately beside recent payments, since those receipts may pay older debt or remain as credit. Attention items are based on overdue balances, missing active-student enrollment and scheduled charges not yet issued to eligible students. Priority accounts are ranked by overdue balance. Charts and detailed comparisons live in Reports.

New student admission numbers are generated automatically in the `ADM-0001` format. The form previews the next available number; the final number is assigned transactionally when registration is saved. The sequence continues beyond existing numbered admissions, and concurrent registrations receive distinct numbers. Existing student numbers are preserved.

School setup follows Academic period → Classes → Student enrollment → Fee setup → Issue bills. Teachers are optional. Create or edit one record in a focused form, then use its saved-result next steps. A new period becomes the selected workspace context. Class editing loads existing names and teacher assignments. Class-to-student and student-to-fee links carry the class and selected term forward. Saving a fee schedule does not issue charges: billing is a separate review and confirmation step.

Choose the academic period in the header. It is remembered in a secure production cookie and carried through navigation and exports. Student profiles show financial totals across all periods, with separate Overview, Statement, Payments, and Details & enrollment sections. Payment and individual-charge forms search students by name, admission number or class. Guardian registration shows either new-contact fields or an existing-contact selector. Validation marks fields, focuses the first error and retains entries. Successful saves focus a result with relevant next actions. Payment reversals require review before confirmation. Activity describes changes in plain language, with technical details available on demand.

To start a new term, create/select its academic period, then use **Students → Enroll existing students**. Choose the source period and class, destination class, review the students and select a batch (up to 500). Active students retain their admission numbers and guardians; already enrolled students are skipped without changing their destination class. Repeat for other classes, including promotions or students repeating a class. Enrollment alone does not bill students: set/apply the destination period’s fee schedules afterwards. Individual enrollment remains available in each student’s **Details & enrollment** section. Student statements break balances down by originating period; payments settle open charges in due-date order across periods.

## Architecture

`src/app` owns routes and server-action entry points. `src/components` contains shared UI. `src/modules/finance/service.ts` owns transaction-safe posting and allocation rules. `src/modules/school` supplies authorized reporting queries and MongoDB aggregation pipelines. `src/server/db` contains the MongoDB connection, document validation, reference checks, indexes and shared balance aggregations. `npm run db:migrate` creates collections and indexes; it does not execute the preserved PostgreSQL migration files. The reusable UI skill is in `design/skills/school-finance-ui`.

Money is stored as integer minor units and validated before writes. Unique indexes protect admission numbers, enrollments, primary guardian links, receipt numbers, payment idempotency keys and posted external references. Financial writes increment a student version inside a snapshot transaction, causing competing allocations to retry against fresh data. Payments, receipt counters, allocations and audit events commit together with majority write concern. Class schedule application uses a bounded transaction per student and is safe to retry after partial completion. Charge amounts are snapshots; changing a schedule does not rewrite posted bills. Reversals retain original receipts and allocations and exclude them from active settlement calculations. CSV text values are escaped against spreadsheet formula injection. Expired sessions are checked at read time and cleaned by a TTL index.

This is a single-school fee receivables application. It does not collect online payments, move funds, send reminders, manage payroll, or provide a general accounting ledger. A reversal corrects the application's record; it does not issue a bank refund. Fee settlement and collection charts report the selected period. Student registers, outstanding reports and CSV exports separate current-period fees from live unpaid balances in earlier periods and show the combined debt through the selected period, excluding later periods. These are not historical “as of” snapshots. Earlier periods are identified by their start date. Debts remain on their original charges, without duplicate carry-forward charges. Student lists are paginated, while payment/charge/audit registers show a stated recent-record limit.

## Verify

```bash
npm run typecheck
npm test
npm run build
npm run test:smoke:cloudflare
npm run format:check
```

The default build targets Cloudflare Workers. For standard Node.js verification, use `npm run build:next` followed by `npm run test:smoke`.

Financial integration tests start an isolated temporary MongoDB replica set using `mongodb-memory-server`, never your configured school database. The first run downloads a MongoDB binary into `/tmp/schoolledger-mongodb-binaries`; tests require permission to start local processes and open a local port. They cover keyboard student selection, field-error focus, preservation of entered values, reversal confirmation, period-aware navigation, FIFO allocation, reusable credit, concurrent submissions, unique receipts/references, reversals, discounts, full transaction rollback, schedule reapplication, relationship constraints and cross-period settlement.

## Production configuration

Set `MONGODB_URI` and `MONGODB_DATABASE` using your host's secret/environment settings. Use a separate production database, `SEED_DEMO=false`, your school name/currency, and the initial administrator credentials for bootstrap. Run setup from a trusted release runner that can reach Atlas, then build/start the application:

```bash
npm ci
npm run db:migrate
npm run db:seed
npm run build:next
npm start
```

Use a setup role allowed to create collections and indexes. Use a runtime role restricted to the application database. Keep TLS certificate verification enabled. The application validates documents and references; direct manual writes to financial collections are unsupported. Keep `.env.local`, database exports and backups out of version control. Serve over HTTPS; production cookies are secure-only. Complete backup/restore, monitoring and browser acceptance checks before onboarding live records.

### Cloudflare Workers

The repository includes the OpenNext Cloudflare adapter and a checked-in `wrangler.jsonc`. The Worker name and `WORKER_SELF_REFERENCE` service are both `school-finacle`. Keep both values aligned with the Cloudflare dashboard project name; a mismatch causes deployment error 10143. No second Worker named `schoolledger` is needed.

For the connected GitHub repository, configure Workers Builds as follows:

| Setting        | Value                 |
| -------------- | --------------------- |
| Build command  | `npm run build`       |
| Deploy command | `npx wrangler deploy` |
| Root directory | Repository root       |
| Node.js        | 22 or later           |

`npm run build` runs the complete OpenNext build and removes private local environment fallbacks. The adapter invokes `npm run build:next` internally to avoid recursion. The explicit `build:cloudflare` command remains available. Wrangler synchronizes non-sensitive runtime variables from the checked-in `vars` configuration; `keep_vars` is false and the deploy script does not override it. Edit those values in `wrangler.jsonc` to keep deployments consistent. Building only with `build:next` produces `.next`, which is insufficient for Worker deployment and causes “Could not find compiled Open Next config.”

Set **runtime** `MONGODB_URI` as a secret under the Worker's **Settings → Variables and Secrets**. Its name is declared in `secrets.required`, so Wrangler checks for it during deployment. The declaration does not upload a value. With the CLI, use `npx wrangler secret put MONGODB_URI --name school-finacle` and paste only the connection string when prompted. Keep `MONGODB_DATABASE` in `vars` aligned with the database initialized by setup. Build-only secrets do not configure the running app. Never put the connection string or administrator password in `vars`. `ADMIN_PASSWORD` is used by local/release bootstrap and is not required by the running Worker. School name and currency are stored in MongoDB by setup. Run `npm run setup` once from your trusted local/release environment with the intended Atlas database and initial administrator credentials; do not seed demo data into production. Configure Atlas network access for the deployed host.

For an authenticated local CLI deployment, use `npm run deploy`. For local Workers verification:

```bash
npm run build:cloudflare
npm run test:smoke:cloudflare
npm run test:smoke:cloudflare:config
# Or preview interactively using your local environment:
npm run preview
```

The smoke check uses a disposable local MongoDB replica set and a temporary `.dev.vars` secret, never your Atlas database. The configuration check verifies that a missing secret returns a sign-in form error without issuing a session. `worker.ts` reads MongoDB configuration directly from the current request's Worker bindings, scopes each MongoDB client to that request, and closes it after the response stream ends or is cancelled. It does not depend on OpenNext copying secrets into `process.env`. Standard Node.js hosting reads its environment and retains its process connection pool. Dynamic school pages do not require an R2 cache. Keep `.dev.vars`, `.env.local`, `.open-next` and `.wrangler` out of Git; their ignore rules are included. The Cloudflare build removes private local environment fallbacks from OpenNext's generated module; configure runtime secrets explicitly. Use an ignored `.dev.vars` file for private local Worker preview bindings.

Direct Worker connections incur a connection handshake per request. See [Cloudflare's MongoDB connection guide](https://developers.cloudflare.com/workers/databases/third-party-integrations/mongodb/) and [OpenNext setup](https://opennext.js.org/cloudflare/get-started). Atlas's free tier covers the database only; Workers hosting has its own limits and pricing.

Choose email recovery, MFA, external payment integration and historical snapshot reporting explicitly before extending those workflows.
