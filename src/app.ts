import { Elysia, t } from 'elysia';
import { openapi } from '@elysia/openapi';
import type { Database } from 'bun:sqlite';
import { verifyTelegramIdToken } from './telegram';
import { authRoutes } from './routes/auth';
import { dashboardRoutes } from './routes/dashboard';
import { mobileRoutes } from './routes/mobile';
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

  authRoutes(app, { db, jwtSecret, telegramClientId, verifyToken });
  dashboardRoutes(app, { db, jwtSecret });
  mobileRoutes(app, { db, jwtSecret });

  return app;
}

export function resetDatabase(db: Database) {
  clearDatabase(db);
}

export type { User };
