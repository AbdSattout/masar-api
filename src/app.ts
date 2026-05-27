import { Elysia, t } from 'elysia';
import { openapi } from '@elysia/openapi';
import type { Database } from 'bun:sqlite';
import { signJwt, verifyJwt } from './jwt';
import { verifyTelegramIdToken } from './telegram';
import {
  canUserEditCourse,
  canUserViewCourse,
  clearDatabase,
  createCourse,
  createOrganization,
  createProgressAttempt,
  enrollInCourse,
  getCourseByOrganizationSlugAndSlug,
  getCourseEnrollment,
  getCourseSlugAvailability,
  getNextIncompleteBlockForUser,
  getOrCreateUser,
  getOrganizationBySlug,
  getOrganizationSlugAvailability,
  getProgress,
  getQuestionById,
  getBlockById,
  getUserById,
  initializeSchema,
  isBlockUnlockedForUser,
  isOrganizationAdminOrOwner,
  listBlocksByCourseId,
  listChaptersByCourseId,
  listLessonsByChapterId,
  openDatabase,
  publishCourse,
  updateCourse,
  type User,
} from './db';

type CreateAppOptions = {
  db?: Database;
  jwtSecret?: string;
  telegramClientId?: string;
  verifyTelegramToken?: (idToken: string, clientId: string) => Promise<{
    id: string;
    name: string;
    picture: string;
  } | null>;
};

const errorSchema = t.Object({
  status: t.Number(),
  error: t.String(),
}, {
  description: 'Error response returned when a request fails.',
});

const userSchema = t.Object({
  id: t.Number(),
  name: t.String(),
  picture: t.String(),
}, {
  description: 'Public user profile returned by auth and profile endpoints.',
});

const authLoginResponseSchema = t.Object({
  token: t.String(),
  user: userSchema,
}, {
  description: 'JWT token and user profile returned after successful Telegram login.',
});

const availabilitySchema = t.Object({
  available: t.Boolean(),
}, {
  description: 'Whether the requested slug is currently available.',
});

