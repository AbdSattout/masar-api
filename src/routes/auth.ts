import { t } from 'elysia';
import { signJwt } from '../jwt';
import { getOrCreateUser, getUserById } from '../db';
import { authLoginResponseSchema, unauthorizedSchema, userSchema } from './schemas';
import { getCurrentUserId, invalidJwt } from './common';

const sevenDays = 7 * 24 * 60 * 60;

export function authRoutes(app: any, options: { db: any; jwtSecret: string; telegramClientId: string; verifyToken: any }) {
  const { db, jwtSecret, telegramClientId, verifyToken } = options;

  app.post(
    '/auth/login',
    async ({ body, status }: any) => {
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
      detail: {
        summary: 'Sign in with Telegram',
        description: 'Validates a Telegram ID token, creates the user if needed, and returns a JWT plus the public user profile. Returns 401 when the token is invalid.',
      },
      body: t.Object({ idToken: t.String() }, { description: 'Telegram ID token obtained from the client sign-in flow.' }),
      response: {
        200: authLoginResponseSchema,
        401: unauthorizedSchema,
      },
    }
  );

  app.get('/users/me', async ({ headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const user = getUserById(db, userId);
    if (!user) {
      return status(401, invalidJwt());
    }

    return { id: user.id, name: user.name, picture: user.picture };
  }, {
    detail: { summary: 'Get current user', description: 'Returns the authenticated user profile from the bearer token. Returns 401 when the token is missing or invalid.' },
    response: { 200: userSchema, 401: unauthorizedSchema },
  });
}

// small helpers (getCurrentUserId and invalidJwt) are provided by ./common
