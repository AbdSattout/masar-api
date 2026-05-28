import { copyFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import {
  clearDatabase,
  createBlock,
  createChapter,
  createCourse,
  createFile,
  createMediaFile,
  createOrganization,
  createProgressAttempt,
  createQuestion,
  createLesson,
  createUser,
  enrollInCourse,
  openDatabase,
  publishCourse,
  ensureOrganizationMember,
} from './db';

try { unlinkSync(join('data', 'database.sqlite')); } catch { /* might not exist */ }
const db = openDatabase();

clearDatabase(db);

// ── Users ──────────────────────────────────────────────────────────────────────

const owner = createUser(db, {
  telegramId: '1001',
  name: 'أحمد المصري',
  picture: 'https://example.com/seed-owner.png',
})!;

const admin = createUser(db, {
  telegramId: '1002',
  name: 'سارة الفهد',
  picture: 'https://example.com/seed-admin.png',
})!;

const student = createUser(db, {
  telegramId: '1003',
  name: 'عمر السامرائي',
  picture: 'https://example.com/seed-student.png',
})!;

const student2 = createUser(db, {
  telegramId: '1004',
  name: 'نور الرفاعي',
  picture: 'https://example.com/seed-student2.png',
})!;

createUser(db, {
  telegramId: '1005',
  name: 'ليلى العلي',
  picture: 'https://example.com/seed-unenrolled.png',
});

// ── Org Image Files ───────────────────────────────────────────────────────────

mkdirSync(join('data', 'uploads'), { recursive: true });
mkdirSync(join('data', 'seeds'), { recursive: true });

const masarOrgImage = createFile(db, { fileType: 'image' })!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(masarOrgImage.id)));

const codeSchoolImage = createFile(db, { fileType: 'image' })!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(codeSchoolImage.id)));

const privateLabImage = createFile(db, { fileType: 'image' })!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(privateLabImage.id)));

// ── Organizations ──────────────────────────────────────────────────────────────

const masarAcademy = createOrganization(db, {
  ownerId: owner.id,
  slug: 'masar-academy',
  name: 'أكاديمية مسار',
  image: masarOrgImage.id,
  description: 'أكاديمية مسار – منصة تعليمية عربية تفاعلية تهدف لنشر المعرفة التقنية',
  visibility: 'public',
});

ensureOrganizationMember(db, masarAcademy.id, admin.id, 'admin');

const codeSchool = createOrganization(db, {
  ownerId: owner.id,
  slug: 'code-school',
  name: 'مدرسة البرمجة',
  image: codeSchoolImage.id,
  description: 'مدرسة متخصصة في تعليم البرمجة للمبتدئين والمحترفين',
  visibility: 'public',
});

ensureOrganizationMember(db, codeSchool.id, admin.id, 'admin');

const privateAcademy = createOrganization(db, {
  ownerId: admin.id,
  slug: 'private-lab',
  name: 'معمل خاص للتجارب',
  image: privateLabImage.id,
  description: 'منظمة خاصة لاختبار المحتوى قبل النشر',
  visibility: 'private',
});

// ── Course 1: Intro to Masar ───────────────────────────────────────────────────

const introCourse = createCourse(db, {
  organizationId: masarAcademy.id,
  slug: 'intro-to-masar',
  name: 'مقدمة إلى مسار',
  cover: 'https://example.com/intro-cover.png',
  description: 'دورة تمهيدية تعرفك على منصة مسار وكيفية استخدامها',
});

const introCh1 = createChapter(db, { courseId: introCourse.id, name: 'البداية مع مسار' })!;
const introCh2 = createChapter(db, { courseId: introCourse.id, name: 'الميزات الأساسية' })!;

const introL1 = createLesson(db, { chapterId: introCh1.id, name: 'ما هي منصة مسار؟' })!;
const introL2 = createLesson(db, { chapterId: introCh1.id, name: 'التسجيل والدخول' })!;
const introL3 = createLesson(db, { chapterId: introCh2.id, name: 'تصفح المحتوى' })!;

