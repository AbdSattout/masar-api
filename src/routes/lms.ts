import { t } from 'elysia';
import {
  canUserEditCourse,
  canUserViewCourse,
  createCourse,
  createOrganization,
  createProgressAttempt,
  enrollInCourse,
  getCourseByOrganizationSlugAndSlug,
  getCourseEnrollment,
  getCourseSlugAvailability,
  getNextIncompleteBlockForUser,
  getOrganizationBySlug,
  getOrganizationSlugAvailability,
  getProgress,
  getQuestionById,
  getBlockById,
  initializeSchema,
  isBlockUnlockedForUser,
  isOrganizationAdminOrOwner,
  listBlocksByCourseId,
  listChaptersByCourseId,
  listLessonsByChapterId,
  publishCourse,
  updateCourse,
} from '../db';
import { invalidJwt, forbidden, notFound, badRequest, getCurrentUserId } from './common';
import {
  errorSchema,
  availabilitySchema,
  organizationSchema,
  courseSchema,
  chapterSchema,
  questionSchema,
  blockSchema,
  progressSchema,
  enrollmentSchema,
  courseDetailResponseSchema,
  blockDetailResponseSchema,
} from './schemas';

export function lmsRoutes(app: any, options: { db: any; jwtSecret: string }) {
  const { db, jwtSecret } = options;

  // Reuse shared schemas from ./schemas to avoid duplication

  // routes
  app.get('/organizations/slug-availability/:slug', ({ params }: any) => ({ available: getOrganizationSlugAvailability(db, params.slug) }), {
    detail: { summary: 'Check organization slug availability', description: 'Returns whether an organization slug can be used for a new organization.' },
    response: { 200: availabilitySchema },
  });

  app.get('/organizations/:organizationSlug/courses/slug-availability/:slug', ({ params, status }: any) => {
    const organization = getOrganizationBySlug(db, params.organizationSlug);

    if (!organization) {
      return status(404, notFound('Organization not found'));
    }

    return { available: getCourseSlugAvailability(db, organization.slug, params.slug) };
  }, {
    detail: { summary: 'Check course slug availability', description: 'Returns whether a course slug can be used inside the selected organization. Returns 404 when the organization does not exist.' },
    response: { 200: availabilitySchema, 404: errorSchema },
  });

  app.get('/organizations/:organizationSlug/courses/:courseSlug', async ({ params, headers, status }: any) => {
    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(userId ? 403 : 401, userId ? forbidden('Course access denied') : invalidJwt());
    }

    const nextBlock = userId ? getNextIncompleteBlockForUser(db, course.id, userId) : null;

    const chapters = listChaptersByCourseId(db, course.id).map((chapter: any) => ({
      id: chapter.id,
      name: chapter.name,
      lessons: listLessonsByChapterId(db, chapter.id).map((lesson: any) => ({ id: lesson.id, name: lesson.name })),
    }));

    const totalBlocks = chapters.reduce((count: number, chapter: any) => count + chapter.lessons.length, 0);

    return { course, chapters, nextBlockId: nextBlock?.id ?? null, totalBlocks };
  }, {
    detail: { summary: 'Get course details', description: 'Returns the course, chapter outline, total block count, and the next unlocked block for the caller when access is allowed. Returns 401, 403, or 404 when access fails.' },
    response: { 200: courseDetailResponseSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema },
  });

  app.get('/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId', async ({ params, headers, status }: any) => {
    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(403, forbidden('Course access denied'));
    }

    const enrollment = getCourseEnrollment(db, course.id, userId);

    if (!enrollment && !isOrganizationAdminOrOwner(db, course.organizationId, userId)) {
      return status(403, forbidden('Enroll in the course first'));
    }

    const blockId = Number(params.blockId);

    if (!Number.isInteger(blockId)) {
      return status(400, badRequest('Invalid block id'));
    }

    const block = getBlockById(db, blockId);

    if (!block) {
      return status(404, notFound('Block not found'));
    }

    if (!listBlocksByCourseId(db, course.id).some((entry: any) => entry.id === block.id)) {
      return status(404, notFound('Block not found'));
    }

    if (!isBlockUnlockedForUser(db, course.id, block.id, userId)) {
      return status(403, forbidden('Block is locked'));
    }

    const progress = getProgress(db, userId, block.id);
    const question = getQuestionById(db, block.questionId);

    if (!question) {
      return status(500, { status: 500, error: 'Question not found' });
    }

    return { block, question, progress: progress ?? null };
  }, {
    detail: { summary: 'Get block details', description: 'Returns the block content, its question, and the caller\'s progress for an unlocked block. Requires enrollment or admin access and returns 400, 401, 403, or 404 for invalid or forbidden access.' },
    response: { 200: blockDetailResponseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 500: errorSchema },
  });

  app.post('/organizations', async ({ body, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    try {
      const organization = createOrganization(db, { ownerId: userId, slug: body.slug, name: body.name, image: body.image, description: body.description, visibility: body.visibility });
      return organization;
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { summary: 'Create organization', description: 'Creates a new organization owned by the authenticated user. Returns 401 when the user is not signed in and 409 when the slug already exists.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.String(), image: t.String(), description: t.String(), visibility: t.Optional(t.Union([t.Literal('public'), t.Literal('private')])) }, { description: 'Organization data for the new organization.' }),
    response: { 200: organizationSchema, 401: errorSchema, 409: errorSchema },
  });

  app.post('/organizations/:organizationSlug/courses', async ({ params, body, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) {
      return status(404, notFound('Organization not found'));
    }

    if (!isOrganizationAdminOrOwner(db, organization.id, userId)) {
      return status(403, forbidden('Only admins can create courses'));
    }

    if (body.status && body.status !== 'draft') {
      return status(400, badRequest('New courses must start as draft'));
    }

    try {
      const course = createCourse(db, { organizationId: organization.id, slug: body.slug, name: body.name, cover: body.cover, description: body.description });
      return course;
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { summary: 'Create course', description: 'Creates a draft course inside an organization for admins and owners. Returns 401, 403, 404, or 409 when the request cannot be completed.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.String(), cover: t.String(), description: t.String(), status: t.Optional(t.Literal('draft')) }, { description: 'Draft course data for the new course.' }),
    response: { 200: courseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema },
  });

  app.patch('/organizations/:organizationSlug/courses/:courseSlug', async ({ params, body, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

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
    detail: { summary: 'Update course', description: 'Updates a draft course for admins and owners. Returns 401, 403, 404, or 409 when the update is not allowed.' },
    body: t.Object({ slug: t.Optional(t.String()), name: t.Optional(t.String()), cover: t.Optional(t.String()), description: t.Optional(t.String()) }, { description: 'Partial course fields to update.' }),
    response: { 200: courseSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 500: errorSchema },
  });

  app.post('/organizations/:organizationSlug/courses/:courseSlug/publish', async ({ params, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be published by admins'));
    }

    const publishedCourse = publishCourse(db, course.id);

    if (!publishedCourse) {
      return status(500, { status: 500, error: 'Failed to publish course' });
    }

    return publishedCourse;
  }, {
    detail: { summary: 'Publish course', description: 'Marks a draft course as published. Returns 401, 403, or 404 when the caller cannot publish it.' },
    response: { 200: courseSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 500: errorSchema },
  });

  app.post('/organizations/:organizationSlug/courses/:courseSlug/enroll', async ({ params, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(403, forbidden('Course access denied'));
    }

    try {
      const enrollment = enrollInCourse(db, course.id, userId);

      if (!enrollment) {
        return status(500, { status: 500, error: 'Failed to enroll in course' });
      }

      return enrollment;
    } catch (error) {
      return status(409, { status: 409, error: (error as Error).message });
    }
  }, {
    detail: { summary: 'Enroll in course', description: 'Creates an enrollment for the authenticated user when the course is visible to them. Returns 401, 403, 404, or 409 when enrollment is not possible.' },
    response: { 200: enrollmentSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 500: errorSchema },
  });

  app.post('/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId/attempts', async ({ params, body, headers, status }: any) => {
    const userId = await getCurrentUserId(jwtSecret, headers.authorization);

    if (!userId) {
      return status(401, invalidJwt());
    }

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

    if (!course) {
      return status(404, notFound('Course not found'));
    }

    const blockId = Number(params.blockId);

    if (!Number.isInteger(blockId)) {
      return status(400, badRequest('Invalid block id'));
    }

    if (!isBlockUnlockedForUser(db, course.id, blockId, userId)) {
      return status(403, forbidden('Block is locked'));
    }

    const progress = createProgressAttempt(db, { userId, blockId, correct: body.correct });

    if (!progress) {
      return status(500, { status: 500, error: 'Failed to record progress' });
    }

    return progress;
  }, {
    detail: { summary: 'Submit block attempt', description: 'Records a learning attempt for a block and updates progress. Returns 400, 401, 403, or 404 for invalid or forbidden attempts.' },
    body: t.Object({ correct: t.Boolean() }, { description: 'Whether the submitted answer was correct.' }),
    response: { 200: progressSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 500: errorSchema },
  });
}
