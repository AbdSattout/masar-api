import { afterEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createApp } from '../src/app';
import {
  clearDatabase,
  createBlock,
  createChapter,
  createCourse,
  createOrganization,
  createProgressAttempt,
  createQuestion,
  createLesson,
  createUser,
  enrollInCourse,
  initializeSchema,
  publishCourse,
} from '../src/db';

const db = new Database(':memory:');
initializeSchema(db);

const verifyTelegramToken = async (idToken: string) => {
  if (idToken === 'owner-token') {
    return {
      id: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    };
  }

  if (idToken === 'student-token') {
    return {
      id: 'telegram-student',
      name: 'Student User',
      picture: 'https://example.com/student.png',
    };
  }

  return null;
};

const app = createApp({
  db,
  jwtSecret: 'test-secret',
  telegramClientId: 'telegram-client-id',
  verifyTelegramToken,
});

afterEach(() => {
  clearDatabase(db);
});

async function login(idToken: string) {
  const response = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    })
  );

  const data = (await response.json()) as { token: string };
  return data.token;
}

describe('lms routes', () => {
  it('checks dashboard and mobile organization/courses availability', async () => {
    const owner = createUser(db, {
      telegramId: 'owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const organization = createOrganization(db, {
      ownerId: owner!.id,
      slug: 'masar-org',
      name: 'Masar Org',
      image: 'https://example.com/org.png',
      description: 'Org',
    });

    createCourse(db, {
      organizationId: organization.id,
      slug: 'intro',
      name: 'Intro',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const orgResponse = await app.handle(new Request('http://localhost/dashboard/organizations/slug-availability/masar-org'));
    expect(orgResponse.status).toBe(200);
    expect(await orgResponse.json()).toEqual({ available: false });

    const courseResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/masar-org/courses/slug-availability/intro')
    );

    expect(courseResponse.status).toBe(200);
    expect(await courseResponse.json()).toEqual({ available: false });

    const mobileOrgResponse = await app.handle(
      new Request('http://localhost/mobile/organizations', {
        headers: { Authorization: `Bearer ${await login('owner-token')}` },
      })
    );

    expect(mobileOrgResponse.status).toBe(200);
  });

  it('hides private org courses from non members', async () => {
    const owner = createUser(db, {
      telegramId: 'owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: owner!.id,
      slug: 'private-org',
      name: 'Private Org',
      image: 'https://example.com/org.png',
      description: 'Private',
      visibility: 'private',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'private-course',
      name: 'Private Course',
      cover: 'https://example.com/course.png',
      description: 'Hidden',
    });

    publishCourse(db, course.id);

    const response = await app.handle(
      new Request('http://localhost/mobile/organizations/private-org/courses/private-course', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(response.status).toBe(403);
  });

  it('lets admins edit drafts but blocks published edits', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'edit-org',
      name: 'Edit Org',
      image: 'https://example.com/org.png',
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'draft-course',
      name: 'Draft Course',
      cover: 'https://example.com/course.png',
      description: 'Draft',
    });

    const token = await login('owner-token');

    const patchResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/edit-org/courses/draft-course', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Draft Course Updated' }),
      })
    );

    expect(patchResponse.status).toBe(200);

    publishCourse(db, course.id);

    const blockedResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/edit-org/courses/draft-course', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Should Fail' }),
      })
    );

    expect(blockedResponse.status).toBe(403);
  });

  it('locks blocks until previous progress is completed', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });
    createUser(db, {
      telegramId: 'telegram-student',
      name: 'Student User',
      picture: 'https://example.com/student.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'study-org',
      name: 'Study Org',
      image: 'https://example.com/org.png',
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'study-course',
      name: 'Study Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const q1 = createQuestion(db, {
      courseId: course.id,
      text: 'Q1?',
      options: ['A', 'B'],
      correctOptionIndex: 0,
      difficulty: 'easy',
    })!;
    const q2 = createQuestion(db, {
      courseId: course.id,
      text: 'Q2?',
      options: ['A', 'B'],
      correctOptionIndex: 0,
      difficulty: 'easy',
    })!;
    const block1 = createBlock(db, { lessonId: lesson.id, content: 'Block 1', questionId: q1.id })!;
    const block2 = createBlock(db, { lessonId: lesson.id, content: 'Block 2', questionId: q2.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);

    const token = await login('student-token');

    const lockedResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/study-org/courses/study-course/blocks/${block2.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    expect(lockedResponse.status).toBe(403);

    createProgressAttempt(db, { userId: 2, blockId: block1.id, correct: true });

    const unlockedResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/study-org/courses/study-course/blocks/${block2.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    expect(unlockedResponse.status).toBe(200);
  });

  it('increments attempts only on wrong answers', () => {
    const owner = createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    createUser(db, {
      telegramId: 'telegram-student',
      name: 'Student X',
      picture: 'https://example.com/student.png',
    });

    const org = createOrganization(db, {
      ownerId: owner!.id,
      slug: 'attempt-org',
      name: 'Attempt Org',
      image: 'https://example.com/org.png',
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'attempt-course',
      name: 'Attempt Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const question = createQuestion(db, {
      courseId: course.id,
      text: 'Q?',
      options: ['A', 'B'],
      correctOptionIndex: 0,
      difficulty: 'easy',
    })!;
    const block = createBlock(db, { lessonId: lesson.id, content: 'Block', questionId: question.id })!;

    const first = createProgressAttempt(db, { userId: 2, blockId: block.id, correct: false });
    const second = createProgressAttempt(db, { userId: 2, blockId: block.id, correct: true });

    expect(first?.attempts).toBe(1);
    expect(second?.attempts).toBe(1);
    expect(second?.completed).toBe(true);
  });

  it('creates xp events when progression completes blocks and courses', () => {
    const owner = createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    createUser(db, {
      telegramId: 'telegram-student',
      name: 'Student X',
      picture: 'https://example.com/student.png',
    });

    const org = createOrganization(db, {
      ownerId: owner!.id,
      slug: 'xp-org',
      name: 'XP Org',
      image: 'https://example.com/org.png',
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'xp-course',
      name: 'XP Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const q1 = createQuestion(db, {
      courseId: course.id,
      text: 'Q1?',
      options: ['A', 'B'],
      correctOptionIndex: 0,
      difficulty: 'easy',
    })!;
    const q2 = createQuestion(db, {
      courseId: course.id,
      text: 'Q2?',
      options: ['A', 'B'],
      correctOptionIndex: 0,
      difficulty: 'easy',
    })!;
    const block1 = createBlock(db, { lessonId: lesson.id, content: 'Block 1', questionId: q1.id })!;
    const block2 = createBlock(db, { lessonId: lesson.id, content: 'Block 2', questionId: q2.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);

    createProgressAttempt(db, { userId: 2, blockId: block1.id, correct: true });

    expect(
      db.prepare('SELECT type, reference_id, amount FROM xp_events ORDER BY id').all()
    ).toEqual([
      { type: 'block_solved', reference_id: block1.id, amount: 1 },
    ]);

    createProgressAttempt(db, { userId: 2, blockId: block2.id, correct: true });

    expect(
      db.prepare('SELECT type, reference_id, amount FROM xp_events ORDER BY id').all()
    ).toEqual([
      { type: 'block_solved', reference_id: block1.id, amount: 1 },
      { type: 'block_solved', reference_id: block2.id, amount: 1 },
      { type: 'course_completed', reference_id: course.id, amount: 10 },
    ]);
  });
});
