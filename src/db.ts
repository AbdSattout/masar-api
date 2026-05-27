import { Database } from 'bun:sqlite';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

export type User = {
  id: number;
  telegramId: string;
  name: string;
  picture: string;
};

export type TelegramClaims = {
  id?: string;
  sub?: string;
  name?: string;
  picture?: string;
};

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegramId TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  picture TEXT NOT NULL
);
`;

export function openDatabase(filePath = join('data', 'database.sqlite')) {
  mkdirSync(dirname(filePath), { recursive: true });

  const db = new Database(filePath);
  db.exec(schema);
  return db;
}

export function getUserByTelegramId(db: Database, telegramId: string) {
  return db
    .prepare('SELECT id, telegramId, name, picture FROM users WHERE telegramId = ?')
    .get(telegramId) as User | undefined;
}

export function getUserById(db: Database, id: number) {
  return db
    .prepare('SELECT id, telegramId, name, picture FROM users WHERE id = ?')
    .get(id) as User | undefined;
}

export function createUser(
  db: Database,
  user: Pick<User, 'telegramId' | 'name' | 'picture'>
) {
  const result = db
    .prepare('INSERT INTO users (telegramId, name, picture) VALUES (?, ?, ?)')
    .run(user.telegramId, user.name, user.picture);

  return getUserById(db, Number(result.lastInsertRowid));
}

export function getOrCreateUser(db: Database, claims: TelegramClaims) {
  const telegramId = claims.id ?? claims.sub;

  if (!telegramId || !claims.name || !claims.picture) {
    return null;
  }

  const existing = getUserByTelegramId(db, telegramId);
  if (existing) {
    return existing;
  }

  return createUser(db, {
    telegramId,
    name: claims.name,
    picture: claims.picture,
  });
}

export function clearUsers(db: Database) {
  db.prepare('DELETE FROM users').run();

  try {
    db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run('users');
  } catch {
    // sqlite_sequence is only present after AUTOINCREMENT has been used.
  }
}
