# Quality and performance test data

Read this before changing a test dataset or adding a business table, record kind, role, permission boundary or major page.

## Startup

Use a fresh local instance with its own `APP_STORAGE_DIR`, an empty business database, `APP_PUBLIC_ORIGIN=http://127.0.0.1:<port>`, `APP_TEST_DATA=quality` and a private 12–128 character `QUALITY_SEED_PASSWORD` supplied by the test environment. The normal configuration has neither test setting. A production build can run in this isolated setup. Keep sample data, Demo Mode, external model services, mail credentials and shared workers off.

Disable outbound email services on the quality instance, including SMTP channels and the system mailer. Actions performed during tests, such as approval decisions, can trigger notifications even though generation itself sends nothing.

Keep the WhatsApp number in demo mode. With a test-only application encryption key, even an administrator gets 404 for update, delete and check. Without that key, update fails earlier with 503. Do not connect a real number to test these operations.

The main database must be SQLite (for example `DB_FILENAME=/path/to/quality.sqlite`) or loopback PostgreSQL/MySQL (`DB_DATABASE=quality`). Test names are `quality`, a suffixed `quality_…` or `quality-…`, `test_…` or the database test harness's `nbt_…`. SQLite files end in `.sqlite` or `.db`. The default disk must be local filesystem storage.

For PostgreSQL tests, create a dedicated database and set `PGDATABASE=test_nococrm` as in CI. The harness creates an `nbt_…` schema per case inside that database. A test schema alone does not qualify the default `postgres` database for seeding.

`server/config/app.ts` declares the settings. The last provider in `server/providers/index.ts`, `server/test-data/provider.ts`, awaits generation in `ready()` and writes `quality/manifest.json` in application storage. A missing switch skips all fixture work. A failed isolation check stops startup before fixture writes.

## Data and permissions

- `server/test-data/quality/seed.ts` checks for unrelated data before creating users, assigning explicit roles with the CRM's Users role scope, and inserting records in one transaction. The native authentication service hashes credentials. The approval lifecycle creates and transitions requests on a fixed clock, so approver rules and decisions work normally. The generator does not enqueue messages or call a model.
- `fixtures.ts` derives stable IDs from seed 7301 and semantic names. Keep existing keys and markers. The `quality-dataset-v1` settings row retains the original IDs on older isolated databases. A repeat start on an intact dataset reuses it. Start with a fresh database after destructive tests.
- The six identities in `identities.ts` are root, two managers, two representatives and a Member-only user. Four owners each have a main and a spare record of every kind. Additional records exercise a pooled and a converted lead, all nine opportunity stages, shared and completed tasks, three independent pending decisions and two closed approvals. Totals are 10 leads, 8 companies, 8 contacts, 17 opportunities, 10 tasks and 13 approvals.
- At generation time `seed.ts` reads `apiDocsToken.getDocument()` once. For the administrator and each other identity it checks every distinct `x-cli.action`. The CRM actor's authorization context checks `type:id/action` with `can`. The Config plugin declares `config.application/read` and `config.application/update` without the type. Check those actions on the `config.application` settings item and keep the documented names in the manifest. The Agents caller gate supplies the other actions. Roster access (`agents.agents/view`) requires app membership, including Member. Keep record-scoped grants suffixed with `.related`. The root-only administration labels in `declarations.ts` cover operations without a documented action.
- Each protected ID needs one base entry without `on` for marker checks and read-back. Use `on` for exceptions, such as an administrator reading a mailbox through Team mail. Match the API document's path templates, including parameter names.
- For each CRM record type, use the same documented delete operation (for example `DELETE /api/companies/{companyId}`) in the declaration, the protected record's `on` and `bindings.paths`. Bind the representative's spare ID only in the parameter map. A concrete ID in `on` would make the scanner fall back to the edit list, even when the caller cannot delete the record.
- `related.ts` supplies the marked comment, company signal, model results, in-app message, terminal accepted and failed deliveries, private assistant conversations, revoked mailbox and simulated WhatsApp conversation. `bindings.ts` projects relationships and selects IDs per API path. `declarations.ts` describes operations without a business action in the API document. Keep credentials out of the manifest, which references the password by environment variable name only.
- `scan-records.ts` adds local files, private plans, a second pending review, offline agent and mail fixtures, disabled API keys and a service identity without login or business grants. Keep the same private password across starts. The scanner derives separate invitation tokens from it. Only hashes go into the database.
- `scan-bindings.ts` supplies operation-specific inputs. Give independent transitions separate targets when an earlier write would settle the later one. Describe outstanding prerequisites in `conditions.ts` with the affected operations and expected responses. A condition leaves the result unverified.

