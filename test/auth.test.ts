import { afterEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createApp } from '../src/app';
import { clearUsers } from '../src/db';

const db = new Database(':memory:');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegramId TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  picture TEXT NOT NULL
);
`);

const verifyTelegramToken = async (idToken: string) => {
  if (idToken !== 'valid-id-token') {
    return null;
  }

  return {
    id: 'telegram-123',
    name: 'Ada Lovelace',
    picture: 'https://example.com/ada.png',
  };
};

const app = createApp({
  db,
  jwtSecret: 'test-secret',
  telegramClientId: 'telegram-client-id',
  verifyTelegramToken,
});

afterEach(() => {
  clearUsers(db);
});

describe('auth routes', () => {
  it('logs in and returns a token and user', async () => {
    const response = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken: 'valid-id-token' }),
      })
    );

    expect(response.status).toBe(200);

    const data = (await response.json()) as {
      token: string;
      user: { id: number; name: string; picture: string };
    };

    expect(data.user).toEqual({
      id: 1,
      name: 'Ada Lovelace',
      picture: 'https://example.com/ada.png',
    });
    expect(data.token).toBeTruthy();
  });

  it('returns the current user for a valid bearer token', async () => {
    const loginResponse = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken: 'valid-id-token' }),
      })
    );

    const loginData = (await loginResponse.json()) as { token: string };

    const response = await app.handle(
      new Request('http://localhost/users/me', {
        headers: {
          Authorization: `Bearer ${loginData.token}`,
        },
      })
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: 1,
      name: 'Ada Lovelace',
      picture: 'https://example.com/ada.png',
    });
  });

  it('returns invalid jwt for missing bearer token', async () => {
    const response = await app.handle(new Request('http://localhost/users/me'));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      status: 401,
      error: 'Invalid JWT',
    });
  });

  it('returns invalid jwt for a malformed bearer token', async () => {
    const response = await app.handle(
      new Request('http://localhost/users/me', {
        headers: {
          Authorization: 'Bearer not-a-jwt',
        },
      })
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      status: 401,
      error: 'Invalid JWT',
    });
  });

  it('rejects an invalid id token', async () => {
    const response = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken: 'bad-token' }),
      })
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      status: 401,
      error: 'Invalid idToken',
    });
  });

  it('accepts the legacy AUTH_CLIENT_ID env name', async () => {
    const previousTelegramClientId = process.env.TELEGRAM_OAUTH_CLIENT_ID;
    const previousAuthClientId = process.env.AUTH_CLIENT_ID;

    delete process.env.TELEGRAM_OAUTH_CLIENT_ID;
    process.env.AUTH_CLIENT_ID = 'legacy-client-id';

    const observedClientIds: string[] = [];

    const envApp = createApp({
      db,
      jwtSecret: 'test-secret',
      verifyTelegramToken: async (_idToken, clientId) => {
        observedClientIds.push(clientId);

        return {
          id: 'telegram-456',
          name: 'Grace Hopper',
          picture: 'https://example.com/grace.png',
        };
      },
    });

    const response = await envApp.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken: 'valid-id-token' }),
      })
    );

    process.env.TELEGRAM_OAUTH_CLIENT_ID = previousTelegramClientId;
    process.env.AUTH_CLIENT_ID = previousAuthClientId;

    expect(response.status).toBe(200);
    expect(observedClientIds).toEqual(['legacy-client-id']);
  });
});
