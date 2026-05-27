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

Required .env variables
- JWT_SECRET (used to sign API JWTs)
- TELEGRAM_OAUTH_CLIENT_ID
- TELEGRAM_OAUTH_CLIENT_SECRET

Before running tests or server, run: bun install