Maintain these records and their permission lists alongside the features they cover. Run `pnpm exec vitest run tests/logic/quality-test-data.test.ts` to compare persisted relationships, API declarations, protected markers and authorization outcomes. Check two fresh starts for identical data and manifest output and generation under a minute. See the quality-flow Skill's `test-data.md` for the integration contract.

To run the full permission scanner in the same suite, set `QUALITY_PERMISSION_ENGINE` to the absolute path of the trusted `quality-dimension-permissions/scan/engine.mjs` from Studio. It runs against a separate disposable test application. The test checks sign-in, sessions, inventory coverage and successful permission checks on all six CRM delete operations against their spare records. The suite also checks suggestion access, conversation linking, zero failed operations and an explanation for every unverified operation. Without the external module, the suite still checks the manifest against the live API document and exercises record access.

## Performance baseline

Use a separate disposable instance with the same isolation settings and private `QUALITY_SEED_PASSWORD` as above. Set `APP_TEST_DATA=perf`, `APP_TEST_DATA_ISOLATED=true` and a loopback listener (`APP_SERVER_HOST=127.0.0.1`). Use a dedicated storage directory and the local filesystem disk rooted there. The test database names above work, as do `perf`, `performance` and their suffixed forms, for example `DB_DATABASE=perf` on loopback PostgreSQL or `DB_FILENAME=/path/to/perf.sqlite`. Keep the password unchanged across restarts. Unset the dataset switch after provisioning. Repeating the import checks the existing IDs and relationships and fails if they have changed. Use a fresh database and storage after destructive tests.

`server/test-data/perf/` owns baseline `nococrm-v1` with seed 1367. Keep series names, indexes and counts stable. Append new series for new coverage. The four test users are an administrator, two sales managers and a representative. Sign in with the generated administrator (`perf_admin`) to open the private mailbox, assistant conversations and personal API key. Both API keys are disabled. The system key belongs to a separate service account with no grants.

| Data                                                           | Fixture rows                |
| -------------------------------------------------------------- | --------------------------- |
| Companies, contacts, leads, opportunities                      | 2,000, 6,000, 10,000, 6,000 |
| Tasks, approvals, history entries                              | 20,000, 400, 88,800         |
| Company checks and signals                                     | 2,000 each                  |
| Mail accounts, sender identities, folders                      | 1 each                      |
| Mail messages, folder links, participants                      | 10,000, 10,000, 20,000      |
| WhatsApp numbers, contacts, conversations, messages            | 2, 2,000, 2,000, 10,000     |
| Assistant conversations and messages                           | 1,000 and 4,000             |
| Skill, skill version, default access rule                      | 1 each                      |
| Users including the service account, explicit role assignments | 5 each                      |
| API keys, system key links                                     | 2 and 1                     |

The provider writes `performance/manifest.json` and `performance/params.json` under `APP_STORAGE_DIR`. The manifest's `counts` describe the listed records including one installed schedule. Its `tableCounts` include installation data. The parameter file has a flat `params` map and `missing` reasons. Pass the file as `paramsFile` and copy its `routeBindings` into the page inventory configuration. These overrides distinguish record kinds, WhatsApp and assistant conversations, and the two settings forms sharing a key. Use the manifest's `bindings.paths` for API-specific overrides.

Run `pnpm exec vitest run tests/logic/performance-test-data.test.ts` to verify initialization, route parameters, relationships and reimport on a sample. The test substitutes only the series sizes in `server/test-data/perf/volumes.ts` and checks the original sizes. Run `PERFORMANCE_TEST_FULL=1 pnpm exec vitest run tests/logic/performance-test-data.test.ts` for the full baseline and the same assertions. The provider logs generation time in `Loaded performance test data`. Vitest also times startup, route checks and reimport. Deployed instances always generate the full baseline.
