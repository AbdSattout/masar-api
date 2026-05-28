import { t } from 'elysia';
import {
  canUserEditCourse,
  createBlock,
  createChapter,
  createCourse,
  createOrganization,
  createQuestion,
  createLesson,
  getBlockById,
  getChapterById,
  getCourseByOrganizationSlugAndSlug,
  getCourseById,
  getCourseSlugAvailability,
  getOrganizationBySlug,
  getOrganizationSlugAvailability,
  getLessonById,
  isOrganizationAdminOrOwner,
  listBlocksByLessonId,
  listCoursesByOrganizationId,
  listChaptersByCourseId,
  listLessonsByChapterId,
  listOrganizationsByMemberRoles,
  listQuestionsByCourseId,
  publishCourse,
  updateBlock,
  updateChapter,
  updateCourse,
  updateLesson,
  updateQuestion,
} from '../db';
import { badRequest, forbidden, getCurrentUserId, invalidJwt, notFound } from './common';
import {
  availabilitySchema,
  badRequestSchema,
  blockSchema,
  chapterRecordSchema,
  conflictSchema,
  courseSchema,
  courseQuestionSchema,
  dashboardOrganizationSchema,
  dashboardCourseSummarySchema,
  forbiddenSchema,
  lessonRecordSchema,
  notFoundSchema,
  organizationSchema,
  serverErrorSchema,
  unauthorizedSchema,
} from './schemas';

function buildDashboardCourseTree(db: any, courseId: number) {
  const chapters = listChaptersByCourseId(db, courseId).map((chapter) => ({
    ...chapter,
    lessons: listLessonsByChapterId(db, chapter.id).map((lesson) => ({
      ...lesson,
      blocks: listBlocksByLessonId(db, lesson.id),
    })),
  }));

  return {
    chapters,
    questions: listQuestionsByCourseId(db, courseId),
  };
}

function chapterResponse(chapter: any) {
  return { ...chapter, lessons: [] };
}

function requireDashboardUser(jwtSecret: string, headers: any, status: any) {
  return getCurrentUserId(jwtSecret, headers.authorization).then((userId) => {
    if (!userId) {
      return status(401, invalidJwt());
    }

    return userId;
  });
}

