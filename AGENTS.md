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
