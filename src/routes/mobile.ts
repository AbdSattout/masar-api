import { t } from 'elysia';
import {
  canUserViewCourse,
  canUserViewOrganizationCourses,
  createProgressAttempt,
  enrollInCourse,
  getBlockById,
  getCourseByOrganizationSlugAndSlug,
  getCourseEnrollment,
  getOrganizationBySlug,
  getProgress,
  getQuestionById,
  getLessonById,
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
  answerSubmissionSchema,
  badRequestSchema,
  blockDetailResponseSchema,
  conflictSchema,
  enrollmentSchema,
  forbiddenSchema,
  mobileCourseSummarySchema,
  mobileCourseTreeSchema,
  mobileHomeSchema,
  mobileOrganizationSchema,
  mobileBlockDetailResponseSchema,
  notFoundSchema,
  serverErrorSchema,
  unauthorizedSchema,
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
    resumeBlockId: nextBlock?.id ?? null,
    lastCompletedBlockId,
  };
}

function buildEmptyProgressSummary(db: any, courseId: number) {
  return {
    totalBlocks: listBlocksByCourseId(db, courseId).length,
    completedBlocks: 0,
    progressPercent: 0,
    nextBlockId: null,
    resumeBlockId: null,
    lastCompletedBlockId: null,
  };
}

function buildMobileCourseSummary(db: any, course: any, organization: any, userId: number) {
  const enrolled = Boolean(getCourseEnrollment(db, course.id, userId));
  const progress = enrolled ? buildProgressSummary(db, course.id, userId) : buildEmptyProgressSummary(db, course.id);

  return {
    organization,
    course: {
      id: course.id,
      slug: course.slug,
      name: course.name,
      cover: course.cover,
      description: course.description,
      status: course.status,
      createdAt: course.createdAt,
      updatedAt: course.updatedAt,
    },
    enrolled,
    progress,
  };
}

function buildCourseTreeForMobile(db: any, course: any, userId: number) {
  const courseBlocks = listBlocksByCourseId(db, course.id);
  const progress = listProgressByCourseAndUserId(db, course.id, userId);
  const progressByBlockId = new Map(progress.map((entry) => [entry.blockId, entry]));

  const chapters = listChaptersByCourseId(db, course.id).map((chapter) => {
    const lessons = listLessonsByChapterId(db, chapter.id).map((lesson) => {
      const blocks = courseBlocks
        .filter((block) => block.lessonId === lesson.id)
        .map((block) => ({
          ...block,
          completed: Boolean(progressByBlockId.get(block.id)?.completed),
        }));

      return {
        ...lesson,
        completed: blocks.length > 0 && blocks.every((block) => block.completed),
        blocks,
      };
    });

    return {
      ...chapter,
      completed: lessons.length > 0 && lessons.every((lesson) => lesson.completed),
      lessons,
    };
  });

  return { chapters };
}

function buildHomeCourses(db: any, userId: number) {
  return db.prepare(
    `SELECT
       courses.id AS course_id,
       courses.organization_id AS course_org_id,
       courses.slug AS course_slug,
       courses.name AS course_name,
       courses.cover AS course_cover,
       courses.description AS course_description,
       courses.status AS course_status,
       courses.created_at AS course_created_at,
       courses.updated_at AS course_updated_at,
       organizations.id AS organization_id,
       organizations.slug AS organization_slug,
       organizations.name AS organization_name,
       organizations.image AS organization_image,
       organizations.description AS organization_description,
       organizations.visibility AS organization_visibility,
       organizations.created_at AS organization_created_at,
       organizations.updated_at AS organization_updated_at,
       organization_members.role AS organization_role,
       EXISTS(
         SELECT 1 FROM course_enrollments
         WHERE course_enrollments.course_id = courses.id AND course_enrollments.user_id = ?
       ) AS enrolled
     FROM courses
     JOIN organizations ON organizations.id = courses.organization_id
     LEFT JOIN organization_members
       ON organization_members.organization_id = organizations.id
      AND organization_members.user_id = ?
     WHERE courses.status = 'published'
       AND (organizations.visibility = 'public' OR organization_members.user_id IS NOT NULL)
     ORDER BY courses.created_at, courses.id`
  ).all(userId, userId).map((row: any) => {
    const course = {
      id: row.course_id,
      organizationId: row.course_org_id,
      slug: row.course_slug,
      name: row.course_name,
      cover: row.course_cover,
      description: row.course_description,
      status: row.course_status,
      createdAt: row.course_created_at,
      updatedAt: row.course_updated_at,
    };

    const organization = {
      id: row.organization_id,
      slug: row.organization_slug,
      name: row.organization_name,
      image: row.organization_image,
      description: row.organization_description,
      visibility: row.organization_visibility,
      createdAt: row.organization_created_at,
      updatedAt: row.organization_updated_at,
    };

    return buildMobileCourseSummary(db, course, organization, userId);
  });
}