export function dashboardRoutes(app: any, options: { db: any; jwtSecret: string }) {
  const { db, jwtSecret } = options;

  app.get('/dashboard/organizations/slug-availability/:slug', ({ params }: any) => ({ available: getOrganizationSlugAvailability(db, params.slug) }), {
    detail: { tags: ['dashboard'], summary: 'Check dashboard organization slug availability', description: 'Returns whether an organization slug can be used for a new organization in the dashboard.' },
    response: { 200: availabilitySchema },
  });

  app.get('/dashboard/organizations', async ({ headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    return listOrganizationsByMemberRoles(db, userId);
  }, {
    detail: { tags: ['dashboard'], summary: 'List my organizations', description: 'Returns organizations owned or managed by the authenticated dashboard user.' },
    response: { 200: t.Array(dashboardOrganizationSchema), 401: unauthorizedSchema },
  });

  app.post('/dashboard/organizations', async ({ body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    try {
      return createOrganization(db, {
        ownerId: userId,
        slug: body.slug,
        name: body.name,
        image: body.image,
        description: body.description,
        visibility: body.visibility,
      });
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Create organization', description: 'Creates a new organization owned by the authenticated dashboard user.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.String(), image: t.String(), description: t.String(), visibility: t.Optional(t.Union([t.Literal('public'), t.Literal('private')])) }),
    response: { 200: organizationSchema, 401: unauthorizedSchema, 409: conflictSchema },
  });

  app.get('/dashboard/organizations/:organizationSlug/courses/slug-availability/:slug', ({ params, status }: any) => {
    const organization = getOrganizationBySlug(db, params.organizationSlug);

    if (!organization) {
      return status(404, notFound('Organization not found'));
    }

    return { available: getCourseSlugAvailability(db, organization.slug, params.slug) };
  }, {
    detail: { tags: ['dashboard'], summary: 'Check course slug availability', description: 'Returns whether a course slug can be used inside the selected dashboard organization.' },
    response: { 200: availabilitySchema, 404: notFoundSchema },
  });

  app.get('/dashboard/organizations/:organizationSlug/courses', async ({ params, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) return status(404, notFound('Organization not found'));

    if (!isOrganizationAdminOrOwner(db, organization.id, userId)) {
      return status(403, forbidden('Only admins can view dashboard courses'));
    }

    return listCoursesByOrganizationId(db, organization.id);
  }, {
    detail: { tags: ['dashboard'], summary: 'List dashboard courses', description: 'Returns all courses inside an organization for admins and owners.' },
    response: { 200: t.Array(courseSchema), 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) return status(404, notFound('Organization not found'));

    if (!isOrganizationAdminOrOwner(db, organization.id, userId)) {
      return status(403, forbidden('Only admins can create courses'));
    }

    if (body.status && body.status !== 'draft') {
      return status(400, badRequest('New courses must start as draft'));
    }

    try {
      return createCourse(db, {
        organizationId: organization.id,
        slug: body.slug,
        name: body.name,
        cover: body.cover,
        description: body.description,
      });
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Create course', description: 'Creates a draft course inside an organization for dashboard admins and owners.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.String(), cover: t.String(), description: t.String(), status: t.Optional(t.Literal('draft')) }),
    response: { 200: courseSchema, 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 409: conflictSchema },
  });

  app.get('/dashboard/organizations/:organizationSlug/courses/:courseSlug', async ({ params, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!isOrganizationAdminOrOwner(db, course.organizationId, userId)) {
      return status(403, forbidden('Only admins can view the dashboard course tree'));
    }

    return {
      course,
      ...buildDashboardCourseTree(db, course.id),
    };
  }, {
    detail: { tags: ['dashboard'], summary: 'Get dashboard course tree', description: 'Returns the editable course tree for admins and owners.' },
    response: { 200: dashboardCourseSummarySchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    try {
      const updatedCourse = updateCourse(db, course.id, body);
      if (!updatedCourse) {
        return status(500, { status: 500, error: 'Failed to update course' });
      }

      return updatedCourse;
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Update course', description: 'Updates draft course metadata for dashboard admins and owners.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.Optional(t.String()), cover: t.Optional(t.String()), description: t.Optional(t.String()) }),
    response: { 200: courseSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 409: conflictSchema, 500: serverErrorSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/publish', async ({ params, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be published by admins'));
    }

    const publishedCourse = publishCourse(db, course.id);
    if (!publishedCourse) {
      return status(500, { status: 500, error: 'Failed to publish course' });
    }

    return publishedCourse;
  }, {
    detail: { tags: ['dashboard'], summary: 'Publish course', description: 'Marks a draft course as published for dashboard admins and owners.' },
    response: { 200: courseSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/chapters', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const chapter = createChapter(db, { courseId: course.id, name: body.name });
    return chapter ? chapter : status(500, { status: 500, error: 'Failed to create chapter' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Create chapter', description: 'Adds a chapter to a draft course.' },
    body: t.Object({ name: t.String() }),
    response: { 200: chapterRecordSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug/chapters/:chapterId', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const chapterId = Number(params.chapterId);
    const chapter = getChapterById(db, chapterId);
    if (!Number.isInteger(chapterId) || !chapter || chapter.courseId !== course.id) {
      return status(404, notFound('Chapter not found'));
    }

    const updatedChapter = updateChapter(db, chapterId, body);
    return updatedChapter ? updatedChapter : status(500, { status: 500, error: 'Failed to update chapter' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Update chapter', description: 'Renames a chapter in a draft course.' },
    body: t.Object({ name: t.Optional(t.String()) }),
    response: { 200: chapterRecordSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/chapters/:chapterId/lessons', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const chapterId = Number(params.chapterId);
    const chapter = getChapterById(db, chapterId);
    if (!Number.isInteger(chapterId) || !chapter || chapter.courseId !== course.id) {
      return status(404, notFound('Chapter not found'));
    }

    const lesson = createLesson(db, { chapterId, name: body.name });
    return lesson ? lesson : status(500, { status: 500, error: 'Failed to create lesson' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Create lesson', description: 'Adds a lesson to a chapter in a draft course.' },
    body: t.Object({ name: t.String() }),
    response: { 200: lessonRecordSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug/lessons/:lessonId', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const lessonId = Number(params.lessonId);
    const lesson = getLessonById(db, lessonId);
    if (!Number.isInteger(lessonId) || !lesson) {
      return status(404, notFound('Lesson not found'));
    }

    const chapter = getChapterById(db, lesson.chapterId);
    if (!chapter || chapter.courseId !== course.id) {
      return status(404, notFound('Lesson not found'));
    }

    const updatedLesson = updateLesson(db, lessonId, body);
    return updatedLesson ? updatedLesson : status(500, { status: 500, error: 'Failed to update lesson' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Update lesson', description: 'Renames a lesson in a draft course.' },
    body: t.Object({ name: t.Optional(t.String()) }),
    response: { 200: lessonRecordSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/lessons/:lessonId/blocks', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const lessonId = Number(params.lessonId);
    const lesson = getLessonById(db, lessonId);
    if (!Number.isInteger(lessonId) || !lesson) {
      return status(404, notFound('Lesson not found'));
    }

    const chapter = getChapterById(db, lesson.chapterId);
    if (!chapter || chapter.courseId !== course.id) {
      return status(404, notFound('Lesson not found'));
    }

    const block = createBlock(db, { lessonId, content: body.content, questionId: body.questionId });
    return block ?? status(500, { status: 500, error: 'Failed to create block' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Create block', description: 'Adds a learning block to a lesson in a draft course.' },
    body: t.Object({ content: t.String(), questionId: t.Number() }),
    response: { 200: blockSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const blockId = Number(params.blockId);
    const block = getBlockById(db, blockId);
    if (!Number.isInteger(blockId) || !block) {
      return status(404, notFound('Block not found'));
    }

    const updatedBlock = updateBlock(db, blockId, body);
    return updatedBlock ?? status(500, { status: 500, error: 'Failed to update block' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Update block', description: 'Updates block content or question binding in a draft course.' },
    body: t.Object({ content: t.Optional(t.String()), questionId: t.Optional(t.Number()) }),
    response: { 200: blockSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/questions', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const question = createQuestion(db, {
      courseId: course.id,
      text: body.text,
      options: body.options,
      correctOptionIndex: body.correctOptionIndex,
      difficulty: body.difficulty,
      shuffleOptions: body.shuffleOptions,
    });

    return question ?? status(500, { status: 500, error: 'Failed to create question' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Create question', description: 'Adds a question to the course question bank.' },
    body: t.Object({
      text: t.String(),
      options: t.Array(t.String()),
      correctOptionIndex: t.Number(),
      difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
      shuffleOptions: t.Optional(t.Boolean()),
    }),
    response: { 200: courseQuestionSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug/questions/:questionId', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const questionId = Number(params.questionId);
    const question = listQuestionsByCourseId(db, course.id).find((entry) => entry.id === questionId);
    if (!Number.isInteger(questionId) || !question) {
      return status(404, notFound('Question not found'));
    }

    const updatedQuestion = updateQuestion(db, questionId, body);
    return updatedQuestion ?? status(500, { status: 500, error: 'Failed to update question' });
  }, {
    detail: { tags: ['dashboard'], summary: 'Update question', description: 'Updates a question in the course question bank.' },
    body: t.Object({
      text: t.Optional(t.String()),
      options: t.Optional(t.Array(t.String())),
      correctOptionIndex: t.Optional(t.Number()),
      difficulty: t.Optional(t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')])),
      shuffleOptions: t.Optional(t.Boolean()),
    }),
    response: { 200: courseQuestionSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });
}
