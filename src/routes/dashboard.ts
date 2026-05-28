import { t } from 'elysia';
import {
  canUserEditCourse,
  createBlock,
  createChapter,
  createCourse,
  createFile,
  createMediaFile,
  createOrganization,
  createQuestion,
  createLesson,
  getBlockById,
  getChapterById,
  getCourseByOrganizationSlugAndSlug,
  getCourseById,
  getCourseSlugAvailability,
  getCourseMediaFileById,
  getOrganizationBySlug,
  getOrganizationSlugAvailability,
  getLessonById,
  isOrganizationAdminOrOwner,
  listBlocksByLessonId,
  listCoursesByOrganizationId,
  listChaptersByCourseId,
  listLessonsByChapterId,
  listMediaFilesByCourseId,
  listOrganizationsByMemberRoles,
  listQuestionsByCourseId,
  publishCourse,
  updateBlock,
  updateChapter,
  updateCourse,
  updateLesson,
  deleteMediaFile,
  updateMediaFile,
  updateQuestion,
} from '../db';
import { badRequest, forbidden, getCurrentUserId, invalidJwt, notFound } from './common';
import { join } from 'node:path';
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
  mediaFileSchema,
  notFoundSchema,
  organizationCreateSchema,
  organizationSchema,
  serverErrorSchema,
  unauthorizedSchema,
} from './schemas';
import { mkdirSync, unlinkSync } from 'node:fs';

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

    const image = createFile(db, { fileType: 'image' });
    if (!image) return status(500, { status: 500, error: 'Failed to create image file' });

    if (!body.image?.type?.startsWith('image/')) {
      try { db.prepare('DELETE FROM media_files WHERE id = ?').run(image.id); } catch { /* no-op */ }
      return status(400, badRequest('Invalid image file'));
    }

    mkdirSync(join('data', 'uploads'), { recursive: true });
    const imagePath = join('data', 'uploads', String(image.id));

    try {
      await Bun.write(imagePath, body.image);

      return createOrganization(db, {
        ownerId: userId,
        slug: body.slug,
        name: body.name,
        image: image.id,
        description: body.description,
        visibility: body.visibility,
      });
    } catch (error) {
      try { unlinkSync(imagePath); } catch { /* no-op */ }
      try { db.prepare('DELETE FROM media_files WHERE id = ?').run(image.id); } catch { /* no-op */ }

      const message = (error as Error).message;
      if (message === 'Organization slug is taken') {
        return status(409, { status: 409, error: message });
      }

      return status(500, { status: 500, error: message });
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Create organization', description: 'Creates a new organization owned by the authenticated dashboard user and stores the uploaded image in the shared file registry.' },
    body: organizationCreateSchema,
    response: { 200: organizationSchema, 401: unauthorizedSchema, 409: conflictSchema, 500: serverErrorSchema },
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

  // ── Media Library ──────────────────────────────────────────────────────────────

  app.get('/dashboard/organizations/:organizationSlug/courses/:courseSlug/media', async ({ params, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!isOrganizationAdminOrOwner(db, course.organizationId, userId)) {
      return status(403, forbidden('Only admins can view course media'));
    }

    return listMediaFilesByCourseId(db, course.id);
  }, {
    detail: { tags: ['dashboard'], summary: 'List course media', description: 'Returns all media files in the course library.' },
    response: { 200: t.Array(mediaFileSchema), 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });

  app.post('/dashboard/organizations/:organizationSlug/courses/:courseSlug/media', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const { file, caption, fileType } = body;
    const effectiveFileType = fileType ?? 'image';

    if (!['image', 'video', 'document'].includes(effectiveFileType)) {
      return status(400, badRequest('Invalid file type. Must be image, video, or document'));
    }

    const mediaFile = createMediaFile(db, { courseId: course.id, fileType: effectiveFileType, caption });
    if (!mediaFile) return status(500, { status: 500, error: 'Failed to create media file' });

    await Bun.write(join('data', 'uploads', String(mediaFile.id)), file);

    return mediaFile;
  }, {
    detail: { tags: ['dashboard'], summary: 'Upload media file', description: 'Uploads a file to the course media library.' },
    body: t.Object({
      file: t.File({ description: 'The file to upload (image, video, or document).' }),
      caption: t.Optional(t.String({ description: 'Optional caption for the file.' })),
      fileType: t.Optional(t.Union([t.Literal('image'), t.Literal('video'), t.Literal('document')], { description: 'File type. Defaults to image.' })),
    }),
    response: { 200: mediaFileSchema, 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.patch('/dashboard/organizations/:organizationSlug/courses/:courseSlug/media/:mediaId', async ({ params, body, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const mediaId = Number(params.mediaId);
    if (!Number.isInteger(mediaId)) {
      return status(400, badRequest('Invalid media id'));
    }

    const mediaFile = getCourseMediaFileById(db, mediaId);
    if (!mediaFile || mediaFile.courseId !== course.id) {
      return status(404, notFound('Media file not found'));
    }

    try {
      const updated = updateMediaFile(db, mediaId, body);
      return updated ?? status(500, { status: 500, error: 'Failed to update media file' });
    } catch (error) {
      return status(404, notFound((error as Error).message));
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Update media file', description: 'Updates the caption or file type of a media file in the course library.' },
    body: t.Object({ caption: t.Optional(t.String()), fileType: t.Optional(t.Union([t.Literal('image'), t.Literal('video'), t.Literal('document')])) }),
    response: { 200: mediaFileSchema, 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema, 500: serverErrorSchema },
  });

  app.delete('/dashboard/organizations/:organizationSlug/courses/:courseSlug/media/:mediaId', async ({ params, headers, status }: any) => {
    const userId = await requireDashboardUser(jwtSecret, headers, status);
    if (typeof userId !== 'number') return userId;

    const course = getCourseByOrganizationSlugAndSlug(db, params.organizationSlug, params.courseSlug);
    if (!course) return status(404, notFound('Course not found'));

    if (!canUserEditCourse(db, course.id, userId)) {
      return status(403, forbidden('Course can only be edited in draft mode by admins'));
    }

    const mediaId = Number(params.mediaId);
    if (!Number.isInteger(mediaId)) {
      return status(400, badRequest('Invalid media id'));
    }

    const mediaFile = getCourseMediaFileById(db, mediaId);
    if (!mediaFile || mediaFile.courseId !== course.id) return status(404, notFound('Media file not found'));

    try {
      deleteMediaFile(db, mediaId);
      return { deleted: true };
    } catch (error) {
      return status(404, notFound((error as Error).message));
    }
  }, {
    detail: { tags: ['dashboard'], summary: 'Delete media file', description: 'Deletes a media file from the course library and removes its stored file when unused elsewhere.' },
    response: { 200: t.Object({ deleted: t.Boolean() }), 400: badRequestSchema, 401: unauthorizedSchema, 403: forbiddenSchema, 404: notFoundSchema },
  });
}
