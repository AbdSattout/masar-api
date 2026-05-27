import { Database } from 'bun:sqlite';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

export type User = {
  id: number;
  telegramId: string;
  name: string;
  picture: string;
};

export type OrganizationVisibility = 'public' | 'private';
export type OrganizationRole = 'owner' | 'admin' | 'student';
export type CourseStatus = 'draft' | 'published';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type XpEventType = 'block_solved' | 'course_completed';

export type Organization = {
  id: number;
  slug: string;
  name: string;
  image: string;
  description: string;
  visibility: OrganizationVisibility;
  createdAt: number;
  updatedAt: number;
};

export type Course = {
  id: number;
  organizationId: number;
  slug: string;
  name: string;
  cover: string;
  description: string;
  status: CourseStatus;
  createdAt: number;
  updatedAt: number;
};

export type OrganizationMember = {
  id: number;
  organizationId: number;
  userId: number;
  role: OrganizationRole;
  createdAt: number;
  updatedAt: number;
};

export type CourseEnrollment = {
  id: number;
  courseId: number;
  userId: number;
  enrolledAt: number;
  createdAt: number;
  updatedAt: number;
};

export type Chapter = {
  id: number;
  courseId: number;
  name: string;
  createdAt: number;
  updatedAt: number;
};

export type Lesson = {
  id: number;
  chapterId: number;
  name: string;
  createdAt: number;
  updatedAt: number;
};

export type Question = {
  id: number;
  courseId: number;
  text: string;
  options: string[];
  correctOptionIndex: number;
  difficulty: QuestionDifficulty;
  shuffleOptions: boolean;
  createdAt: number;
  updatedAt: number;
};

export type Block = {
  id: number;
  lessonId: number;
  content: string;
  questionId: number;
  createdAt: number;
  updatedAt: number;
};