export function mobileRoutes(app: any, options: { db: any; jwtSecret: string }) {
  const { db, jwtSecret } = options;

  app.get('/mobile/home', async ({ headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const organizations = listAccessibleOrganizations(db, userId).filter((entry) => entry.role !== null);
    const allCourses = buildHomeCourses(db, userId) as Array<any>;

    return {
      organizations,
      enrolledCourses: allCourses.filter((entry) => entry.enrolled),
      availableCourses: allCourses.filter((entry) => !entry.enrolled),
    };
  }, {
    detail: { tags: ['mobile'], summary: 'Get mobile home', description: 'Returns joined organizations plus enrolled and discoverable published courses for the mobile app home screen.' },
    response: { 200: mobileHomeSchema, 401: unauthorizedSchema },
  });

  app.get('/mobile/organizations', async ({ headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    return listAccessibleOrganizations(db, userId);
  }, {
    detail: { tags: ['mobile'], summary: 'List my organizations', description: 'Returns the organizations the current student can access in the mobile app.' },
    response: { 200: t.Array(mobileOrganizationSchema), 401: unauthorizedSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) return status(404, notFound('Organization not found'));

    if (!canUserViewOrganizationCourses(db, organization.id, userId)) {
      return status(403, forbidden('Organization courses are not visible to this user'));
    }

    return db.prepare('SELECT id, organization_id, slug, name, cover, description, status, created_at, updated_at FROM courses WHERE organization_id = ? AND status = ? ORDER BY created_at, id').all(organization.id, 'published').map((row: any) => buildMobileCourseSummary(db, {
      id: row.id,
      organizationId: row.organization_id,
      slug: row.slug,
      name: row.name,
      cover: row.cover,
      description: row.description,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }, organization, userId));
  }, {
    detail: { tags: ['mobile'], summary: 'List published courses', description: 'Returns published courses visible to the mobile user.' },
    response: { 200: t.Array(mobileCourseSummarySchema), 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses/:courseSlug/resume', async ({ params, headers, status }: any) => {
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

    const nextBlock = getNextIncompleteBlockForUser(db, course.id, userId);

    return { blockId: nextBlock?.id ?? null };
  }, {
    detail: { tags: ['mobile'], summary: 'Get resume target', description: 'Returns the next incomplete block so the mobile client can resume learning.' },
    response: { 200: t.Object({ blockId: t.Union([t.Number(), t.Null()]) }), 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.get('/mobile/organizations/:organizationSlug/courses/:courseSlug', async ({ params, headers, status }: any) => {
    const userId = await requireMobileUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserViewCourse(db, course.id, userId)) {
      return status(userId ? 403 : 401, userId ? forbidden('Course access denied') : invalidJwt());
    }

    const { chapters } = buildCourseTreeForMobile(db, course, userId);

    return {
      course,
      chapters,
      progress: buildProgressSummary(db, course.id, userId),
    };
  }, {
    detail: { tags: ['mobile'], summary: 'Get course progress view', description: 'Returns the course tree with completion markers, progress percentage, and the next blocked item for the mobile student.' },
    response: { 200: mobileCourseTreeSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.post('/mobile/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId/attempt', async ({ params, body, headers, status }: any) => {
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
    if (!block || !listBlocksByCourseId(db, course.id).some((entry) => entry.id === block.id)) {
      return status(404, notFound('Block not found'));
    }

    if (!isBlockUnlockedForUser(db, course.id, block.id, userId)) {
      return status(403, forbidden('Block is locked'));
    }

    const question = getQuestionById(db, block.questionId);
    if (!question) {
      return status(500, { status: 500, error: 'Question not found' });
    }

    if (!Number.isInteger(body.selectedOptionIndex) || body.selectedOptionIndex < 0 || body.selectedOptionIndex >= question.options.length) {
      return status(400, badRequest('Invalid selected option index'));
    }

    const correct = body.selectedOptionIndex === question.correctOptionIndex;
    const progress = createProgressAttempt(db, { userId, blockId, correct });

    return {
      correct,
      progress: progress ?? null,
    };
  }, {
    detail: { tags: ['mobile'], summary: 'Submit block answer', description: 'Records a block attempt for the current student and returns the updated progress. Re-submitting completed blocks does not award extra XP.' },
    body: t.Object({ selectedOptionIndex: t.Number() }),
    response: { 200: answerSubmissionSchema, 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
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
    const lesson = getLessonById(db, block.lessonId);

    if (!question || !lesson) {
      return status(500, { status: 500, error: 'Question not found' });
    }

    const lessonBlocks = listBlocksByCourseId(db, course.id).filter((entry) => entry.lessonId === lesson.id).map((entry) => entry.id);
    const revealedQuestion = progress?.completed
      ? question
      : { ...question, correctOptionIndex: null };

    return {
      block: {
        id: block.id,
        content: block.content,
        questionId: block.questionId,
        createdAt: block.createdAt,
        updatedAt: block.updatedAt,
      },
      lesson: {
        id: lesson.id,
        chapterId: lesson.chapterId,
        name: lesson.name,
        blocks: lessonBlocks,
        createdAt: lesson.createdAt,
        updatedAt: lesson.updatedAt,
      },
      question: revealedQuestion,
      progress: progress ?? null,
    };
  }, {
    detail: { tags: ['mobile'], summary: 'Get study block', description: 'Returns the block content, its lesson context, its question, and the caller progress for an unlocked block.' },
    response: { 200: mobileBlockDetailResponseSchema, 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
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
    response: { 200: enrollmentSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 409: conflictSchema, 500: serverErrorSchema },
  });
}
