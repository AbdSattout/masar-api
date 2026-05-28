import { afterEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../src/app';
import {
  clearDatabase,
  createBlock,
  createChapter,
  createCourse,
  createFile,
  createMediaFile,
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

function createOrgImage() {
  const mf = createFile(db, { fileType: 'image' });
  if (!mf) throw new Error('Failed to create org image');
  return mf;
}

afterEach(() => {
  clearDatabase(db);
  rmSync(join('data', 'uploads'), { recursive: true, force: true });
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
      image: createOrgImage().id,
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

  it('creates organizations from uploaded images', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const token = await login('owner-token');
    const form = new FormData();
    form.set('name', 'Upload Org');
    form.set('description', 'Org');
    form.set('image', new File(['image-bytes'], 'org.png', { type: 'image/png' }));

    const response = await app.handle(
      new Request('http://localhost/dashboard/organizations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json() as any;
    expect(data.image).toBeGreaterThan(0);
    expect(db.prepare('SELECT id FROM media_files WHERE id = ?').get(data.image)).not.toBeNull();
    expect(db.prepare('SELECT id FROM organizations WHERE slug = ?').get(data.slug)).not.toBeNull();
  });

  it('shows enrolled and available courses in the mobile home feed', async () => {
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
      slug: 'home-org',
      name: 'Home Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const enrolledCourse = createCourse(db, {
      organizationId: org.id,
      slug: 'enrolled-course',
      name: 'Enrolled Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });
    const availableCourse = createCourse(db, {
      organizationId: org.id,
      slug: 'available-course',
      name: 'Available Course',
      cover: 'https://example.com/course2.png',
      description: 'Course',
    });

    publishCourse(db, enrolledCourse.id);
    publishCourse(db, availableCourse.id);
    enrollInCourse(db, enrolledCourse.id, 2);

    const response = await app.handle(
      new Request('http://localhost/mobile/home', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json() as any;
    expect(data.organizations).toHaveLength(1);
    expect(data.enrolledCourses).toHaveLength(1);
    expect(data.availableCourses).toHaveLength(1);
    expect(data.enrolledCourses[0].progress.progressPercent).toBe(0);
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
      image: createOrgImage().id,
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
      image: createOrgImage().id,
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
      image: createOrgImage().id,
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

  it('returns mobile course progress and completion states', async () => {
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
      slug: 'progress-org',
      name: 'Progress Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'progress-course',
      name: 'Progress Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson1 = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const lesson2 = createLesson(db, { chapterId: chapter.id, name: 'Lesson 2' })!;

    const q1 = createQuestion(db, { courseId: course.id, text: 'Q1?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const q2 = createQuestion(db, { courseId: course.id, text: 'Q2?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const q3 = createQuestion(db, { courseId: course.id, text: 'Q3?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;

    const block1 = createBlock(db, { lessonId: lesson1.id, content: 'Block 1', questionId: q1.id })!;
    const block2 = createBlock(db, { lessonId: lesson1.id, content: 'Block 2', questionId: q2.id })!;
    const block3 = createBlock(db, { lessonId: lesson2.id, content: 'Block 3', questionId: q3.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);

    createProgressAttempt(db, { userId: 2, blockId: block1.id, correct: true });

    const response = await app.handle(
      new Request('http://localhost/mobile/organizations/progress-org/courses/progress-course', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json() as any;
    expect(data.progress.progressPercent).toBe(33);
    expect(data.chapters[0].completed).toBe(false);
    expect(data.chapters[0].lessons[0].completed).toBe(false);
    expect(data.chapters[0].lessons[1].completed).toBe(false);

    const courseListResponse = await app.handle(
      new Request('http://localhost/mobile/organizations/progress-org/courses', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(courseListResponse.status).toBe(200);
    const courseListData = await courseListResponse.json() as any;
    expect(courseListData[0].progress.progressPercent).toBe(33);

    createProgressAttempt(db, { userId: 2, blockId: block2.id, correct: true });
    createProgressAttempt(db, { userId: 2, blockId: block3.id, correct: true });

    const completedResponse = await app.handle(
      new Request('http://localhost/mobile/organizations/progress-org/courses/progress-course', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    const completedData = await completedResponse.json() as any;
    expect(completedData.progress.progressPercent).toBe(100);
    expect(completedData.chapters[0].completed).toBe(true);
    expect(completedData.chapters[0].lessons[0].completed).toBe(true);
    expect(completedData.chapters[0].lessons[1].completed).toBe(true);
  });

  it('submits answers from the mobile app without duplicating xp on restudy', async () => {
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
      slug: 'attempt-org',
      name: 'Attempt Org',
      image: createOrgImage().id,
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
    const question = createQuestion(db, { courseId: course.id, text: 'Q?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const secondQuestion = createQuestion(db, { courseId: course.id, text: 'Q2?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const block = createBlock(db, { lessonId: lesson.id, content: 'Block', questionId: question.id })!;
    const secondBlock = createBlock(db, { lessonId: lesson.id, content: 'Block 2', questionId: secondQuestion.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);

    const token = await login('student-token');

    const correctResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/attempt-org/courses/attempt-course/blocks/${block.id}/attempt`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selectedOptionIndex: 0 }),
      })
    );

    expect(correctResponse.status).toBe(200);
    const correctData = await correctResponse.json() as any;
    expect(correctData.correct).toBe(true);
    expect(correctData.progress.completed).toBe(true);
    expect(correctData.progress.attempts).toBe(1);

    const wrongReplayResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/attempt-org/courses/attempt-course/blocks/${block.id}/attempt`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selectedOptionIndex: 1 }),
      })
    );

    expect(wrongReplayResponse.status).toBe(200);
    const wrongReplayData = await wrongReplayResponse.json() as any;
    expect(wrongReplayData.correct).toBe(false);
    expect(wrongReplayData.progress.attempts).toBe(1);
    expect(db.prepare('SELECT type, reference_id, amount FROM xp_events ORDER BY id').all()).toEqual([
      { type: 'block_solved', reference_id: block.id, amount: 1 },
    ]);
    expect(secondBlock.id).toBeGreaterThan(block.id);
  });

  it('returns a resume block for the current course', async () => {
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
      slug: 'resume-org',
      name: 'Resume Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'resume-course',
      name: 'Resume Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const q1 = createQuestion(db, { courseId: course.id, text: 'Q1?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const q2 = createQuestion(db, { courseId: course.id, text: 'Q2?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const block1 = createBlock(db, { lessonId: lesson.id, content: 'Block 1', questionId: q1.id })!;
    const block2 = createBlock(db, { lessonId: lesson.id, content: 'Block 2', questionId: q2.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);
    createProgressAttempt(db, { userId: 2, blockId: block1.id, correct: true });

    const response = await app.handle(
      new Request('http://localhost/mobile/organizations/resume-org/courses/resume-course/resume', {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blockId: block2.id });
  });

  it('returns the lesson context and ordered block ids in mobile block detail', async () => {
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
      slug: 'detail-org',
      name: 'Detail Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'detail-course',
      name: 'Detail Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const q1 = createQuestion(db, { courseId: course.id, text: 'Q1?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const q2 = createQuestion(db, { courseId: course.id, text: 'Q2?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const q3 = createQuestion(db, { courseId: course.id, text: 'Q3?', options: ['A', 'B'], correctOptionIndex: 0, difficulty: 'easy' })!;
    const block1 = createBlock(db, { lessonId: lesson.id, content: 'Block 1', questionId: q1.id })!;
    const block2 = createBlock(db, { lessonId: lesson.id, content: 'Block 2', questionId: q2.id })!;
    createBlock(db, { lessonId: lesson.id, content: 'Block 3', questionId: q3.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);
    createProgressAttempt(db, { userId: 2, blockId: block1.id, correct: true });

    const response = await app.handle(
      new Request(`http://localhost/mobile/organizations/detail-org/courses/detail-course/blocks/${block2.id}`, {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json() as any;
    expect(data.block).not.toHaveProperty('lessonId');
    expect(data.lesson.blocks).toEqual([block1.id, block2.id, data.lesson.blocks[2]]);
    expect(data.lesson.blocks[0]).toBe(block1.id);
    expect(data.lesson.blocks[1]).toBe(block2.id);
    expect(data.lesson.id).toBe(lesson.id);
    expect(data.lesson.blocks.length).toBe(3);
  });

  it('hides the correct answer until the learner solves the block', async () => {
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
      slug: 'answer-org',
      name: 'Answer Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'answer-course',
      name: 'Answer Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const chapter = createChapter(db, { courseId: course.id, name: 'Chapter 1' })!;
    const lesson = createLesson(db, { chapterId: chapter.id, name: 'Lesson 1' })!;
    const question = createQuestion(db, { courseId: course.id, text: 'Q?', options: ['A', 'B'], correctOptionIndex: 1, difficulty: 'easy' })!;
    const block = createBlock(db, { lessonId: lesson.id, content: 'Block', questionId: question.id })!;

    publishCourse(db, course.id);
    enrollInCourse(db, course.id, 2);

    const beforeResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/answer-org/courses/answer-course/blocks/${block.id}`, {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    expect(beforeResponse.status).toBe(200);
    const beforeData = await beforeResponse.json() as any;
    expect(beforeData.question.correctOptionIndex).toBeNull();

    await app.handle(
      new Request(`http://localhost/mobile/organizations/answer-org/courses/answer-course/blocks/${block.id}/attempt`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await login('student-token')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selectedOptionIndex: 1 }),
      })
    );

    const afterResponse = await app.handle(
      new Request(`http://localhost/mobile/organizations/answer-org/courses/answer-course/blocks/${block.id}`, {
        headers: { Authorization: `Bearer ${await login('student-token')}` },
      })
    );

    const afterData = await afterResponse.json() as any;
    expect(afterData.question.correctOptionIndex).toBe(1);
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
      image: createOrgImage().id,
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
      image: createOrgImage().id,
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

  // ── Media Library ──────────────────────────────────────────────────────────────

  it('lets admins create and list media files for draft courses', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'media-org',
      name: 'Media Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'media-course',
      name: 'Media Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const mediaFile = createMediaFile(db, {
      courseId: course.id,
      fileType: 'image',
      caption: 'Test image',
    });

    expect(mediaFile).toBeDefined();
    expect(mediaFile!.caption).toBe('Test image');
    expect(mediaFile!.fileType).toBe('image');
    expect(mediaFile!.id).toBeGreaterThan(0);

    const files = db.prepare('SELECT id, course_id, caption, created_at, updated_at FROM course_media_files WHERE course_id = ?').all(course.id);
    expect(files).toHaveLength(1);

    const token = await login('owner-token');

    const listResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/media-org/courses/media-course/media', {
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    expect(listResponse.status).toBe(200);
    const data = await listResponse.json() as any;
    expect(data).toHaveLength(1);
    expect(data[0].id).toBe(mediaFile!.id);
    expect(data[0].caption).toBe('Test image');
  });

  it('serves media file via GET /media/:id', async () => {
    mkdirSync(join('data', 'uploads'), { recursive: true });

    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'serve-org',
      name: 'Serve Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'serve-course',
      name: 'Serve Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const mediaFile = createMediaFile(db, {
      courseId: course.id,
      fileType: 'image',
      caption: 'Serve test',
    });

    writeFileSync(join('data', 'uploads', String(mediaFile!.id)), 'fake-image-content');

    const response = await app.handle(
      new Request(`http://localhost/media/${mediaFile!.id}`)
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('fake-image-content');
    expect(response.headers.get('Content-Type')).toBe('image/webp');
  });

  it('redirects to org image via GET /media/organizations/:slug/image', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const orgImage = createOrgImage();

    createOrganization(db, {
      ownerId: 1,
      slug: 'org-img',
      name: 'Org Image Test',
      image: orgImage.id,
      description: 'Org',
    });

    const response = await app.handle(
      new Request('http://localhost/media/organizations/org-img/image')
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`/media/${orgImage.id}`);
  });

  it('updates media file caption and file type', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'update-media-org',
      name: 'Update Media Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'update-media-course',
      name: 'Update Media Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const mediaFile = createMediaFile(db, {
      courseId: course.id,
      fileType: 'image',
      caption: 'Original caption',
    });

    const token = await login('owner-token');

    const patchResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/update-media-org/courses/update-media-course/media/' + mediaFile!.id, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ caption: 'Updated caption', fileType: 'document' }),
      })
    );

    expect(patchResponse.status).toBe(200);
    const data = await patchResponse.json() as any;
    expect(data.caption).toBe('Updated caption');
    expect(data.fileType).toBe('document');
  });

  it('deletes course media files without changing their ids', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'delete-media-org',
      name: 'Delete Media Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'delete-media-course',
      name: 'Delete Media Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    const mediaFile = createMediaFile(db, {
      courseId: course.id,
      fileType: 'image',
      caption: 'Delete me',
    });

    const token = await login('owner-token');

    const deleteResponse = await app.handle(
      new Request(`http://localhost/dashboard/organizations/delete-media-org/courses/delete-media-course/media/${mediaFile!.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toEqual({ deleted: true });
    expect(db.prepare('SELECT id FROM course_media_files WHERE id = ?').get(mediaFile!.id)).toBeNull();
    expect(db.prepare('SELECT id FROM media_files WHERE id = ?').get(mediaFile!.id)).toBeNull();
  });

  it('returns 404 for non-existent media file', async () => {
    const response = await app.handle(
      new Request('http://localhost/media/999999')
    );

    expect(response.status).toBe(404);
  });

  it('returns 404 for non-existent org image redirect', async () => {
    const response = await app.handle(
      new Request('http://localhost/media/organizations/non-existent-org/image')
    );

    expect(response.status).toBe(404);
  });

  it('blocks non-admins from listing course media', async () => {
    createUser(db, {
      telegramId: 'telegram-owner',
      name: 'Owner User',
      picture: 'https://example.com/owner.png',
    });

    const org = createOrganization(db, {
      ownerId: 1,
      slug: 'block-media-org',
      name: 'Block Media Org',
      image: createOrgImage().id,
      description: 'Org',
    });

    const course = createCourse(db, {
      organizationId: org.id,
      slug: 'block-media-course',
      name: 'Block Media Course',
      cover: 'https://example.com/course.png',
      description: 'Course',
    });

    createMediaFile(db, {
      courseId: course.id,
      fileType: 'image',
      caption: 'Hidden',
    });

    const token = await login('student-token');

    const listResponse = await app.handle(
      new Request('http://localhost/dashboard/organizations/block-media-org/courses/block-media-course/media', {
        headers: { Authorization: `Bearer ${token}` },
      })
    );

    expect(listResponse.status).toBe(403);
  });
});