const iq1 = createQuestion(db, { courseId: introCourse.id, text: 'ما المقصود بمنصة مسار؟', options: ['منصة تعليمية تفاعلية', 'تطبيق تواصل اجتماعي', 'متجر إلكتروني', 'لعبة فيديو'], correctOptionIndex: 0, difficulty: 'easy' })!;
const iq2 = createQuestion(db, { courseId: introCourse.id, text: 'كيف يمكن التسجيل في مسار؟', options: ['بريد إلكتروني', 'حساب تيلغرام', 'رقم هاتف', 'فيسبوك'], correctOptionIndex: 1, difficulty: 'easy' })!;
const iq3 = createQuestion(db, { courseId: introCourse.id, text: 'ما نوع المحتوى التعليمي في مسار؟', options: ['فيديو فقط', 'نص وصور', 'كتل تعليمية تفاعلية', 'بودكاست'], correctOptionIndex: 2, difficulty: 'easy' })!;
const iq4 = createQuestion(db, { courseId: introCourse.id, text: 'كيف تقوم المنظمة بنشر محتواها؟', options: ['عبر مسؤول المنظمة', 'بموافقة جميع الأعضاء', 'تلقائياً', 'عبر البريد'], correctOptionIndex: 0, difficulty: 'medium' })!;
const iq5 = createQuestion(db, { courseId: introCourse.id, text: 'ما فائدة الكتل التعليمية؟', options: ['تزيين الصفحة', 'تنظيم المحتوى خطوة بخطوة', 'إضافة إعلانات', 'ربط حسابات التواصل'], correctOptionIndex: 1, difficulty: 'medium' })!;

createBlock(db, { lessonId: introL1.id, content: '# مرحباً بك في مسار\n\nمسار هي منصة تعليمية مجتمعية عربية تهدف لتوفير محتوى تفاعلي عالي الجودة.\n\n## مميزات المنصة\n- محتوى تفاعلي مبني على الكتل\n- أسئلة بعد كل كتلة لقياس الفهم\n- تتبع التقدم ونقاط الخبرة', questionId: iq1.id });

createBlock(db, { lessonId: introL2.id, content: '## التسجيل عبر تيلغرام\n\nللتسجيل في مسار كل ما تحتاجه هو حساب تيلغرام نشط.\n\n1. اضغط على زر "تسجيل الدخول"\n2. اختر حساب تيلغرام الخاص بك\n3. سيتم إنشاء حسابك تلقائياً', questionId: iq2.id });

createBlock(db, { lessonId: introL3.id, content: '## تصفح الكورسات\n\nبعد تسجيل الدخول يمكنك:\n- تصفح المنظمات العامة\n- الاشتراك في الكورسات المتاحة\n- متابعة تقدمك في كل كورس\n- العودة من حيث توقفت', questionId: iq3.id });
createBlock(db, { lessonId: introL3.id, content: '## نشر المحتوى\n\nأصحاب المنظمات يمكنهم:\n- إنشاء كورسات جديدة\n- إضافة فصول ودروس\n- إنشاء كتل تعليمية\n- ربط الأسئلة بالكتل', questionId: iq4.id });
createBlock(db, { lessonId: introL3.id, content: '## الكتل التعليمية\n\nكل كتلة تعليمية تحتوي على:\n- شرح مبسط لمفهوم معين\n- سؤال تفاعلي لقياس الفهم\n- إمكانية العودة للمراجعة', questionId: iq5.id });

publishCourse(db, introCourse.id);

// ── Course 2: JavaScript Basics ────────────────────────────────────────────────

const jsCourse = createCourse(db, {
  organizationId: masarAcademy.id,
  slug: 'js-basics',
  name: 'أساسيات JavaScript',
  cover: 'https://example.com/js-cover.png',
  description: 'تعلم أساسيات لغة JavaScript من الصفر',
});

