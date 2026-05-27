import {
  clearDatabase,
  createBlock,
  createChapter,
  createCourse,
  createOrganization,
  createQuestion,
  createLesson,
  createUser,
  enrollInCourse,
  openDatabase,
  publishCourse,
} from './db';

const db = openDatabase();

clearDatabase(db);

const owner = createUser(db, {
  telegramId: '1001',
  name: 'Seed Owner',
  picture: 'https://example.com/seed-owner.png',
});

createUser(db, {
  telegramId: '1002',
  name: 'Seed Student',
  picture: 'https://example.com/seed-student.png',
});

const organization = createOrganization(db, {
  ownerId: owner!.id,
  slug: 'masar-academy',
  name: 'Masar Academy',
  image: 'https://example.com/org.png',
  description: 'Seed organization for LMS fixtures',
  visibility: 'public',
});

const course = createCourse(db, {
  organizationId: organization.id,
  slug: 'intro-to-masar',
  name: 'Intro to Masar',
  cover: 'https://example.com/course.png',
  description: 'Seed course',
});

const chapter = createChapter(db, {
  courseId: course.id,
  name: 'Getting Started',
});

const lesson = createLesson(db, {
  chapterId: chapter.id,
  name: 'Welcome',
});

const question = createQuestion(db, {
  courseId: course.id,
  text: 'What is Masar?',
  options: ['LMS API', 'Mobile app'],
  correctOptionIndex: 0,
  difficulty: 'easy',
  shuffleOptions: true,
});

createBlock(db, {
  lessonId: lesson.id,
  content: '# Welcome to Masar',
  questionId: question.id,
});

publishCourse(db, course.id);

enrollInCourse(db, course.id, 2);

console.log('Seeded database');