const organizationSchema = t.Object({
  id: t.Number(),
  slug: t.String(),
  name: t.String(),
  image: t.String(),
  description: t.String(),
  visibility: t.Union([t.Literal('public'), t.Literal('private')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Organization record returned by organization endpoints.',
});

const courseSchema = t.Object({
  id: t.Number(),
  organizationId: t.Number(),
  slug: t.String(),
  name: t.String(),
  cover: t.String(),
  description: t.String(),
  status: t.Union([t.Literal('draft'), t.Literal('published')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Course record returned by course endpoints.',
});

const chapterSchema = t.Object({
  id: t.Number(),
  name: t.String(),
  lessons: t.Array(
    t.Object({
      id: t.Number(),
      name: t.String(),
    })
  ),
}, {
  description: 'Chapter outline with lesson names for course details.',
});

const questionSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  text: t.String(),
  options: t.Array(t.String()),
  correctOptionIndex: t.Number(),
  difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
  shuffleOptions: t.Boolean(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Question attached to a learning block.',
});

const blockSchema = t.Object({
  id: t.Number(),
  lessonId: t.Number(),
  content: t.String(),
  questionId: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Learning block content returned by block details.',
});

const progressSchema = t.Object({
  id: t.Number(),
  userId: t.Number(),
  blockId: t.Number(),
  completed: t.Boolean(),
  correct: t.Boolean(),
  attempts: t.Number(),
  completedAt: t.Union([t.Number(), t.Null()]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'User progress for a learning block.',
});

const enrollmentSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  userId: t.Number(),
  enrolledAt: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, {
  description: 'Enrollment record created when a user joins a course.',
});

const courseDetailResponseSchema = t.Object({
  course: courseSchema,
  chapters: t.Array(chapterSchema),
  nextBlockId: t.Union([t.Number(), t.Null()]),
  totalBlocks: t.Number(),
}, {
  description: 'Full course outline plus the next unlocked block for the current user.',
});

const blockDetailResponseSchema = t.Object({
  block: blockSchema,
  question: questionSchema,
  progress: t.Union([progressSchema, t.Null()]),
}, {
  description: 'Block payload, question, and the caller\'s progress if it exists.',
});

const sevenDays = 7 * 24 * 60 * 60;

function invalidJwt() {
  return { status: 401, error: 'Invalid JWT' };
}

function forbidden(message = 'Forbidden') {
  return { status: 403, error: message };
}

function notFound(message = 'Not Found') {
  return { status: 404, error: message };
}

function badRequest(message = 'Bad Request') {
  return { status: 400, error: message };
}

async function getCurrentUserId(jwtSecret: string, authorization?: string) {
  if (!authorization?.startsWith('Bearer ')) {
    return null;
  }

  const payload = await verifyJwt(jwtSecret, authorization.slice(7));
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const userId = typeof payload.sub === 'string' ? Number(payload.sub) : Number.NaN;

  if (!payload || !Number.isInteger(userId)) {
    return null;
  }

  return userId;
}

export function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? openDatabase();
  initializeSchema(db);
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  const telegramClientId =
    options.telegramClientId ??
    process.env.TELEGRAM_OAUTH_CLIENT_ID ??
    process.env.AUTH_CLIENT_ID;
  const verifyToken = options.verifyTelegramToken ?? verifyTelegramIdToken;

  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required');
  }

  if (!telegramClientId) {
    throw new Error('TELEGRAM_OAUTH_CLIENT_ID is required');
  }

  return new Elysia()
    .use(
      openapi({
        documentation: {
          info: {
            title: 'Masar API',
            version: '1.0.0',
          },
        },
      })
    )
    .post(
      '/auth/login',
      async ({ body, status }) => {
        const claims = await verifyToken(body.idToken, telegramClientId);

        if (!claims) {
          return status(401, { status: 401, error: 'Invalid idToken' });
        }

        const user = getOrCreateUser(db, claims);
        if (!user) {
          return status(401, { status: 401, error: 'Invalid idToken' });
        }

        const token = await signJwt(jwtSecret, {}, String(user.id), sevenDays);

        return {
          token,
          user: {
            id: user.id,
            name: user.name,
            picture: user.picture,
          },
        };
      },
      {
        detail: {
          summary: 'Sign in with Telegram',
          description: 'Validates a Telegram ID token, creates the user if needed, and returns a JWT plus the public user profile. Returns 401 when the token is invalid.',
        },
        body: t.Object({
          idToken: t.String(),
        }, {
          description: 'Telegram ID token obtained from the client sign-in flow.',
        }),
        response: {
          200: authLoginResponseSchema,
          401: errorSchema,
        },
      }
    )
    .get('/users/me', async ({ headers, status }) => {
      const userId = await getCurrentUserId(jwtSecret, headers.authorization);

      if (!userId) {
        return status(401, invalidJwt());
      }

      const user = getUserById(db, userId);
      if (!user) {
        return status(401, invalidJwt());
      }

      return {
        id: user.id,
        name: user.name,
        picture: user.picture,
      };
    }, {
      detail: {
        summary: 'Get current user',
        description: 'Returns the authenticated user profile from the bearer token. Returns 401 when the token is missing or invalid.',
      },
      response: {
        200: userSchema,
        401: errorSchema,
      },
    })
    .get('/organizations/slug-availability/:slug', ({ params }) => ({
      available: getOrganizationSlugAvailability(db, params.slug),
    }), {
      detail: {
        summary: 'Check organization slug availability',
        description: 'Returns whether an organization slug can be used for a new organization.',
      },
      response: {
        200: availabilitySchema,
      },
    })
    .get('/organizations/:organizationSlug/courses/slug-availability/:slug', ({ params, status }) => {
      const organization = getOrganizationBySlug(db, params.organizationSlug);

      if (!organization) {
        return status(404, notFound('Organization not found'));
      }

      return {
        available: getCourseSlugAvailability(db, organization.slug, params.slug),
      };
    }, {
      detail: {
        summary: 'Check course slug availability',
        description: 'Returns whether a course slug can be used inside the selected organization. Returns 404 when the organization does not exist.',
      },
      response: {
        200: availabilitySchema,
        404: errorSchema,
      },
    })
    .get('/organizations/:organizationSlug/courses/:courseSlug', async ({ params, headers, status }) => {
      const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);

      if (!course) {
        return status(404, notFound('Course not found'));
      }

      const userId = await getCurrentUserId(jwtSecret, headers.authorization);

      if (!canUserViewCourse(db, course.id, userId)) {
        return status(userId ? 403 : 401, userId ? forbidden('Course access denied') : invalidJwt());
      }

      const nextBlock = userId ? getNextIncompleteBlockForUser(db, course.id, userId) : null;

      const chapters = listChaptersByCourseId(db, course.id).map((chapter) => ({
        id: chapter.id,
        name: chapter.name,
        lessons: listLessonsByChapterId(db, chapter.id).map((lesson) => ({
          id: lesson.id,
          name: lesson.name,
        })),
      }));
      const totalBlocks = chapters.reduce(
        (count, chapter) => count + chapter.lessons.length,
        0
      );

      return {
        course,
        chapters,
        nextBlockId: nextBlock?.id ?? null,
        totalBlocks,
      };
    }, {
      detail: {
        summary: 'Get course details',
        description: 'Returns the course, chapter outline, total block count, and the next unlocked block for the caller when access is allowed. Returns 401, 403, or 404 when access fails.',
      },
      response: {
        200: courseDetailResponseSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
      },
    })
    .get('/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId', async ({ params, headers, status }) => {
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

      return {
        block,
        question,
        progress: progress ?? null,
      };
    }, {
      detail: {
        summary: 'Get block details',
        description: 'Returns the block content, its question, and the caller\'s progress for an unlocked block. Requires enrollment or admin access and returns 400, 401, 403, or 404 for invalid or forbidden access.',
      },
      response: {
        200: blockDetailResponseSchema,
        400: errorSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    })
    .post('/organizations', async ({ body, headers, status }) => {
      const userId = await getCurrentUserId(jwtSecret, headers.authorization);

      if (!userId) {
        return status(401, invalidJwt());
      }

      try {
        const organization = createOrganization(db, {
          ownerId: userId,
          slug: body.slug,
          name: body.name,
          image: body.image,
          description: body.description,
          visibility: body.visibility,
        });

        return organization;
      } catch (error) {
        return status(409, { status: 409, error: (error as Error).message });
      }
    }, {
      detail: {
        summary: 'Create organization',
        description: 'Creates a new organization owned by the authenticated user. Returns 401 when the user is not signed in and 409 when the slug already exists.',
      },
      body: t.Object({
        slug: t.Optional(t.String()),
        name: t.String(),
        image: t.String(),
        description: t.String(),
        visibility: t.Optional(t.Union([t.Literal('public'), t.Literal('private')])),
      }, {
        description: 'Organization data for the new organization.',
      }),
      response: {
        200: organizationSchema,
        401: errorSchema,
        409: errorSchema,
      },
    })
    .post('/organizations/:organizationSlug/courses', async ({ params, body, headers, status }) => {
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
        const course = createCourse(db, {
          organizationId: organization.id,
          slug: body.slug,
          name: body.name,
          cover: body.cover,
          description: body.description,
        });

        return course;
      } catch (error) {
        return status(409, { status: 409, error: (error as Error).message });
      }
    }, {
      detail: {
        summary: 'Create course',
        description: 'Creates a draft course inside an organization for admins and owners. Returns 401, 403, 404, or 409 when the request cannot be completed.',
      },
      body: t.Object({
        slug: t.Optional(t.String()),
        name: t.String(),
        cover: t.String(),
        description: t.String(),
        status: t.Optional(t.Literal('draft')),
      }, {
        description: 'Draft course data for the new course.',
      }),
      response: {
        200: courseSchema,
        400: errorSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        409: errorSchema,
      },
    })
    .patch('/organizations/:organizationSlug/courses/:courseSlug', async ({ params, body, headers, status }) => {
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
      detail: {
        summary: 'Update course',
        description: 'Updates a draft course for admins and owners. Returns 401, 403, 404, or 409 when the update is not allowed.',
      },
      body: t.Object({
        slug: t.Optional(t.String()),
        name: t.Optional(t.String()),
        cover: t.Optional(t.String()),
        description: t.Optional(t.String()),
      }, {
        description: 'Partial course fields to update.',
      }),
      response: {
        200: courseSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        409: errorSchema,
        500: errorSchema,
      },
    })
    .post('/organizations/:organizationSlug/courses/:courseSlug/publish', async ({ params, headers, status }) => {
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
      detail: {
        summary: 'Publish course',
        description: 'Marks a draft course as published. Returns 401, 403, or 404 when the caller cannot publish it.',
      },
      response: {
        200: courseSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    })
    .post('/organizations/:organizationSlug/courses/:courseSlug/enroll', async ({ params, headers, status }) => {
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
      detail: {
        summary: 'Enroll in course',
        description: 'Creates an enrollment for the authenticated user when the course is visible to them. Returns 401, 403, 404, or 409 when enrollment is not possible.',
      },
      response: {
        200: enrollmentSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        409: errorSchema,
        500: errorSchema,
      },
    })
    .post('/organizations/:organizationSlug/courses/:courseSlug/blocks/:blockId/attempts', async ({ params, body, headers, status }) => {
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

      const progress = createProgressAttempt(db, {
        userId,
        blockId,
        correct: body.correct,
      });

      if (!progress) {
        return status(500, { status: 500, error: 'Failed to record progress' });
      }

      return progress;
    }, {
      detail: {
        summary: 'Submit block attempt',
        description: 'Records a learning attempt for a block and updates progress. Returns 400, 401, 403, or 404 for invalid or forbidden attempts.',
      },
      body: t.Object({
        correct: t.Boolean(),
      }, {
        description: 'Whether the submitted answer was correct.',
      }),
      response: {
        200: progressSchema,
        400: errorSchema,
        401: errorSchema,
        403: errorSchema,
        404: errorSchema,
        500: errorSchema,
      },
    });
}

export function resetDatabase(db: Database) {
  clearDatabase(db);
}

export type { User };
