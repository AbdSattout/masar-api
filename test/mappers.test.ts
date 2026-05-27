import { describe, expect, it } from 'bun:test';
import {
  mapOrganization,
  mapCourse,
  mapOrganizationMember,
  mapChapter,
  mapLesson,
  mapCourseEnrollment,
  mapQuestion,
  mapBlock,
  mapProgress,
  mapXpEvent,
} from '../src/db/mappers';

describe('mappers', () => {
  it('maps organization row', () => {
    const row = { id: 1, slug: 'a', name: 'A', image: 'i', description: 'd', visibility: 'public', created_at: 1, updated_at: 2 };
    expect(mapOrganization(row)).toEqual({ id: 1, slug: 'a', name: 'A', image: 'i', description: 'd', visibility: 'public', createdAt: 1, updatedAt: 2 });
  });

  it('maps course row', () => {
    const row = { id: 2, organization_id: 1, slug: 'c', name: 'C', cover: 'cv', description: 'd', status: 'draft', created_at: 3, updated_at: 4 };
    expect(mapCourse(row)).toEqual({ id: 2, organizationId: 1, slug: 'c', name: 'C', cover: 'cv', description: 'd', status: 'draft', createdAt: 3, updatedAt: 4 });
  });

  it('maps other rows without transformation issues', () => {
    expect(mapOrganizationMember({ id: 1, organization_id: 1, user_id: 2, role: 'owner', created_at: 1, updated_at: 2 })).toHaveProperty('role', 'owner');
    expect(mapChapter({ id: 1, course_id: 1, name: 'ch', created_at: 1, updated_at: 2 })).toHaveProperty('name', 'ch');
    expect(mapLesson({ id: 1, chapter_id: 1, name: 'ls', created_at: 1, updated_at: 2 })).toHaveProperty('name', 'ls');
    expect(mapCourseEnrollment({ id: 1, course_id: 1, user_id: 2, enrolled_at: 3, created_at: 4, updated_at: 5 })).toHaveProperty('enrolledAt', 3);

    const qRow = { id: 1, course_id: 1, text: 't', options: JSON.stringify(['a']), correct_option_index: 0, difficulty: 'easy', shuffle_options: 1, created_at: 1, updated_at: 2 };
    expect(mapQuestion(qRow)).toMatchObject({ id: 1, courseId: 1, text: 't', options: ['a'], correctOptionIndex: 0, difficulty: 'easy', shuffleOptions: true });

    const bRow = { id: 1, lesson_id: 1, content: 'c', question_id: 2, created_at: 1, updated_at: 2 };
    expect(mapBlock(bRow)).toMatchObject({ id: 1, lessonId: 1, content: 'c', questionId: 2 });

    const pRow = { id: 1, user_id: 2, block_id: 3, completed: 1, correct: 0, attempts: 2, completed_at: null, created_at: 1, updated_at: 2 };
    expect(mapProgress(pRow)).toMatchObject({ id: 1, userId: 2, blockId: 3, completed: true, correct: false, attempts: 2 });

    const xRow = { id: 1, type: 'block_solved', reference_id: 2, amount: 1, created_at: 123 };
    expect(mapXpEvent(xRow)).toMatchObject({ id: 1, type: 'block_solved', referenceId: 2, amount: 1, createdAt: 123 });
  });
});