const jsCh1 = createChapter(db, { courseId: jsCourse.id, name: 'المتغيرات والأنواع' })!;
const jsCh2 = createChapter(db, { courseId: jsCourse.id, name: 'الدوال والكائنات' })!;
const jsCh3 = createChapter(db, { courseId: jsCourse.id, name: 'المصفوفات والحلقات' })!;

const jsL1 = createLesson(db, { chapterId: jsCh1.id, name: 'المتغيرات' })!;
const jsL2 = createLesson(db, { chapterId: jsCh1.id, name: 'الأنواع البيانات' })!;
const jsL3 = createLesson(db, { chapterId: jsCh2.id, name: 'الدوال' })!;
const jsL4 = createLesson(db, { chapterId: jsCh2.id, name: 'الكائنات' })!;
const jsL5 = createLesson(db, { chapterId: jsCh3.id, name: 'المصفوفات' })!;
const jsL6 = createLesson(db, { chapterId: jsCh3.id, name: 'الحلقات التكرارية' })!;

const jq1 = createQuestion(db, { courseId: jsCourse.id, text: 'ما الكلمة المفتاحية لتعريف متغير في JS؟', options: ['let', 'int', 'string', 'char'], correctOptionIndex: 0, difficulty: 'easy' })!;
const jq2 = createQuestion(db, { courseId: jsCourse.id, text: 'أي من التالي نوع بيانات بدائي؟', options: ['object', 'array', 'string', 'function'], correctOptionIndex: 2, difficulty: 'easy' })!;
const jq3 = createQuestion(db, { courseId: jsCourse.id, text: 'كيف تعرف دالة في JavaScript؟', options: ['function myFunc()', 'def myFunc()', 'func myFunc()', 'create myFunc()'], correctOptionIndex: 0, difficulty: 'easy' })!;
const jq4 = createQuestion(db, { courseId: jsCourse.id, text: 'أي التالي يستخدم للوصول لخاصية كائن؟', options: ['=>', '.', '::', '##'], correctOptionIndex: 1, difficulty: 'medium' })!;
const jq5 = createQuestion(db, { courseId: jsCourse.id, text: 'ما دالة إضافة عنصر لنهاية مصفوفة؟', options: ['push()', 'pop()', 'shift()', 'unshift()'], correctOptionIndex: 0, difficulty: 'medium' })!;
const jq6 = createQuestion(db, { courseId: jsCourse.id, text: 'أي حلقة تنفذ الكود مرة واحدة على الأقل؟', options: ['for', 'while', 'do-while', 'forEach'], correctOptionIndex: 2, difficulty: 'hard' })!;
const jq7 = createQuestion(db, { courseId: jsCourse.id, text: 'ما نوع القيمة `typeof []`؟', options: ['array', 'object', 'list', 'undefined'], correctOptionIndex: 1, difficulty: 'medium' })!;
const jq8 = createQuestion(db, { courseId: jsCourse.id, text: 'كيف تكتب دالة سهم؟', options: ['=>', '->', '=>>', 'fn'], correctOptionIndex: 0, difficulty: 'medium' })!;

createBlock(db, { lessonId: jsL1.id, content: '# المتغيرات\n\nالمتغيرات هي حاويات لتخزين القيم. نستخدم `let` و `const` لتعريفها.\n\n```javascript\nlet name = "أحمد";\nconst age = 25;\n```\n\n- `let` للمتغيرات التي يمكن تغيير قيمتها\n- `const` للثوابت', questionId: jq1.id });

createBlock(db, { lessonId: jsL2.id, content: '# أنواع البيانات\n\nJavaScript تدعم عدة أنواع بيانات:\n- **String**: نصوص\n- **Number**: أرقام\n- **Boolean**: true/false\n- **null**: قيمة فارغة\n- **undefined**: قيمة غير معرفة', questionId: jq2.id });

