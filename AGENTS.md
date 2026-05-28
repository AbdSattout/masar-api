Tech stack
- Bun
- Elysia
- SQLite (local file)

Commands
- Test: bun test
- Seed: bun run src/seed.ts

Guidelines for contributors
- When you add or modify behavior, include tests and a deterministic seed script so others can reproduce and verify your changes.
- After making changes, commit them with a concise message describing why the change was made.
- For Elysia OpenAPI routes, add explicit `response` schemas or named `.model()` references for every documented status code; do not rely on inferred TypeScript return types or `fromTypes()` alone.
- If you use OpenAPI type generation, export the app instance and make sure the TypeScript toolchain is available so the generator can resolve declarations.
- Use proper HTTP status codes for errors and warnings so front-end integration stays simple.
- Treat org and course slugs as first-class identifiers.
- Org slugs are unique across the app; course slugs are unique within an org.
- Course content is gated by progress, and published courses are read-only.
- Organization roles are `owner`, `admin`, and `student`.
- Prefer integer timestamps over text timestamps.

Required .env variables
- JWT_SECRET (used to sign API JWTs)
- TELEGRAM_OAUTH_CLIENT_ID
- TELEGRAM_OAUTH_CLIENT_SECRET

Before running tests or server, run: bun install

Code organization updates
- Routes: the single-file routes in src/app.ts have been split into route modules under src/routes/ for clarity and easier testing. Current modules:
  - src/routes/auth.ts — authentication and profile endpoints (/auth/login, /users/me).
  - src/routes/dashboard.ts — dashboard/admin LMS endpoints for org ownership, course editing, chapter/lesson/block/question management, and publishing.
  - src/routes/mobile.ts — mobile/student LMS endpoints for discoverable orgs, published courses, enrollment, study flow, and progress.
  - src/routes/common.ts — small shared helpers used by route modules (error helpers, JWT helper).

- LMS separation rule: keep dashboard and mobile behavior in separate routes and separate OpenAPI tags. Dashboard endpoints must expose only orgs/courses a user manages; mobile endpoints must expose only student discovery, enrollment, study, and progress flows. Do not mix admin edit handlers into mobile routes or student study handlers into dashboard routes.

- DB module layout (refactor): the large monolithic src/db.ts has been split into smaller files under src/db/ to improve maintainability:
  - src/db/types.ts — All exported TypeScript types used across the application.
  - src/db/utils.ts — Small helpers: now(), normalizeSlug(), parse helpers.
  - src/db/mappers.ts — Functions mapping raw DB rows into typed objects.
  - src/db/queries.ts — The database functions and schema initialization (openDatabase, initializeSchema, queries and mutations).
  - src/db/schema.sql — The SQL schema file (kept for clarity). queries.ts embeds the schema string so initialization works without build tooling.
  - src/db.ts — Thin re-export wrapper to preserve the original import surface for the rest of the codebase.

Rationale: preserves existing public API while making the internals easier to reason about, test, and modify. When adding new DB behavior prefer adding it to queries.ts and keep pure utilities in utils/mappers.

Testing
- Unit tests have been added for core helpers and mappers:
  - test/utils.test.ts — tests for normalizeSlug, parseBoolean, parseOptions.
  - test/mappers.test.ts — tests for all mappers in src/db/mappers.ts.

Run the test suite with: bun test
