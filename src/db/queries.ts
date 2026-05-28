import { Database } from 'bun:sqlite';
import { dirname, join } from 'node:path';
import { mkdirSync, unlinkSync } from 'node:fs';
import {
  mapOrganization,
  mapCourse,
  mapOrganizationMember,
  mapChapter,
  mapLesson,
  mapCourseEnrollment,
  mapQuestion,
  mapBlock,
  mapProgress,
  mapXpEvent,
  mapFile,
  mapMediaFile,
} from './mappers';
import { normalizeSlug, now } from './utils';
import type {
  User,
  TelegramClaims,
  Organization,
  OrganizationVisibility,
  OrganizationRole,
  CourseStatus,
  Course,
  Chapter,
  Lesson,
  Question,
  Block,
  QuestionDifficulty,
  XpEventType,
  MediaFileType,
  MediaFile,
} from './types';

const schemaSql = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegramId TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  picture TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  image INTEGER NOT NULL REFERENCES media_files(id),
  description TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'student')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  cover TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id, slug)
);

CREATE TABLE IF NOT EXISTS course_enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (course_id, user_id)
);

CREATE TABLE IF NOT EXISTS chapters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  options TEXT NOT NULL,
  correct_option_index INTEGER NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  shuffle_options INTEGER NOT NULL CHECK (shuffle_options IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  question_id INTEGER NOT NULL UNIQUE REFERENCES questions(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  block_id INTEGER NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
  correct INTEGER NOT NULL CHECK (correct IN (0, 1)),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, block_id)
);

