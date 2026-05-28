import type {
  Organization,
  Course,
  OrganizationMember,
  Chapter,
  Lesson,
  CourseEnrollment,
  Question,
  Block,
  Progress,
  XpEvent,
  FileRecord,
  MediaFile,
} from './types';
import { parseBoolean, parseOptions } from './utils';

export function mapFile(row: any): FileRecord {
  return {
    id: row.id,
    fileType: row.file_type,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapOrganization(row: any): Organization {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    image: row.image,
    description: row.description,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCourse(row: any): Course {
  return {
    id: row.id,
    organizationId: row.organization_id,
    slug: row.slug,
    name: row.name,
    cover: row.cover,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapOrganizationMember(row: any): OrganizationMember {
  return {
    id: row.id,
    organizationId: row.organization_id,
    userId: row.user_id,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapChapter(row: any): Chapter {
  return {
    id: row.id,
    courseId: row.course_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapLesson(row: any): Lesson {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCourseEnrollment(row: any): CourseEnrollment {
  return {
    id: row.id,
    courseId: row.course_id,
    userId: row.user_id,
    enrolledAt: row.enrolled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapQuestion(row: any): Question {
  return {
    id: row.id,
    courseId: row.course_id,
    text: row.text,
    options: parseOptions(row.options),
    correctOptionIndex: row.correct_option_index,
    difficulty: row.difficulty,
    shuffleOptions: parseBoolean(row.shuffle_options),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBlock(row: any): Block {
  return {
    id: row.id,
    lessonId: row.lesson_id,
    content: row.content,
    questionId: row.question_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapProgress(row: any): Progress {
  return {
    id: row.id,
    userId: row.user_id,
    blockId: row.block_id,
    completed: parseBoolean(row.completed),
    correct: parseBoolean(row.correct),
    attempts: row.attempts,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapXpEvent(row: any): XpEvent {
  return {
    id: row.id,
    type: row.type,
    referenceId: row.reference_id,
    amount: row.amount,
    createdAt: row.created_at,
  };
}

export function mapMediaFile(row: any): MediaFile {
  return {
    id: row.id,
    courseId: row.course_id,
    fileType: row.file_type,
    caption: row.caption,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