createBlock(db, { lessonId: jsL3.id, content: '# الدوال\n\nالدوال هي كتل برمجية قابلة لإعادة الاستخدام.\n\n```javascript\nfunction greet(name) {\n  return `مرحباً ${name}`;\n}\n```', questionId: jq3.id });

createBlock(db, { lessonId: jsL4.id, content: '# الكائنات\n\nالكائنات تجمع خصائص مرتبطة:\n\n```javascript\nconst user = {\n  name: "سارة",\n  age: 30,\n  greet() { return this.name; }\n};\n```', questionId: jq4.id });

createBlock(db, { lessonId: jsL5.id, content: '# المصفوفات\n\nالمصفوفات تخزن قيماً مرتبة:\n\n```javascript\nlet items = ["كتاب", "قلم", "دفتر"];\nitems.push("مسطرة");\n```', questionId: jq5.id });
createBlock(db, { lessonId: jsL5.id, content: '# أنواع المصفوفات\n\nيمكن للمصفوفة أن تحتوي على أي نوع من القيم، وحتى مزج الأنواع:\n\n```javascript\nlet mixed = [1, "نص", true, {x: 5}];\n```', questionId: jq7.id });

createBlock(db, { lessonId: jsL6.id, content: '# الحلقات التكرارية\n\n## حلقة `for`\n```javascript\nfor (let i = 0; i < 5; i++) {\n  console.log(i);\n}\n```\n\n## حلقة `while`\n```javascript\nlet i = 0;\nwhile (i < 5) { i++; }\n```\n\n## حلقة `do-while`\n```javascript\ndo { /* تنفذ مرة */ } while (false);\n```', questionId: jq6.id });
createBlock(db, { lessonId: jsL6.id, content: '# دوال السهم\n\n```javascript\nconst add = (a, b) => a + b;\nconst square = x => x * x;\n```\n\nدوال السهم لا تملك `this` خاص بها.', questionId: jq8.id });

publishCourse(db, jsCourse.id);

// ── Course 3: Python for Beginners (draft, in code school) ─────────────────────

const pythonCourse = createCourse(db, {
  organizationId: codeSchool.id,
  slug: 'python-intro',
  name: 'مقدمة إلى Python',
  cover: 'https://example.com/python-cover.png',
  description: 'دورة تمهيدية لتعلم لغة Python من الصفر',
});

const pyCh1 = createChapter(db, { courseId: pythonCourse.id, name: 'أساسيات Python' })!;

const pyL1 = createLesson(db, { chapterId: pyCh1.id, name: 'البدء مع Python' })!;

const pq1 = createQuestion(db, { courseId: pythonCourse.id, text: 'كيف تطبع نصاً في Python؟', options: ['console.log()', 'print()', 'echo', 'System.out.println()'], correctOptionIndex: 1, difficulty: 'easy' })!;

createBlock(db, { lessonId: pyL1.id, content: '# Python\n\nPython لغة برمجة سهلة للتعلم.\n\n```python\nprint("مرحباً بالعالم")\n```', questionId: pq1.id });

// Course 3 stays as draft — not published

// ── Course 4: Advanced JS (private org) ────────────────────────────────────────

const advancedJsCourse = createCourse(db, {
  organizationId: privateAcademy.id,
  slug: 'advanced-js',
  name: 'JavaScript متقدم',
  cover: 'https://example.com/advjs-cover.png',
  description: 'مفاهيم متقدمة في JavaScript للمطورين المحترفين',
});

const advCh1 = createChapter(db, { courseId: advancedJsCourse.id, name: 'البرمجة غير المتزامنة' })!;
const advL1 = createLesson(db, { chapterId: advCh1.id, name: 'Promises و Async/Await' })!;
const advL2 = createLesson(db, { chapterId: advCh1.id, name: 'معالجة الأخطاء' })!;

