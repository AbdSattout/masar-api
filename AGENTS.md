Tech stack
- Bun
- Elysia
- SQLite (local file)

Project description
- Arabic, community-driven LMS focused on interactive learning.
- Users sign in with Telegram OAuth, create organizations, and build courses collaboratively.
- Learning content is organized as organization libraries, courses, chapters, lessons, blocks, and reusable question banks.
- Progress is tracked per block, with XP, enrollments, course publishing, and draft-only editing already implemented in the backend.

Current implementation status
- Done
  - Telegram OAuth login with JWT session issuance
  - Current user profile lookup
  - Organization creation and public/private visibility
  - Organization membership roles: owner, admin, student
  - Course slug availability checks
  - Draft and published course states
  - Dashboard-only course editing and publishing
  - Course structure: chapters, lessons, blocks
  - Course question bank with difficulty and shuffled options
  - Mobile home feed with joined orgs, enrolled courses, and discoverable courses
  - Mobile course discovery, enrollment, study flow, progress view, and block locking
  - Course chapter/lesson completion state in mobile responses
  - Resume target lookup for the current course
  - Mobile answer submission route that records progress and reuses existing XP rules
  - Per-block progress tracking
  - XP event recording for solved blocks and completed courses
  - Deterministic seed script
  - Core helper and mapper unit tests
- Partial
  - Markdown content in blocks exists, but there is no richer file library abstraction yet
  - Courses are block-based with questions, but there is no separate quiz entity or final course quiz flow yet
  - Mobile dashboard separation exists, but search, streaks, levels, roadmaps, certificates, and explicit no-XP restudy rules still need product-level polishing
- Todo
  - Organization member invites and richer collaboration workflows
  - Reusable file library for course assets
  - Random quiz generation from the question bank
  - Final course quiz and course completion rules based on it
  - XP calculation and level system with motivational messaging
  - Weekly streak tracking and rewards
  - Roadmaps made of ordered courses with estimated duration and difficulty
  - Course prerequisites and placement testing
  - Student Q&A / community answers with XP rewards
  - Profiles, customization, badges, leaderboard, notifications, and admin/reporting tools
  - Search across organizations and courses
  - Certificate generation and verification
  - Optional English translation and future video streaming support
  - Explicit quiz retry/penalty rules for wrong answers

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

Optional / future environment variables
- TELEGRAM_OAUTH_CLIENT_SECRET (not used by the current backend code)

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
  - test/lms.test.ts — exercises the current LMS flow: org visibility, draft publishing rules, block locking, attempts, and XP events.

Product backlog checklist
- Phase 1
  - [x] Organizations
  - [x] Courses
  - [x] Questions and lessons
  - [x] Progress per course block
  - [x] XP
  - [x] Resume from the last completed point
- Phase 2
  - [ ] Add members to organizations
  - [ ] Search for courses and organizations
  - [ ] Random quizzes
  - [ ] Weekly streaks
  - [ ] Roadmaps
  - [ ] Course prerequisites
  - [ ] Placement test
  - [ ] Levels and motivational messages
  - [ ] Mobile feedback effects and sounds
  - [ ] Certificates and verification
  - [ ] Personalized course recommendations
- Phase 3
  - [ ] Profile customization
  - [ ] Student comments and answers inside courses
  - [ ] User publishing/community posts
  - [ ] Badges
  - [ ] User-vs-user quizzes
  - [ ] Leaderboards
  - [ ] Improved roadmaps
  - [ ] Role expansion to owner/admin/editor
  - [ ] AI features and paid AI workflows
  - [ ] Admin UI and report tools
  - [ ] Invites for private organizations or courses
  - [ ] English language support and course translation
  - [ ] Video streaming instead of YouTube embeds
  - [ ] Wrong-answer retry/penalty logic

Run the test suite with: bun test