export type Progress = {
  id: number;
  userId: number;
  blockId: number;
  completed: boolean;
  correct: boolean;
  attempts: number;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type XpEvent = {
  id: number;
  type: XpEventType;
  referenceId: number;
  amount: number;
  createdAt: number;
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

CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  image TEXT NOT NULL,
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
`;

function now() {
  return Date.now();
}

function normalizeSlug(value: string) {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

  return slug || 'item';
}

function parseBoolean(value: number) {
  return value === 1;
}

function parseOptions(value: string) {
  return JSON.parse(value) as string[];
}

function mapOrganization(row: any): Organization {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    image: row.image,
    description: row.description,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCourse(row: any): Course {
  return {
    id: row.id,
    organizationId: row.organization_id,
    slug: row.slug,
    name: row.name,
    cover: row.cover,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrganizationMember(row: any): OrganizationMember {
  return {
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChapter(row: any): Chapter {
  return {
    id: row.id,
    courseId: row.course_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLesson(row: any): Lesson {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCourseEnrollment(row: any): CourseEnrollment {
  return {
    id: row.id,
    courseId: row.course_id,
    userId: row.user_id,
    enrolledAt: row.enrolled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapQuestion(row: any): Question {
  return {
    id: row.id,
    courseId: row.course_id,
    text: row.text,
    options: parseOptions(row.options),
    correctOptionIndex: row.correct_option_index,
    difficulty: row.difficulty,
    shuffleOptions: parseBoolean(row.shuffle_options),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBlock(row: any): Block {
  return {
    id: row.id,
    lessonId: row.lesson_id,
    content: row.content,
    questionId: row.question_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProgress(row: any): Progress {
  return {
    id: row.id,
    userId: row.user_id,
    blockId: row.block_id,
    completed: parseBoolean(row.completed),
    correct: parseBoolean(row.correct),
    attempts: row.attempts,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapXpEvent(row: any): XpEvent {
  return {
    id: row.id,
    type: row.type,
    referenceId: row.reference_id,
    amount: row.amount,
    createdAt: row.created_at,
  };
}

export function initializeSchema(db: Database) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schema);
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
  db.prepare('DELETE FROM users').run();

  try {
    db.prepare('DELETE FROM sqlite_sequence').run();
  } catch {
    // sqlite_sequence only exists after AUTOINCREMENT tables are used.
  }
}

export function getOrganizationById(db: Database, id: number) {
  const row = db
    .prepare(
      'SELECT id, slug, name, image, description, visibility, created_at, updated_at FROM organizations WHERE id = ?'
    )
    .get(id);

  return row ? mapOrganization(row) : undefined;
}

export function getOrganizationBySlug(db: Database, slug: string) {
  const row = db
    .prepare(
      'SELECT id, slug, name, image, description, visibility, created_at, updated_at FROM organizations WHERE slug = ?'
    )
    .get(normalizeSlug(slug));

  return row ? mapOrganization(row) : undefined;
}

export function isOrganizationSlugAvailable(db: Database, slug: string) {
  return !getOrganizationBySlug(db, slug);
}

export function createOrganization(
  db: Database,
  input: {
    ownerId: number;
    slug?: string;
    name: string;
    image: string;
    description: string;
    visibility?: OrganizationVisibility;
  }
) {
  const slug = normalizeSlug(input.slug ?? input.name);

  if (!isOrganizationSlugAvailable(db, slug)) {
    throw new Error('Organization slug is taken');
  }

  const timestamp = now();
  const result = db
    .prepare(
      'INSERT INTO organizations (slug, name, image, description, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(slug, input.name, input.image, input.description, input.visibility ?? 'public', timestamp, timestamp);

  const organization = getOrganizationById(db, Number(result.lastInsertRowid));

  if (!organization) {
    throw new Error('Failed to create organization');
  }

  db.prepare(
    'INSERT INTO organization_members (organization_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(organization.id, input.ownerId, 'owner', timestamp, timestamp);

  return organization;
}

export function getOrganizationMemberRole(db: Database, organizationId: number, userId: number) {
  const row = db
    .prepare('SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ?')
    .get(organizationId, userId) as { role: OrganizationRole } | undefined;

  return row?.role;
}

export function isOrganizationMember(db: Database, organizationId: number, userId: number) {
  return Boolean(getOrganizationMemberRole(db, organizationId, userId));
}

export function isOrganizationAdminOrOwner(
  db: Database,
  organizationId: number,
  userId: number
) {
  const role = getOrganizationMemberRole(db, organizationId, userId);

  return role === 'owner' || role === 'admin';
}

export function ensureOrganizationMember(
  db: Database,
  organizationId: number,
  userId: number,
  role: OrganizationRole = 'student'
) {
  const timestamp = now();

  db.prepare(
    'INSERT OR IGNORE INTO organization_members (organization_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(organizationId, userId, role, timestamp, timestamp);

  const row = db
    .prepare(
      'SELECT id, organization_id, user_id, role, created_at, updated_at FROM organization_members WHERE organization_id = ? AND user_id = ?'
    )
    .get(organizationId, userId);

  return row ? mapOrganizationMember(row) : undefined;
}

export function getCourseById(db: Database, id: number) {
  const row = db
    .prepare(
      'SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE id = ?'
    )
    .get(id);

  return row ? mapCourse(row) : undefined;
}

export function getCourseByOrganizationAndSlug(
  db: Database,
  organizationId: number,
  slug: string
) {
  const row = db
    .prepare(
      'SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE organization_id = ? AND slug = ?'
    )
    .get(organizationId, normalizeSlug(slug));

  return row ? mapCourse(row) : undefined;
}

export function getCourseByOrganizationSlugAndSlug(
  db: Database,
  organizationSlug: string,
  slug: string
) {
  const organization = getOrganizationBySlug(db, organizationSlug);

  if (!organization) {
    return undefined;
  }

  return getCourseByOrganizationAndSlug(db, organization.id, slug);
}

export function isCourseSlugAvailable(db: Database, organizationId: number, slug: string) {
  return !getCourseByOrganizationAndSlug(db, organizationId, slug);
}

export function createCourse(
  db: Database,
  input: {
    organizationId: number;
    slug?: string;
    name: string;
    cover: string;
    description: string;
    status?: CourseStatus;
  }
) {
  const slug = normalizeSlug(input.slug ?? input.name);

  if (!isCourseSlugAvailable(db, input.organizationId, slug)) {
    throw new Error('Course slug is taken');
  }

  const timestamp = now();
  const result = db
    .prepare(
      'INSERT INTO courses (organization_id, slug, name, cover, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.organizationId,
      slug,
      input.name,
      input.cover,
      input.description,
      input.status ?? 'draft',
      timestamp,
      timestamp
    );

  const course = getCourseById(db, Number(result.lastInsertRowid));

  if (!course) {
    throw new Error('Failed to create course');
  }

  return course;
}

export function canUserViewOrganizationCourses(
  db: Database,
  organizationId: number,
  userId?: number | null
) {
  const organization = getOrganizationById(db, organizationId);

  if (!organization) {
    return false;
  }

  if (organization.visibility === 'public') {
    return true;
  }

  if (!userId) {
    return false;
  }

  return isOrganizationMember(db, organizationId, userId);
}

export function canUserViewCourse(db: Database, courseId: number, userId?: number | null) {
  const course = getCourseById(db, courseId);

  if (!course) {
    return false;
  }

  const organization = getOrganizationById(db, course.organizationId);

  if (!organization) {
    return false;
  }

  if (course.status === 'draft') {
    return Boolean(userId && isOrganizationAdminOrOwner(db, course.organizationId, userId));
  }

  if (organization.visibility === 'private') {
    return Boolean(userId && isOrganizationMember(db, course.organizationId, userId));
  }

  return true;
}

export function canUserEditCourse(db: Database, courseId: number, userId: number) {
  const course = getCourseById(db, courseId);

  if (!course || course.status !== 'draft') {
    return false;
  }

  return isOrganizationAdminOrOwner(db, course.organizationId, userId);
}

export function updateCourse(
  db: Database,
  courseId: number,
  input: Partial<Pick<Course, 'name' | 'cover' | 'description' | 'slug'>>
) {
  const course = getCourseById(db, courseId);

  if (!course) {
    throw new Error('Course not found');
  }

  if (course.status !== 'draft') {
    throw new Error('Published courses cannot be edited');
  }

  const nextSlug = input.slug ? normalizeSlug(input.slug) : course.slug;

  if (nextSlug !== course.slug && !isCourseSlugAvailable(db, course.organizationId, nextSlug)) {
    throw new Error('Course slug is taken');
  }

  const timestamp = now();
  db.prepare(
    'UPDATE courses SET slug = ?, name = ?, cover = ?, description = ?, updated_at = ? WHERE id = ?'
  ).run(
    nextSlug,
    input.name ?? course.name,
    input.cover ?? course.cover,
    input.description ?? course.description,
    timestamp,
    courseId
  );

  return getCourseById(db, courseId);
}

export function publishCourse(db: Database, courseId: number) {
  const course = getCourseById(db, courseId);

  if (!course) {
    throw new Error('Course not found');
  }

  if (course.status === 'published') {
    return course;
  }

  const timestamp = now();
  db.prepare('UPDATE courses SET status = ?, updated_at = ? WHERE id = ?').run(
    'published',
    timestamp,
    courseId
  );

  return getCourseById(db, courseId);
}

export function createChapter(
  db: Database,
  input: {
    courseId: number;
    name: string;
  }
) {
  const timestamp = now();
  const result = db
    .prepare('INSERT INTO chapters (course_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(input.courseId, input.name, timestamp, timestamp);

  return db
    .prepare('SELECT id, course_id, name, created_at, updated_at FROM chapters WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as Chapter | undefined;
}

export function createLesson(
  db: Database,
  input: {
    chapterId: number;
    name: string;
  }
) {
  const timestamp = now();
  const result = db
    .prepare('INSERT INTO lessons (chapter_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(input.chapterId, input.name, timestamp, timestamp);

  return db
    .prepare('SELECT id, chapter_id, name, created_at, updated_at FROM lessons WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as Lesson | undefined;
}

export function createQuestion(
  db: Database,
  input: {
    courseId: number;
    text: string;
    options: string[];
    correctOptionIndex: number;
    difficulty: QuestionDifficulty;
    shuffleOptions?: boolean;
  }
) {
  const timestamp = now();
  const result = db
    .prepare(
      'INSERT INTO questions (course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.courseId,
      input.text,
      JSON.stringify(input.options),
      input.correctOptionIndex,
      input.difficulty,
      input.shuffleOptions ? 1 : 0,
      timestamp,
      timestamp
    );

  const row = db
    .prepare(
      'SELECT id, course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at FROM questions WHERE id = ?'
    )
    .get(Number(result.lastInsertRowid));

  return row ? mapQuestion(row) : undefined;
}

export function createBlock(
  db: Database,
  input: {
    lessonId: number;
    content: string;
    questionId: number;
  }
) {
  const timestamp = now();
  const result = db
    .prepare(
      'INSERT INTO blocks (lesson_id, content, question_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(input.lessonId, input.content, input.questionId, timestamp, timestamp);

  const row = db
    .prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE id = ?')
    .get(Number(result.lastInsertRowid));

  return row ? mapBlock(row) : undefined;
}

export function enrollInCourse(db: Database, courseId: number, userId: number) {
  const course = getCourseById(db, courseId);

  if (!course) {
    throw new Error('Course not found');
  }

  if (course.status !== 'published') {
    throw new Error('Draft courses cannot be enrolled in');
  }

  const timestamp = now();
  db.prepare(
    'INSERT OR IGNORE INTO course_enrollments (course_id, user_id, enrolled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(courseId, userId, timestamp, timestamp, timestamp);
  ensureOrganizationMember(db, course.organizationId, userId, 'student');

  const row = db
    .prepare(
      'SELECT id, course_id, user_id, enrolled_at, created_at, updated_at FROM course_enrollments WHERE course_id = ? AND user_id = ?'
    )
    .get(courseId, userId);

  return row ? mapCourseEnrollment(row) : undefined;
}

export function getCourseEnrollment(db: Database, courseId: number, userId: number) {
  const row = db
    .prepare(
      'SELECT id, course_id, user_id, enrolled_at, created_at, updated_at FROM course_enrollments WHERE course_id = ? AND user_id = ?'
    )
    .get(courseId, userId);

  return row ? mapCourseEnrollment(row) : undefined;
}

export function listChaptersByCourseId(db: Database, courseId: number) {
  return db
    .prepare('SELECT id, course_id, name, created_at, updated_at FROM chapters WHERE course_id = ? ORDER BY created_at, id')
    .all(courseId)
    .map(mapChapter);
}

export function listLessonsByChapterId(db: Database, chapterId: number) {
  return db
    .prepare('SELECT id, chapter_id, name, created_at, updated_at FROM lessons WHERE chapter_id = ? ORDER BY created_at, id')
    .all(chapterId)
    .map(mapLesson);
}

export function listBlocksByLessonId(db: Database, lessonId: number) {
  return db
    .prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE lesson_id = ? ORDER BY created_at, id')
    .all(lessonId)
    .map(mapBlock);
}

export function listBlocksByCourseId(db: Database, courseId: number) {
  return db
    .prepare(
      `SELECT blocks.id, blocks.lesson_id, blocks.content, blocks.question_id, blocks.created_at, blocks.updated_at
       FROM blocks
       JOIN lessons ON lessons.id = blocks.lesson_id
       JOIN chapters ON chapters.id = lessons.chapter_id
       WHERE chapters.course_id = ?
       ORDER BY blocks.created_at, blocks.id`
    )
    .all(courseId)
    .map(mapBlock);
}

export function getQuestionById(db: Database, id: number) {
  const row = db
    .prepare(
      'SELECT id, course_id, text, options, correct_option_index, difficulty, shuffle_options, created_at, updated_at FROM questions WHERE id = ?'
    )
    .get(id);

  return row ? mapQuestion(row) : undefined;
}

export function getBlockById(db: Database, id: number) {
  const row = db
    .prepare('SELECT id, lesson_id, content, question_id, created_at, updated_at FROM blocks WHERE id = ?')
    .get(id);

  return row ? mapBlock(row) : undefined;
}

export function getNextIncompleteBlockForUser(db: Database, courseId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);

  for (const block of blocks) {
    const progress = getProgress(db, userId, block.id);
    if (!progress?.completed) {
      return block;
    }
  }

  return null;
}

export function isBlockUnlockedForUser(db: Database, courseId: number, blockId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);
  const targetIndex = blocks.findIndex((block) => block.id === blockId);

  if (targetIndex === -1) {
    return false;
  }

  for (let index = 0; index < targetIndex; index += 1) {
    const progress = getProgress(db, userId, blocks[index].id);
    if (!progress?.completed) {
      return false;
    }
  }

  return true;
}

export function createProgressAttempt(
  db: Database,
  input: {
    userId: number;
    blockId: number;
    correct: boolean;
  }
) {
  const existing = db
    .prepare(
      'SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE user_id = ? AND block_id = ?'
    )
    .get(input.userId, input.blockId) as Progress | undefined;

  const timestamp = now();
  const blockCourse = db
    .prepare(
      `SELECT chapters.course_id AS course_id
       FROM blocks
       JOIN lessons ON lessons.id = blocks.lesson_id
       JOIN chapters ON chapters.id = lessons.chapter_id
       WHERE blocks.id = ?`
    )
    .get(input.blockId) as { course_id: number } | undefined;

  if (!blockCourse) {
    throw new Error('Block not found');
  }

  if (!existing) {
    const result = db
      .prepare(
        'INSERT INTO progress (user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        input.userId,
        input.blockId,
        input.correct ? 1 : 0,
        input.correct ? 1 : 0,
        1,
        input.correct ? timestamp : null,
        timestamp,
        timestamp
      );

    const row = db
      .prepare(
        'SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE id = ?'
      )
      .get(Number(result.lastInsertRowid));

    const progress = row ? mapProgress(row) : undefined;

    if (progress?.completed) {
      recordProgressXpEvents(db, input.userId, input.blockId, blockCourse.course_id, timestamp);
    }

    return progress;
  }

  const nextAttempts = input.correct || existing.completed ? existing.attempts : existing.attempts + 1;
  const completed = existing.completed || input.correct;
  const correct = existing.correct || input.correct;
  const completedAt = completed ? existing.completedAt ?? timestamp : existing.completedAt;

  db.prepare(
    'UPDATE progress SET completed = ?, correct = ?, attempts = ?, completed_at = ?, updated_at = ? WHERE id = ?'
  ).run(completed ? 1 : 0, correct ? 1 : 0, nextAttempts, completedAt, timestamp, existing.id);

  const row = db
    .prepare(
      'SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE id = ?'
    )
    .get(existing.id);

  const progress = row ? mapProgress(row) : undefined;

  if (progress?.completed && !existing.completed) {
    recordProgressXpEvents(db, input.userId, input.blockId, blockCourse.course_id, timestamp);
  }

  return progress;
}

export function getProgress(db: Database, userId: number, blockId: number) {
  const row = db
    .prepare(
      'SELECT id, user_id, block_id, completed, correct, attempts, completed_at, created_at, updated_at FROM progress WHERE user_id = ? AND block_id = ?'
    )
    .get(userId, blockId);

  return row ? mapProgress(row) : undefined;
}

export function createXpEvent(
  db: Database,
  input: {
    type: XpEventType;
    referenceId: number;
    amount: number;
  }
) {
  const timestamp = now();
  const result = db
    .prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)')
    .run(input.type, input.referenceId, input.amount, timestamp);

  const row = db
    .prepare('SELECT id, type, reference_id, amount, created_at FROM xp_events WHERE id = ?')
    .get(Number(result.lastInsertRowid));

  return row ? mapXpEvent(row) : undefined;
}

function recordProgressXpEvents(
  db: Database,
  userId: number,
  blockId: number,
  courseId: number,
  timestamp: number
) {
  db.prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)').run(
    'block_solved',
    blockId,
    1,
    timestamp
  );

  if (isCourseFullyCompleted(db, courseId, userId)) {
    db.prepare('INSERT INTO xp_events (type, reference_id, amount, created_at) VALUES (?, ?, ?, ?)').run(
      'course_completed',
      courseId,
      10,
      timestamp
    );
  }
}

function isCourseFullyCompleted(db: Database, courseId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);

  return blocks.length > 0 && blocks.every((block) => getProgress(db, userId, block.id)?.completed);
}

export function isCourseSlugAvailableForOrganizationSlug(
  db: Database,
  organizationSlug: string,
  courseSlug: string
) {
  const organization = getOrganizationBySlug(db, organizationSlug);

  if (!organization) {
    return false;
  }

  return isCourseSlugAvailable(db, organization.id, courseSlug);
}

export function getOrganizationSlugAvailability(db: Database, slug: string) {
  return isOrganizationSlugAvailable(db, slug);
}

export function getCourseSlugAvailability(
  db: Database,
  organizationSlug: string,
  courseSlug: string
) {
  return isCourseSlugAvailableForOrganizationSlug(db, organizationSlug, courseSlug);
}

export { mapOrganization, mapCourse, mapQuestion, mapBlock, mapProgress, mapXpEvent };