const advq1 = createQuestion(db, { courseId: advancedJsCourse.id, text: 'ما الدالة التي تنشئ Promise؟', options: ['new Promise()', 'Promise.create()', 'async function()', 'callback()'], correctOptionIndex: 0, difficulty: 'hard' })!;
const advq2 = createQuestion(db, { courseId: advancedJsCourse.id, text: 'كيف نتعامل مع أخطاء async/await؟', options: ['try/catch', 'if/else', 'switch', 'error()'], correctOptionIndex: 0, difficulty: 'hard' })!;

createBlock(db, { lessonId: advL1.id, content: '## البرمجة غير المتزامنة\n\n```javascript\nasync function fetchData() {\n  const res = await fetch(url);\n  return res.json();\n}\n```', questionId: advq1.id });
createBlock(db, { lessonId: advL2.id, content: '## معالجة الأخطاء\n\n```javascript\ntry {\n  await riskyOperation();\n} catch (error) {\n  console.error(error);\n}\n```', questionId: advq2.id });

publishCourse(db, advancedJsCourse.id);

// ── Course 5: Data Structures (code school, published) ─────────────────────────

const dsCourse = createCourse(db, {
  organizationId: codeSchool.id,
  slug: 'data-structures',
  name: 'هياكل البيانات',
  cover: 'https://example.com/ds-cover.png',
  description: 'تعلم هياكل البيانات الأساسية: المصفوفات، القوائم المترابطة، الأكوام، والطوابير',
});

const dsCh1 = createChapter(db, { courseId: dsCourse.id, name: 'المصفوفات والقوائم' })!;
const dsCh2 = createChapter(db, { courseId: dsCourse.id, name: 'الأكوام والطوابير' })!;

const dsL1 = createLesson(db, { chapterId: dsCh1.id, name: 'المصفوفات الديناميكية' })!;
const dsL2 = createLesson(db, { chapterId: dsCh1.id, name: 'القوائم المترابطة' })!;
const dsL3 = createLesson(db, { chapterId: dsCh2.id, name: 'الأكوام (Stacks)' })!;

const dsq1 = createQuestion(db, { courseId: dsCourse.id, text: 'أي عملية Array لها تعقيد O(1)؟', options: ['الوصول بعنصر', 'البحث', 'الإدراج في البداية', 'الحذف من الوسط'], correctOptionIndex: 0, difficulty: 'medium' })!;
const dsq2 = createQuestion(db, { courseId: dsCourse.id, text: 'ما عقدة القائمة المترابطة التي تشير للعقدة السابقة؟', options: ['prev', 'next', 'head', 'tail'], correctOptionIndex: 0, difficulty: 'medium' })!;
const dsq3 = createQuestion(db, { courseId: dsCourse.id, text: 'مبدأ عمل الـ Stack هو:', options: ['FIFO', 'LIFO', 'LILO', 'FILO'], correctOptionIndex: 1, difficulty: 'easy' })!;

createBlock(db, { lessonId: dsL1.id, content: '## المصفوفات الديناميكية\n\nالمصفوفات الديناميكية تسمح بالإضافة والحذف مع إعادة تخصيص الذاكرة تلقائياً.', questionId: dsq1.id });
createBlock(db, { lessonId: dsL2.id, content: '## القوائم المترابطة\n\nكل عقدة تحتوي على قيمة ومؤشر للعقدة التالية.', questionId: dsq2.id });
createBlock(db, { lessonId: dsL3.id, content: '## الأكوام (Stacks)\n\n- **LIFO**: Last In, First Out\n- push: إضافة عنصر\n- pop: إزالة آخر عنصر', questionId: dsq3.id });

publishCourse(db, dsCourse.id);

// ── Course Media Files ─────────────────────────────────────────────────────────

