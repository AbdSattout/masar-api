import { Elysia, t } from 'elysia';
import { openapi } from '@elysia/openapi';
import { clearUsers, getOrCreateUser, getUserById, openDatabase, type User } from './db';
import { signJwt, verifyJwt } from './jwt';
import { verifyTelegramIdToken } from './telegram';
import type { Database } from 'bun:sqlite';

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

const sevenDays = 7 * 24 * 60 * 60;

function invalidJwt() {
  return { status: 401, error: 'Invalid JWT' };
}

export function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? openDatabase();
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

  return new Elysia()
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
    .post(
      '/auth/login',
      async ({ body, status }) => {
        const claims = await verifyToken(body.idToken, telegramClientId);

        if (!claims) {
          return status(401, { status: 401, error: 'Invalid idToken' });
        }

        const user = getOrCreateUser(db, claims);
        if (!user) {
          return status(401, { status: 401, error: 'Invalid idToken' });
        }

        const token = await signJwt(jwtSecret, {}, String(user.id), sevenDays);

        return {
          token,
          user: {
            id: user.id,
            name: user.name,
            picture: user.picture,
          },
        };
      },
      {
        body: t.Object({
          idToken: t.String(),
        }),
      }
    )
    .get('/users/me', async ({ headers, status }) => {
      const authorization = headers.authorization;

      if (!authorization?.startsWith('Bearer ')) {
        return status(401, invalidJwt());
      }

      const payload = await verifyJwt(jwtSecret, authorization.slice(7));
      const userId = typeof payload?.sub === 'string' ? Number(payload.sub) : Number.NaN;

      if (!payload || !Number.isInteger(userId)) {
        return status(401, invalidJwt());
      }

      const user = getUserById(db, userId);
      if (!user) {
        return status(401, invalidJwt());
      }

      return {
        id: user.id,
        name: user.name,
        picture: user.picture,
      };
    });
}

export function resetDatabase(db: Database) {
  clearUsers(db);
}

export type { User };
