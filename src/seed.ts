import { openDatabase, clearUsers, createUser } from './db';

const db = openDatabase();

clearUsers(db);

createUser(db, {
  telegramId: '1001',
  name: 'Seed User',
  picture: 'https://example.com/seed-user.png',
});

createUser(db, {
  telegramId: '1002',
  name: 'Seed User Two',
  picture: 'https://example.com/seed-user-two.png',
});

console.log('Seeded database');
