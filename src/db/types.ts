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
export type MediaFileType = 'image' | 'video' | 'document';

export type FileRecord = {
  id: number;
  fileType: MediaFileType;
  createdAt: number;
  updatedAt: number;
};

export type Organization = {
  id: number;
  slug: string;
  name: string;
  image: number;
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

export type MediaFile = {
  id: number;
  courseId: number;
  fileType: MediaFileType;
  caption: string;
  createdAt: number;
  updatedAt: number;
};

export type TelegramClaims = {
  id?: string;
  sub?: string;
  name?: string;
  picture?: string;
};
