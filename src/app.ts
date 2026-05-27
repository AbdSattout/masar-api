import { Elysia, t } from 'elysia';
import { openapi } from '@elysia/openapi';
import type { Database } from 'bun:sqlite';
import { verifyTelegramIdToken } from './telegram';
import { authRoutes } from './routes/auth';
import { lmsRoutes } from './routes/lms';
import { initializeSchema, openDatabase, clearDatabase, type User } from './db';

type CreateAppOptions = {
  db?: Database;
  jwtSecret?: string;
  telegramClientId?: string;
  verifyTelegramToken?: (idToken: string, clientId: string) => Promise<{
    id: string;
    name: string;
    picture: string;
  } | null>;
};

const errorSchema = t.Object({
  status: t.Number(),
  error: t.String(),
}, {
  description: 'Error response returned when a request fails.',
});

const userSchema = t.Object({
  id: t.Number(),
  name: t.String(),
  picture: t.String(),
}, {
  description: 'Public user profile returned by auth and profile endpoints.',
});

const authLoginResponseSchema = t.Object({
  token: t.String(),
  user: userSchema,
}, {
  description: 'JWT token and user profile returned after successful Telegram login.',
});

const availabilitySchema = t.Object({
  available: t.Boolean(),
}, {
  description: 'Whether the requested slug is currently available.',
});

const organizationSchema = t.Object({
  id: t.Number(),
  slug: t.String(),
  name: t.String(),
  image: t.String(),
  description: t.String(),
  visibility: t.Union([t.Literal('public'), t.Literal('private')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Organization record returned by organization endpoints.',
});

const courseSchema = t.Object({
  id: t.Number(),
  organizationId: t.Number(),
  slug: t.String(),
  name: t.String(),
  cover: t.String(),
  description: t.String(),
  status: t.Union([t.Literal('draft'), t.Literal('published')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Course record returned by course endpoints.',
});

const chapterSchema = t.Object({
  id: t.Number(),
  name: t.String(),
  lessons: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
    })
  ),
}, {
  description: 'Chapter outline with lesson names for course details.',
});

const questionSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  text: t.String(),
  options: t.Array(t.String()),
  correctOptionIndex: t.Number(),
  difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
  shuffleOptions: t.Boolean(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Question attached to a learning block.',
});

const blockSchema = t.Object({
  id: t.Number(),
  lessonId: t.Number(),
  content: t.String(),
  questionId: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Learning block content returned by block details.',
});

const progressSchema = t.Object({
  id: t.Number(),
  userId: t.Number(),
  blockId: t.Number(),
  completed: t.Boolean(),
  correct: t.Boolean(),
  attempts: t.Number(),
  completedAt: t.Union([t.Number(), t.Null()]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'User progress for a learning block.',
});

const enrollmentSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  userId: t.Number(),
  enrolledAt: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Enrollment record created when a user joins a course.',
});

const courseDetailResponseSchema = t.Object({
  course: courseSchema,
  chapters: t.Array(chapterSchema),
  nextBlockId: t.Union([t.Number(), t.Null()]),
  totalBlocks: t.Number(),
}, {
  description: 'Full course outline plus the next unlocked block for the current user.',
});

const blockDetailResponseSchema = t.Object({
  block: blockSchema,
  question: questionSchema,
  progress: t.Union([progressSchema, t.Null()]),
}, {
  description: 'Block payload, question, and the caller\'s progress if it exists.',
});



export function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? openDatabase();
  initializeSchema(db);
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  const telegramClientId =
    options.telegramClientId ??
    process.env.TELEGRAM_OAUTH_CLIENT_ID ??
    process.env.AUTH_CLIENT_ID;
  const verifyToken = options.verifyTelegramToken ?? verifyTelegramIdToken;

  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required');
  }

  if (!telegramClientId) {
    throw new Error('TELEGRAM_OAUTH_CLIENT_ID is required');
  }

  const app = new Elysia()
    .use(
      openapi({
        documentation: {
          info: {
            title: 'Masar API',
            version: '1.0.0',
          },
        },
      })
    )
  ;

  // Register auth routes (login, profile)
  authRoutes(app, { db, jwtSecret, telegramClientId, verifyToken });

  // Register lms routes
  lmsRoutes(app, { db, jwtSecret });

  return app;
}

export function resetDatabase(db: Database) {
  clearDatabase(db);
}

export type { User };
