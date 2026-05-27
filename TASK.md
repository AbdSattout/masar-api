Task: Implement two routes

Scope
- Implement two routes in a Bun + Elysia server. Keep changes minimal and focused on the two required endpoints.

Routes to implement
- POST /auth/login
  - Request body: { idToken: string }
  - Response: { token: string, user: { id: number, name: string, picture: string } }
  - Public: no Bearer auth required

- GET /users/me
  - Requires Authorization: Bearer <token>
  - Response: { id: number, name: string, picture: string }

Authentication
- Use HS256 JWTs signed with JWT_SECRET. Tokens should expire in 7 days. The token subject should be the user's id (as string).

Data
- Use a local SQLite database. User model must include: id (integer), telegramId (string), name (string), picture (string).
- Implement getOrCreateUser: given decoded Telegram JWT claims (id, name, picture), find user by telegramId or create one.

Errors
- Invalid idToken -> respond 401 with a meaningful error.
- Missing/invalid Bearer token -> respond 401 with JSON: { status: 401, error: "Invalid JWT" }

Tests & Seed
- Every change that adds behavior must include tests and a deterministic seed script.
- Tests should cover: successful login returning token & user, and users/me returning the user when presented a valid token.

Files to update
- src/ (routes, db, seed, tests)
- package.json (scripts: test, seed)
- .gitignore (ignore data/database.sqlite and .env)