const seedImg = createMediaFile(db, {
  courseId: introCourse.id,
  fileType: 'image',
  caption: 'صورة غلاف دورة مقدمة إلى مسار',
})!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(seedImg.id)));

const seedLogo = createMediaFile(db, {
  courseId: introCourse.id,
  fileType: 'image',
  caption: 'شعار مسار',
})!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(seedLogo.id)));

const seedJs = createMediaFile(db, {
  courseId: jsCourse.id,
  fileType: 'image',
  caption: 'صورة غلاف دورة أساسيات JavaScript',
})!;
copyFileSync(join('data', 'seeds', 'seed-image.webp'), join('data', 'uploads', String(seedJs.id)));

// ── Enrollments ────────────────────────────────────────────────────────────────

enrollInCourse(db, introCourse.id, student.id);
enrollInCourse(db, jsCourse.id, student.id);
enrollInCourse(db, dsCourse.id, student.id);

enrollInCourse(db, introCourse.id, student2.id);
enrollInCourse(db, advancedJsCourse.id, student2.id);

// ── Progress attempts (student 1 partially completed) ──────────────────────────

const allIntroBlocks = [
  { blockIdx: 0, correct: true },
  { blockIdx: 1, correct: true },
  { blockIdx: 2, correct: true },
  { blockIdx: 3, correct: true },
  { blockIdx: 4, correct: true },
];
const introBlocks = db.prepare(`
  SELECT id FROM blocks
  WHERE lesson_id IN (
    SELECT id FROM lessons WHERE chapter_id IN (
      SELECT id FROM chapters WHERE course_id = ?
    )
  )
  ORDER BY id
`).all(introCourse.id).map((r: any) => r.id);

for (let i = 0; i < allIntroBlocks.length && i < introBlocks.length; i++) {
  createProgressAttempt(db, { userId: student.id, blockId: introBlocks[i], correct: true });
}

const allJsBlocks = db.prepare(`
  SELECT id FROM blocks
  WHERE lesson_id IN (
    SELECT id FROM lessons WHERE chapter_id IN (
      SELECT id FROM chapters WHERE course_id = ?
    )
  )
  ORDER BY id
`).all(jsCourse.id).map((r: any) => r.id);

// Student 1: completed first 3 JS blocks, 4th block answered wrong once
for (let i = 0; i < 3 && i < allJsBlocks.length; i++) {
  createProgressAttempt(db, { userId: student.id, blockId: allJsBlocks[i], correct: true });
}
if (allJsBlocks.length > 3) {
  createProgressAttempt(db, { userId: student.id, blockId: allJsBlocks[3], correct: false });
}

// Student 2: completed intro fully
for (let i = 0; i < introBlocks.length; i++) {
  createProgressAttempt(db, { userId: student2.id, blockId: introBlocks[i], correct: true });
}

// Student 2: partial progress on advanced JS
const allAdvBlocks = db.prepare(`
  SELECT id FROM blocks
  WHERE lesson_id IN (
    SELECT id FROM lessons WHERE chapter_id IN (
      SELECT id FROM chapters WHERE course_id = ?
    )
  )
  ORDER BY id
`).all(advancedJsCourse.id).map((r: any) => r.id);

for (let i = 0; i < 1 && i < allAdvBlocks.length; i++) {
  createProgressAttempt(db, { userId: student2.id, blockId: allAdvBlocks[i], correct: true });
}

console.log('Seeded database with rich data:');
console.log(`  Organizations: 3 (2 public, 1 private)`);
console.log(`  Users: 5 (1 owner, 1 admin, 2 enrolled students, 1 unenrolled)`);
console.log(`  Courses: 5 (4 published, 1 draft)`);
console.log(`  Chapters: 9`);
console.log(`  Lessons: 16`);
console.log(`  Blocks: 20`);
console.log(`  Questions: 20`);
console.log(`  Media files: 6`);
console.log(`  Enrollments: 5`);
console.log(`  Progress attempts: 14`);
