import { t } from 'elysia';
import {
  canUserViewCourse,
  canUserViewOrganizationCourses,
  enrollInCourse,
  getBlockById,
  getCourseByOrganizationSlugAndSlug,
  getCourseEnrollment,
  getOrganizationBySlug,
  getProgress,
  getQuestionById,
  getNextIncompleteBlockForUser,
  isBlockUnlockedForUser,
  listBlocksByCourseId,
  listChaptersByCourseId,
  listLessonsByChapterId,
  listAccessibleOrganizations,
  listProgressByCourseAndUserId,
} from '../db';
import { getCurrentUserId, invalidJwt, badRequest, forbidden, notFound } from './common';
import {
  blockDetailResponseSchema,
  courseProgressSummarySchema,
  errorSchema,
  enrollmentSchema,
  mobileCourseTreeSchema,
  mobileOrganizationSchema,
  courseLinkSchema,
} from './schemas';

function requireMobileUser(jwtSecret: string, headers: any, status: any) {
  return getCurrentUserId(jwtSecret, headers.authorization).then((userId) => {
    if (!userId) {
      return status(401, invalidJwt());
    }

    return userId;
  });
}

function buildProgressSummary(db: any, courseId: number, userId: number) {
  const blocks = listBlocksByCourseId(db, courseId);
  const progress = listProgressByCourseAndUserId(db, courseId, userId);
  const completedBlocks = progress.filter((entry) => entry.completed).length;
  const lastCompletedBlockId = progress.find((entry) => entry.completed)?.blockId ?? null;
  const nextBlock = getNextIncompleteBlockForUser(db, courseId, userId);

  return {
    totalBlocks: blocks.length,
    completedBlocks,
    progressPercent: blocks.length ? Math.round((completedBlocks / blocks.length) * 100) : 0,
    nextBlockId: nextBlock?.id ?? null,
    lastCompletedBlockId,
  };
}

export function mobileRoutes(app: any, options: { db: any; jwtSecret: string }) {
  const { db, jwtSecret } = options;

  app.get('/mobile/organizations', async ({ headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    return listAccessibleOrganizations(db, userId);
  }, {
    detail: { tags: ['mobile'], summary: 'List my organizations', description: 'Returns the organizations the current student can access in the mobile app.' },
    response: { 200: t.Array(mobileOrganizationSchema), 401: errorSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) return status(404, notFound('Organization not found'));

    if (!canUserViewOrganizationCourses(db, organization.id, userId)) {
      return status(403, forbidden('Organization courses are not visible to this user'));
    }

    return db.prepare('SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE organization_id = ? AND status = ? ORDER BY created_at, id').all(organization.id, 'published').map((row: any) => ({
      id: row.id,
      organizationId: row.organization_id,
      slug: row.slug,
      name: row.name,
      cover: row.cover,
      description: row.description,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }, {
    detail: { tags: ['mobile'], summary: 'List published courses', description: 'Returns published courses visible to the mobile user.' },
    response: { 200: t.Array(courseLinkSchema), 401: errorSchema, 403: errorSchema, 404: errorSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses/:courseSlug', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(userId ? 403 : 401, userId ? forbidden('Course access denied') : invalidJwt());
    }

    const courseBlocks = listBlocksByCourseId(db, course.id);
    const chapters = listChaptersByCourseId(db, course.id).map((chapter) => ({
      ...chapter,
      lessons: listLessonsByChapterId(db, chapter.id).map((lesson) => ({
        ...lesson,
        blocks: courseBlocks.filter((block) => block.lessonId === lesson.id).map((block) => ({
          ...block,
          completed: Boolean(getProgress(db, userId, block.id)?.completed),
        })),
      })),
    }));

    return {
      course,
      chapters,
      progress: buildProgressSummary(db, course.id, userId),
    };
  }, {
    detail: { tags: ['mobile'], summary: 'Get course progress view', description: 'Returns the course tree with completion markers, progress percentage, and the next blocked item for the mobile student.' },
    response: { 200: mobileCourseTreeSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(403, forbidden('Course access denied'));
    }

    const enrollment = getCourseEnrollment(db, course.id, userId);
    if (!enrollment) {
      return status(403, forbidden('Enroll in the course first'));
    }

    const blockId = Number(params.blockId);
    if (!Number.isInteger(blockId)) {
      return status(400, badRequest('Invalid block id'));
    }

    const block = getBlockById(db, blockId);
    if (!block) return status(404, notFound('Block not found'));
    if (!listBlocksByCourseId(db, course.id).some((entry) => entry.id === block.id)) {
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
    detail: { tags: ['mobile'], summary: 'Get study block', description: 'Returns the block content, its question, and the caller progress for an unlocked block.' },
    response: { 200: blockDetailResponseSchema, 400: errorSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 500: errorSchema },
  });

  app.post('/mobile/organizations/:organizationSlug/courses/:courseSlug/enroll', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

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
    detail: { tags: ['mobile'], summary: 'Enroll in course', description: 'Creates an enrollment for the authenticated student when the course is visible to them.' },
    response: { 200: enrollmentSchema, 401: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 500: errorSchema },
  });
}
