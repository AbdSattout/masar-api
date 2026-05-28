import { t } from 'elysia';

export const unauthorizedSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'Authentication failed. The JWT token is missing, expired, or invalid.' });

export const forbiddenSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'Access denied. The user does not have the required permissions for this action.' });

export const notFoundSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'The requested resource was not found.' });

export const badRequestSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'The request was malformed or contains invalid parameters.' });

export const conflictSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'A conflict occurred, typically because a resource with the given identifier already exists.' });

export const serverErrorSchema = t.Object({ status: t.Number(), error: t.String() }, { description: 'An unexpected internal error occurred.' });

export const userSchema = t.Object({ id: t.Number(), name: t.String(), picture: t.String() }, { description: 'Public user profile returned by auth and profile endpoints.' });

export const authLoginResponseSchema = t.Object({ token: t.String(), user: userSchema }, { description: 'JWT token and user profile returned after successful Telegram login.' });

export const availabilitySchema = t.Object({ available: t.Boolean() }, { description: 'Whether the requested slug is currently available.' });

export const organizationCreateSchema = t.Object({
  slug: t.Optional(t.String()),
  name: t.String(),
  image: t.File(),
  description: t.String(),
  visibility: t.Optional(t.Union([t.Literal('public'), t.Literal('private')])),
}, { description: 'Organization creation payload with an uploaded image file.' });