CREATE TABLE IF NOT EXISTS xp_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('block_solved', 'course_completed')),
  reference_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS media_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_type TEXT NOT NULL CHECK (file_type IN ('image', 'video', 'document')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS course_media_files (
  id INTEGER PRIMARY KEY REFERENCES media_files(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  caption TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_course_media_files_course_id ON course_media_files(course_id);
`;

export function initializeSchema(db: Database) {
  db.exec('PRAGMA foreign_keys = ON;');
  if (schemaSql) db.exec(schemaSql);
}

export function openDatabase(filePath = join('data', 'database.sqlite')) {
  mkdirSync(dirname(filePath), { recursive: true });

  const db = new Database(filePath);
  initializeSchema(db);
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

export function createUser(db: Database, user: Pick<User, 'telegramId' | 'name' | 'picture'>) {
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
  if (existing) return existing;

  return createUser(db, { telegramId, name: claims.name, picture: claims.picture });
}

export function clearUsers(db: Database) {
  db.prepare('DELETE FROM users').run();

  try {
    db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run('users');
  } catch {
    // sqlite_sequence is only present after AUTOINCREMENT has been used.
  }
}

export function clearDatabase(db: Database) {
  db.prepare('DELETE FROM progress').run();
  db.prepare('DELETE FROM xp_events').run();
  db.prepare('DELETE FROM blocks').run();
  db.prepare('DELETE FROM questions').run();
  db.prepare('DELETE FROM lessons').run();
  db.prepare('DELETE FROM chapters').run();
  db.prepare('DELETE FROM course_enrollments').run();
  db.prepare('DELETE FROM organization_members').run();
  db.prepare('DELETE FROM courses').run();
  db.prepare('DELETE FROM organizations').run();
  db.prepare('DELETE FROM course_media_files').run();
  db.prepare('DELETE FROM media_files').run();
  db.prepare('DELETE FROM users').run();

  try {
    db.prepare('DELETE FROM sqlite_sequence').run();
  } catch {
    // sqlite_sequence only exists after AUTOINCREMENT tables are used.
  }
}

export function getOrganizationById(db: Database, id: number) {
  const row = db
    .prepare('SELECT id, slug, name, image, description, visibility, created_at, updated_at FROM organizations WHERE id = ?')
    .get(id);

  return row ? mapOrganization(row) : undefined;
}

export function getOrganizationBySlug(db: Database, slug: string) {
  const row = db
    .prepare('SELECT id, slug, name, image, description, visibility, created_at, updated_at FROM organizations WHERE slug = ?')
    .get(normalizeSlug(slug));

  return row ? mapOrganization(row) : undefined;
}

export function listOrganizationsByMemberRoles(db: Database, userId: number, roles: OrganizationRole[] = ['owner', 'admin']) {
  const placeholders = roles.map(() => '?').join(', ');
  return db.prepare(
    `SELECT organizations.id, organizations.slug, organizations.name, organizations.image, organizations.description, organizations.visibility, organizations.created_at, organizations.updated_at, organization_members.role
     FROM organizations
     JOIN organization_members ON organization_members.organization_id = organizations.id
     WHERE organization_members.user_id = ? AND organization_members.role IN (${placeholders})
     ORDER BY organizations.created_at, organizations.id`
  ).all(userId, ...roles).map((row: any) => ({
    organization: mapOrganization(row),
    role: row.role as OrganizationRole,
  }));
}

export function listAccessibleOrganizations(db: Database, userId?: number | null) {
  return db.prepare(
    `SELECT organizations.id, organizations.slug, organizations.name, organizations.image, organizations.description, organizations.visibility, organizations.created_at, organizations.updated_at, organization_members.role
     FROM organizations
     LEFT JOIN organization_members
       ON organization_members.organization_id = organizations.id
      AND organization_members.user_id = ?
     WHERE organizations.visibility = 'public' OR organization_members.user_id IS NOT NULL
     ORDER BY organizations.created_at, organizations.id`
  ).all(userId ?? null).map((row: any) => ({
    organization: mapOrganization(row),
    role: (row.role ?? null) as OrganizationRole | null,
  }));
}

export function isOrganizationSlugAvailable(db: Database, slug: string) {
  return !getOrganizationBySlug(db, slug);
}

export function createOrganization(db: Database, input: { ownerId: number; slug?: string; name: string; image: number; description: string; visibility?: OrganizationVisibility; }) {
  const slug = normalizeSlug(input.slug ?? input.name);

  if (!isOrganizationSlugAvailable(db, slug)) throw new Error('Organization slug is taken');

  const timestamp = now();
  const result = db
    .prepare('INSERT INTO organizations (slug, name, image, description, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(slug, input.name, input.image, input.description, input.visibility ?? 'public', timestamp, timestamp);

  const organization = getOrganizationById(db, Number(result.lastInsertRowid));
  if (!organization) throw new Error('Failed to create organization');

  db.prepare('INSERT INTO organization_members (organization_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(organization.id, input.ownerId, 'owner', timestamp, timestamp);

  return organization;
}

export function getOrganizationMemberRole(db: Database, organizationId: number, userId: number) {
  const row = db.prepare('SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ?').get(organizationId, userId) as { role: OrganizationRole } | undefined;
  return row?.role;
}

export function isOrganizationMember(db: Database, organizationId: number, userId: number) {
  return Boolean(getOrganizationMemberRole(db, organizationId, userId));
}

export function isOrganizationAdminOrOwner(db: Database, organizationId: number, userId: number) {
  const role = getOrganizationMemberRole(db, organizationId, userId);
  return role === 'owner' || role === 'admin';
}

export function ensureOrganizationMember(db: Database, organizationId: number, userId: number, role: OrganizationRole = 'student') {
  const timestamp = now();

  db.prepare('INSERT OR IGNORE INTO organization_members (organization_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(organizationId, userId, role, timestamp, timestamp);

  const row = db.prepare('SELECT id, organization_id, user_id, role, created_at, updated_at FROM organization_members WHERE organization_id = ? AND user_id = ?').get(organizationId, userId);

  return row ? mapOrganizationMember(row) : undefined;
}

export function getCourseById(db: Database, id: number) {
  const row = db.prepare('SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE id = ?').get(id);
  return row ? mapCourse(row) : undefined;
}

export function listCoursesByOrganizationId(db: Database, organizationId: number) {
  return db.prepare('SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE organization_id = ? ORDER BY created_at, id').all(organizationId).map(mapCourse);
}

export function getCourseByOrganizationAndSlug(db: Database, organizationId: number, slug: string) {
  const row = db.prepare('SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE organization_id = ? AND slug = ?').get(organizationId, normalizeSlug(slug));
  return row ? mapCourse(row) : undefined;
}

export function getCourseByOrganizationSlugAndSlug(db: Database, organizationSlug: string, slug: string) {
  const organization = getOrganizationBySlug(db, organizationSlug);
  if (!organization) return undefined;
  return getCourseByOrganizationAndSlug(db, organization.id, slug);
}

export function isCourseSlugAvailable(db: Database, organizationId: number, slug: string) {
  return !getCourseByOrganizationAndSlug(db, organizationId, slug);
}

export function createCourse(db: Database, input: { organizationId: number; slug?: string; name: string; cover: string; description: string; status?: CourseStatus; }) {
  const slug = normalizeSlug(input.slug ?? input.name);
  if (!isCourseSlugAvailable(db, input.organizationId, slug)) throw new Error('Course slug is taken');

  const timestamp = now();
  const result = db.prepare('INSERT INTO courses (organization_id, slug, name, cover, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(input.organizationId, slug, input.name, input.cover, input.description, input.status ?? 'draft', timestamp, timestamp);

  const course = getCourseById(db, Number(result.lastInsertRowid));
  if (!course) throw new Error('Failed to create course');
  return course;
}

export function canUserViewOrganizationCourses(db: Database, organizationId: number, userId?: number | null) {
  const organization = getOrganizationById(db, organizationId);
  if (!organization) return false;
  if (organization.visibility === 'public') return true;
  if (!userId) return false;
  return isOrganizationMember(db, organizationId, userId);
}

export function canUserViewCourse(db: Database, courseId: number, userId?: number | null) {
  const course = getCourseById(db, courseId);
  if (!course) return false;
  const organization = getOrganizationById(db, course.organizationId);
  if (!organization) return false;
  if (course.status === 'draft') return Boolean(userId && isOrganizationAdminOrOwner(db, course.organizationId, userId));
  if (organization.visibility === 'private') return Boolean(userId && isOrganizationMember(db, course.organizationId, userId));
  return true;
}

export function canUserEditCourse(db: Database, courseId: number, userId: number) {
  const course = getCourseById(db, courseId);
  if (!course || course.status !== 'draft') return false;
  return isOrganizationAdminOrOwner(db, course.organizationId, userId);
}

export function updateCourse(db: Database, courseId: number, input: Partial<Pick<any, 'name' | 'cover' | 'description' | 'slug'>>) {
  const course = getCourseById(db, courseId);
  if (!course) throw new Error('Course not found');
  if (course.status !== 'draft') throw new Error('Published courses cannot be edited');

  const nextSlug = input.slug ? normalizeSlug(input.slug as string) : course.slug;
  if (nextSlug !== course.slug && !isCourseSlugAvailable(db, course.organizationId, nextSlug)) throw new Error('Course slug is taken');

  const timestamp = now();
  db.prepare('UPDATE courses SET slug = ?, name = ?, cover = ?, description = ?, updated_at = ? WHERE id = ?').run(nextSlug, input.name ?? course.name, input.cover ?? course.cover, input.description ?? course.description, timestamp, courseId);

  return getCourseById(db, courseId);
}

export function getChapterById(db: Database, id: number) {
  const row = db.prepare('SELECT id, course_id, name, created_at, updated_at FROM chapters WHERE id = ?').get(id);
  return row ? mapChapter(row) : undefined;
}

export function getLessonById(db: Database, id: number) {
  const row = db.prepare('SELECT id, chapter_id, name, created_at, updated_at FROM lessons WHERE id = ?').get(id);
  return row ? mapLesson(row) : undefined;
}

export function listQuestionsByCourseId(db: Database, courseId: number) {
  return db.prepare('SELECT id, course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at FROM questions WHERE course_id = ? ORDER BY created_at, id').all(courseId).map(mapQuestion);
}

export function updateChapter(db: Database, chapterId: number, input: { name?: string }) {
  const chapter = getChapterById(db, chapterId);
  if (!chapter) throw new Error('Chapter not found');

  const timestamp = now();
  db.prepare('UPDATE chapters SET name = ?, updated_at = ? WHERE id = ?').run(input.name ?? chapter.name, timestamp, chapterId);

  return getChapterById(db, chapterId);
}

export function updateLesson(db: Database, lessonId: number, input: { name?: string }) {
  const lesson = getLessonById(db, lessonId);
  if (!lesson) throw new Error('Lesson not found');

  const timestamp = now();
  db.prepare('UPDATE lessons SET name = ?, updated_at = ? WHERE id = ?').run(input.name ?? lesson.name, timestamp, lessonId);

  return getLessonById(db, lessonId);
}

export function updateBlock(db: Database, blockId: number, input: { content?: string; questionId?: number }) {
  const block = getBlockById(db, blockId);
  if (!block) throw new Error('Block not found');

  const timestamp = now();
  db.prepare('UPDATE blocks SET content = ?, question_id = ?, updated_at = ? WHERE id = ?').run(input.content ?? block.content, input.questionId ?? block.questionId, timestamp, blockId);

  return getBlockById(db, blockId);
}

export function updateQuestion(db: Database, questionId: number, input: Partial<Pick<Question, 'text' | 'options' | 'correctOptionIndex' | 'difficulty' | 'shuffleOptions'>>) {
  const question = getQuestionById(db, questionId);
  if (!question) throw new Error('Question not found');

  const timestamp = now();
  db.prepare('UPDATE questions SET text = ?, options = ?, correct_option_index = ?, difficulty = ?, shuffle_options = ?, updated_at = ? WHERE id = ?')
    .run(
      input.text ?? question.text,
      JSON.stringify(input.options ?? question.options),
      input.correctOptionIndex ?? question.correctOptionIndex,
      input.difficulty ?? question.difficulty,
      (input.shuffleOptions ?? question.shuffleOptions) ? 1 : 0,
      timestamp,
      questionId
    );

  return getQuestionById(db, questionId);
}

export function publishCourse(db: Database, courseId: number) {
  const course = getCourseById(db, courseId);
  if (!course) throw new Error('Course not found');
  if (course.status === 'published') return course;

  const timestamp = now();
  db.prepare('UPDATE courses SET status = ?, updated_at = ? WHERE id = ?').run('published', timestamp, courseId);
  return getCourseById(db, courseId);
}

export function createChapter(db: Database, input: { courseId: number; name: string }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO chapters (course_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(input.courseId, input.name, timestamp, timestamp);

  const row = db.prepare('SELECT id, course_id, name, created_at, updated_at FROM chapters WHERE id = ?').get(Number(result.lastInsertRowid));
  return row ? mapChapter(row) : undefined;
}

export function createLesson(db: Database, input: { chapterId: number; name: string }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO lessons (chapter_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(input.chapterId, input.name, timestamp, timestamp);
  const row = db.prepare('SELECT id, chapter_id, name, created_at, updated_at FROM lessons WHERE id = ?').get(Number(result.lastInsertRowid));
  return row ? mapLesson(row) : undefined;
}

export function createQuestion(db: Database, input: { courseId: number; text: string; options: string[]; correctOptionIndex: number; difficulty: QuestionDifficulty; shuffleOptions?: boolean; }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO questions (course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(input.courseId, input.text, JSON.stringify(input.options), input.correctOptionIndex, input.difficulty, input.shuffleOptions ? 1 : 0, timestamp, timestamp);

  const row = db.prepare('SELECT id, course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at FROM questions WHERE id = ?').get(Number(result.lastInsertRowid));

  return row ? mapQuestion(row) : undefined;
}

export function createBlock(db: Database, input: { lessonId: number; content: string; questionId: number }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO blocks (lesson_id, content, question_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(input.lessonId, input.content, input.questionId, timestamp, timestamp);

  const row = db.prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE id = ?').get(Number(result.lastInsertRowid));
  return row ? mapBlock(row) : undefined;
}

export function enrollInCourse(db: Database, courseId: number, userId: number) {
  const course = getCourseById(db, courseId);
  if (!course) throw new Error('Course not found');
  if (course.status !== 'published') throw new Error('Draft courses cannot be enrolled in');

  const timestamp = now();
  db.prepare('INSERT OR IGNORE INTO course_enrollments (course_id, user_id, enrolled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(courseId, userId, timestamp, timestamp, timestamp);
  ensureOrganizationMember(db, course.organizationId, userId, 'student');

  const row = db.prepare('SELECT id, course_id, user_id, enrolled_at, created_at, updated_at FROM course_enrollments WHERE course_id = ? AND user_id = ?').get(courseId, userId);
  return row ? mapCourseEnrollment(row) : undefined;
}

export function getCourseEnrollment(db: Database, courseId: number, userId: number) {
  const row = db.prepare('SELECT id, course_id, user_id, enrolled_at, created_at, updated_at FROM course_enrollments WHERE course_id = ? AND user_id = ?').get(courseId, userId);
  return row ? mapCourseEnrollment(row) : undefined;
}

export function listChaptersByCourseId(db: Database, courseId: number) {
  return db.prepare('SELECT id, course_id, name, created_at, updated_at FROM chapters WHERE course_id = ? ORDER BY created_at, id').all(courseId).map(mapChapter);
}

export function listLessonsByChapterId(db: Database, chapterId: number) {
  return db.prepare('SELECT id, chapter_id, name, created_at, updated_at FROM lessons WHERE chapter_id = ? ORDER BY created_at, id').all(chapterId).map(mapLesson);
}

export function listBlocksByLessonId(db: Database, lessonId: number) {
  return db.prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE lesson_id = ? ORDER BY created_at, id').all(lessonId).map(mapBlock);
}

export function listBlocksByCourseId(db: Database, courseId: number) {
  return db.prepare(`SELECT blocks.id, blocks.lesson_id, blocks.content, blocks.question_id, blocks.created_at, blocks.updated_at
        FROM blocks
        JOIN lessons ON lessons.id = blocks.lesson_id
        JOIN chapters ON chapters.id = lessons.chapter_id
       WHERE chapters.course_id = ?
       ORDER BY blocks.created_at, blocks.id`).all(courseId).map(mapBlock);
}

export function getQuestionById(db: Database, id: number) {
  const row = db.prepare('SELECT id, course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at FROM questions WHERE id = ?').get(id);
  return row ? mapQuestion(row) : undefined;
}

export function getBlockById(db: Database, id: number) {
  const row = db.prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE id = ?').get(id);
  return row ? mapBlock(row) : undefined;
}

export function getNextIncompleteBlockForUser(db: Database, courseId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);
  for (const block of blocks) {
    const progress = getProgress(db, userId, block.id);
    if (!progress?.completed) return block;
  }

  return null;
}

export function isBlockUnlockedForUser(db: Database, courseId: number, blockId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);
  const targetIndex = blocks.findIndex((block) => block.id === blockId);
  if (targetIndex === -1) return false;

  for (let index = 0; index < targetIndex; index += 1) {
    const progress = getProgress(db, userId, blocks[index].id);
    if (!progress?.completed) return false;
  }

  return true;
}

export function createProgressAttempt(db: Database, input: { userId: number; blockId: number; correct: boolean }) {
  const existing = db.prepare('SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE user_id = ? AND block_id = ?').get(input.userId, input.blockId) as any | undefined;

  const timestamp = now();
  const blockCourse = db.prepare(`SELECT chapters.course_id AS course_id
       FROM blocks
       JOIN lessons ON lessons.id = blocks.lesson_id
       JOIN chapters ON chapters.id = lessons.chapter_id
       WHERE blocks.id = ?`).get(input.blockId) as { course_id: number } | undefined;

  if (!blockCourse) throw new Error('Block not found');

  if (!existing) {
    const result = db.prepare('INSERT INTO progress (user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(input.userId, input.blockId, input.correct ? 1 : 0, input.correct ? 1 : 0, 1, input.correct ? timestamp : null, timestamp, timestamp);

    const row = db.prepare('SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE id = ?').get(Number(result.lastInsertRowid));
    const progress = row ? mapProgress(row) : undefined;

    if (progress?.completed) recordProgressXpEvents(db, input.userId, input.blockId, blockCourse.course_id, timestamp);
    return progress;
  }

  const nextAttempts = input.correct || existing.completed ? existing.attempts : existing.attempts + 1;
  const completed = existing.completed || input.correct;
  const correct = existing.correct || input.correct;
  const completedAt = completed ? existing.completedAt ?? timestamp : existing.completedAt;

  db.prepare('UPDATE progress SET completed = ?, correct = ?, attempts = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(completed ? 1 : 0, correct ? 1 : 0, nextAttempts, completedAt, timestamp, existing.id);

  const row = db.prepare('SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE id = ?').get(existing.id);
  const progress = row ? mapProgress(row) : undefined;

  if (progress?.completed && !existing.completed) recordProgressXpEvents(db, input.userId, input.blockId, blockCourse.course_id, timestamp);

  return progress;
}

export function getProgress(db: Database, userId: number, blockId: number) {
  const row = db.prepare('SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE user_id = ? AND block_id = ?').get(userId, blockId);
  return row ? mapProgress(row) : undefined;
}

export function listProgressByCourseAndUserId(db: Database, courseId: number, userId: number) {
  return db.prepare(
    `SELECT progress.id, progress.user_id, progress.block_id, progress.completed, progress.correct, progress.attempts, progress.completed_at, progress.created_at, progress.updated_at
     FROM progress
     JOIN blocks ON blocks.id = progress.block_id
     JOIN lessons ON lessons.id = blocks.lesson_id
     JOIN chapters ON chapters.id = lessons.chapter_id
     WHERE chapters.course_id = ? AND progress.user_id = ?
     ORDER BY progress.updated_at DESC, progress.id DESC`
  ).all(courseId, userId).map(mapProgress);
}

export function createXpEvent(db: Database, input: { type: XpEventType; referenceId: number; amount: number }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)').run(input.type, input.referenceId, input.amount, timestamp);
  const row = db.prepare('SELECT id, type, reference_id, amount, created_at FROM xp_events WHERE id = ?').get(Number(result.lastInsertRowid));
  return row ? mapXpEvent(row) : undefined;
}

function recordProgressXpEvents(db: Database, userId: number, blockId: number, courseId: number, timestamp: number) {
  db.prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)').run('block_solved', blockId, 1, timestamp);

  if (isCourseFullyCompleted(db, courseId, userId)) {
    db.prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)').run('course_completed', courseId, 10, timestamp);
  }
}

function isCourseFullyCompleted(db: Database, courseId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);
  return blocks.length > 0 && blocks.every((block) => getProgress(db, userId, block.id)?.completed);
}

export function isCourseSlugAvailableForOrganizationSlug(db: Database, organizationSlug: string, courseSlug: string) {
  const organization = getOrganizationBySlug(db, organizationSlug);
  if (!organization) return false;
  return isCourseSlugAvailable(db, organization.id, courseSlug);
}

export function getOrganizationSlugAvailability(db: Database, slug: string) {
  return isOrganizationSlugAvailable(db, slug);
}

export function getCourseSlugAvailability(db: Database, organizationSlug: string, courseSlug: string) {
  return isCourseSlugAvailableForOrganizationSlug(db, organizationSlug, courseSlug);
}

// ── Media Files ────────────────────────────────────────────────────────────────

export function createFile(db: Database, input: { fileType: MediaFileType }) {
  const timestamp = now();
  const result = db.prepare('INSERT INTO media_files (file_type, created_at, updated_at) VALUES (?, ?, ?)')
    .run(input.fileType, timestamp, timestamp);

  const row = db.prepare('SELECT id, file_type, created_at, updated_at FROM media_files WHERE id = ?').get(Number(result.lastInsertRowid));
  return row ? mapFile(row) : undefined;
}

export function createMediaFile(db: Database, input: { courseId: number; fileType: MediaFileType; caption?: string }) {
  if (!Number.isInteger(input.courseId)) {
    throw new Error('Course id is required for course media files');
  }

  const file = createFile(db, { fileType: input.fileType });
  if (!file) return undefined;

  const timestamp = now();
  db.prepare('INSERT INTO course_media_files (id, course_id, caption, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(file.id, input.courseId, input.caption ?? '', timestamp, timestamp);

  return getCourseMediaFileById(db, file.id);
}

export function updateMediaFile(db: Database, mediaId: number, input: { caption?: string; fileType?: MediaFileType }) {
  const existing = getCourseMediaFileById(db, mediaId);
  if (!existing) throw new Error('Media file not found');

  const timestamp = now();
  db.prepare('UPDATE media_files SET file_type = ?, updated_at = ? WHERE id = ?')
    .run(input.fileType ?? existing.fileType, timestamp, mediaId);
  db.prepare('UPDATE course_media_files SET caption = ?, updated_at = ? WHERE id = ?')
    .run(input.caption ?? existing.caption, timestamp, mediaId);

  return getCourseMediaFileById(db, mediaId);
}

export function getMediaFileById(db: Database, id: number) {
  const row = db.prepare('SELECT id, file_type, created_at, updated_at FROM media_files WHERE id = ?').get(id);
  return row ? mapFile(row) : undefined;
}

export function getCourseMediaFileById(db: Database, id: number) {
  const row = db.prepare(
    `SELECT course_media_files.id, course_media_files.course_id, media_files.file_type, course_media_files.caption, course_media_files.created_at, course_media_files.updated_at
     FROM course_media_files
     JOIN media_files ON media_files.id = course_media_files.id
     WHERE course_media_files.id = ?`
  ).get(id);
  return row ? mapMediaFile(row) : undefined;
}

export function listMediaFilesByCourseId(db: Database, courseId: number) {
  return db.prepare(
    `SELECT course_media_files.id, course_media_files.course_id, media_files.file_type, course_media_files.caption, course_media_files.created_at, course_media_files.updated_at
     FROM course_media_files
     JOIN media_files ON media_files.id = course_media_files.id
     WHERE course_media_files.course_id = ?
     ORDER BY course_media_files.created_at, course_media_files.id`
  ).all(courseId).map(mapMediaFile);
}

export function deleteMediaFile(db: Database, mediaId: number) {
  const existing = getCourseMediaFileById(db, mediaId);
  if (!existing) throw new Error('Media file not found');

  db.prepare('DELETE FROM course_media_files WHERE id = ?').run(mediaId);

  const stillReferenced = db.prepare('SELECT 1 FROM organizations WHERE image = ? LIMIT 1').get(mediaId);
  if (!stillReferenced) {
    db.prepare('DELETE FROM media_files WHERE id = ?').run(mediaId);
    try {
      unlinkSync(join('data', 'uploads', String(mediaId)));
    } catch {
      // no-op
    }
  }

  return existing;
}

export { mapOrganization, mapCourse, mapQuestion, mapBlock, mapProgress, mapXpEvent, mapMediaFile };