export const organizationSchema = t.Object({
  id: t.Number(),
  slug: t.String(),
  name: t.String(),
  image: t.Number(),
  description: t.String(),
  visibility: t.Union([t.Literal('public'), t.Literal('private')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Organization record returned by organization endpoints.' });

export const dashboardOrganizationSchema = t.Object({
  organization: organizationSchema,
  role: t.Union([t.Literal('owner'), t.Literal('admin')]),
}, { description: 'Organization managed by the authenticated dashboard user.' });

export const mobileOrganizationSchema = t.Object({
  organization: organizationSchema,
  role: t.Union([t.Literal('owner'), t.Literal('admin'), t.Literal('student'), t.Null()]),
}, { description: 'Organization visible to a student in the mobile app.' });

export const courseSchema = t.Object({
  id: t.Number(),
  organizationId: t.Number(),
  slug: t.String(),
  name: t.String(),
  cover: t.String(),
  description: t.String(),
  status: t.Union([t.Literal('draft'), t.Literal('published')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Course record returned by course endpoints.' });

export const courseLinkSchema = t.Object({
  id: t.Number(),
  slug: t.String(),
  name: t.String(),
  cover: t.String(),
  description: t.String(),
  status: t.Union([t.Literal('draft'), t.Literal('published')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Course record returned in course lists.' });

export const courseQuestionSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  text: t.String(),
  options: t.Array(t.String()),
  correctOptionIndex: t.Number(),
  difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
  shuffleOptions: t.Boolean(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Question from the course question bank.' });

export const courseBlockSchema = t.Object({
  id: t.Number(),
  lessonId: t.Number(),
  content: t.String(),
  questionId: t.Number(),
  completed: t.Optional(t.Boolean()),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Block in a lesson, optionally decorated with mobile progress.' });

export const chapterRecordSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  name: t.String(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Chapter record returned by dashboard editing endpoints.' });

export const lessonRecordSchema = t.Object({
  id: t.Number(),
  chapterId: t.Number(),
  name: t.String(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Lesson record returned by dashboard editing endpoints.' });

export const lessonSchema = t.Object({
  id: t.Number(),
  chapterId: t.Number(),
  name: t.String(),
  blocks: t.Array(courseBlockSchema),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Lesson containing ordered blocks.' });

export const mobileLessonSchema = t.Object({
  id: t.Number(),
  chapterId: t.Number(),
  name: t.String(),
  completed: t.Boolean(),
  blocks: t.Array(courseBlockSchema),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Mobile lesson with completion state based on block progress.' });

export const chapterWithLessonsSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  name: t.String(),
  lessons: t.Array(lessonSchema),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Chapter tree with lessons and blocks.' });

export const mobileChapterSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  name: t.String(),
  completed: t.Boolean(),
  lessons: t.Array(mobileLessonSchema),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Mobile chapter with completion state based on lesson progress.' });

export const courseProgressSummarySchema = t.Object({
  totalBlocks: t.Number(),
  completedBlocks: t.Number(),
  progressPercent: t.Number(),
  nextBlockId: t.Union([t.Number(), t.Null()]),
  resumeBlockId: t.Union([t.Number(), t.Null()]),
  lastCompletedBlockId: t.Union([t.Number(), t.Null()]),
}, { description: 'Progress summary for a mobile course detail view.' });

export const mobileCourseSummarySchema = t.Object({
  organization: organizationSchema,
  course: courseLinkSchema,
  enrolled: t.Boolean(),
  progress: courseProgressSummarySchema,
}, { description: 'Course card shown in the mobile app with enrollment and progress state.' });

export const courseTreeSchema = t.Object({
  course: courseSchema,
  chapters: t.Array(chapterWithLessonsSchema),
  questions: t.Array(courseQuestionSchema),
}, { description: 'Editable course tree returned to the dashboard.' });

export const mobileCourseTreeSchema = t.Object({
  course: courseSchema,
  chapters: t.Array(mobileChapterSchema),
  progress: courseProgressSummarySchema,
}, { description: 'Mobile course tree with progress state and completion markers.' });

export const mobileHomeSchema = t.Object({
  organizations: t.Array(mobileOrganizationSchema),
  enrolledCourses: t.Array(mobileCourseSummarySchema),
  availableCourses: t.Array(mobileCourseSummarySchema),
}, { description: 'Mobile home payload with joined organizations and course cards split by enrollment state.' });

export const dashboardCourseSummarySchema = t.Object({
  course: courseSchema,
  chapters: t.Array(chapterWithLessonsSchema),
  questions: t.Array(courseQuestionSchema),
}, { description: 'Dashboard course payload for editing metadata, lessons, blocks, and question bank.' });

export const chapterSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  name: t.String(),
  lessons: t.Array(t.Object({ id: t.Number(), chapterId: t.Number(), name: t.String() })),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Chapter outline with lesson names for course details.' });

export const questionSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  text: t.String(),
  options: t.Array(t.String()),
  correctOptionIndex: t.Number(),
  difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
  shuffleOptions: t.Boolean(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Question attached to a learning block.' });

export const mobileQuestionSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  text: t.String(),
  options: t.Array(t.String()),
  correctOptionIndex: t.Union([t.Number(), t.Null()]),
  difficulty: t.Union([t.Literal('easy'), t.Literal('medium'), t.Literal('hard')]),
  shuffleOptions: t.Boolean(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Mobile question that hides the answer until the learner solves it.' });

export const blockSchema = t.Object({
  id: t.Number(),
  lessonId: t.Number(),
  content: t.String(),
  questionId: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Learning block content returned by block details.' });

export const mobileBlockSchema = t.Object({
  id: t.Number(),
  content: t.String(),
  questionId: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Mobile block content returned without the lesson identifier.' });

export const progressSchema = t.Object({
  id: t.Number(),
  userId: t.Number(),
  blockId: t.Number(),
  completed: t.Boolean(),
  correct: t.Boolean(),
  attempts: t.Number(),
  completedAt: t.Union([t.Number(), t.Null()]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'User progress for a learning block.' });

export const enrollmentSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  userId: t.Number(),
  enrolledAt: t.Number(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'Enrollment record created when a user joins a course.' });

export const courseDetailResponseSchema = t.Object({
  course: courseSchema,
  chapters: t.Array(chapterSchema),
  nextBlockId: t.Union([t.Number(), t.Null()]),
  totalBlocks: t.Number(),
}, { description: 'Full course outline plus the next unlocked block for the current user.' });

export const blockDetailResponseSchema = t.Object({ block: blockSchema, question: questionSchema, progress: t.Union([progressSchema, t.Null()]) }, { description: 'Block payload, question, and the caller\'s progress if it exists.' });

export const mobileBlockDetailResponseSchema = t.Object({
  block: mobileBlockSchema,
  lesson: t.Object({
    id: t.Number(),
    chapterId: t.Number(),
    name: t.String(),
    blocks: t.Array(t.Number()),
    createdAt: t.Number(),
    updatedAt: t.Number(),
  }),
  question: mobileQuestionSchema,
  progress: t.Union([progressSchema, t.Null()]),
}, { description: 'Mobile block payload with lesson context and ordered block ids.' });

export const answerSubmissionSchema = t.Object({
  correct: t.Boolean(),
  progress: t.Union([progressSchema, t.Null()]),
}, { description: 'Result of submitting an answer for a learning block.' });

export const mediaFileSchema = t.Object({
  id: t.Number(),
  courseId: t.Number(),
  fileType: t.Union([t.Literal('image'), t.Literal('video'), t.Literal('document')]),
  caption: t.String(),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'A file in the course media library.' });

export const fileSchema = t.Object({
  id: t.Number(),
  fileType: t.Union([t.Literal('image'), t.Literal('video'), t.Literal('document')]),
  createdAt: t.Number(),
  updatedAt: t.Number(),
}, { description: 'A shared file record used by organizations and course libraries.' });
