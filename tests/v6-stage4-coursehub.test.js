const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const {
  classifyResourceType,
  buildLmsCourseScanScript,
  normalizeCourseMaterialsPayload,
  validateOrganizedCourseMaterials,
  organizeCourseWithAi,
  createCourseMaterialsStore,
} = require('../src/main/lms-course-parser');

const ROOT = path.join(__dirname, '..');

test('v6 Stage 4: buildLmsCourseScanScript injects shared lmsCoursePage selectors and compiles cleanly', () => {
  const script = buildLmsCourseScanScript({
    lmsCoursePage: {
      courseHeader: '.custom-course-h1',
      sectionContainer: '.custom-topic-box',
      activityItem: '.custom-activity-row',
    },
  });
  new vm.Script(script);
  assert.ok(script.includes('.custom-course-h1'));
  assert.ok(script.includes('.custom-topic-box'));
  assert.ok(script.includes('.custom-activity-row'));
});

test('v6 Stage 4: classifyResourceType & normalizeCourseMaterialsPayload extract chapters, deadlines, and scattered flag', () => {
  assert.equal(classifyResourceType({ url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=1', title: 'Slide Chuong 1.pdf' }), 'pdf');
  assert.equal(classifyResourceType({ url: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=2', title: 'Lab 1' }), 'assignment');
  assert.equal(classifyResourceType({ url: 'https://lms.hcmut.edu.vn/mod/quiz/view.php?id=3', title: 'Quiz 1' }), 'quiz');
  assert.equal(classifyResourceType({ url: 'https://lms.hcmut.edu.vn/mod/forum/view.php?id=4', title: 'Thông báo nghỉ học' }), 'notice');
  assert.equal(classifyResourceType({ url: 'https://lms.hcmut.edu.vn/mod/url/view.php?id=5', title: 'Video tham khảo' }), 'link');

  const raw = {
    pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=5555',
    pageTitle: 'Course: EE2033 - Giải tích mạch (HK252) | BK-LMS',
    courseHeader: 'EE2033 - Giải tích mạch',
    rawSections: [
      {
        title: 'General',
        summary: 'Tài liệu chung',
        items: [
          { title: 'Thông báo môn học', url: 'https://lms.hcmut.edu.vn/mod/forum/view.php?id=10', modType: 'forum', deadline: '' },
          { title: 'Slide Chương 1 - Định luật Kirchhoff', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=11', modType: 'resource', deadline: '' },
          { title: 'Bài tập 1', url: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=12', modType: 'assign', deadline: 'Due: 15/01/2027 23:59' },
          { title: 'Quiz 1', url: 'https://lms.hcmut.edu.vn/mod/quiz/view.php?id=13', modType: 'quiz', deadline: 'Hạn nộp: 20/01/2027' },
          // Duplicate item must be deduplicated
          { title: 'Quiz 1', url: 'https://lms.hcmut.edu.vn/mod/quiz/view.php?id=13', modType: 'quiz', deadline: 'Hạn nộp: 20/01/2027' },
        ],
      },
    ],
  };

  const norm = normalizeCourseMaterialsPayload(raw);
  assert.equal(norm.courseCode, 'EE2033');
  assert.equal(norm.courseName, 'EE2033 - Giải tích mạch');
  assert.equal(norm.chapters.length, 1);
  assert.equal(norm.chapters[0].items.length, 4);
  assert.equal(norm.isScattered, true);
  assert.equal(norm.chapters[0].items[2].type, 'assignment');
  assert.equal(norm.chapters[0].items[2].deadline, '15/01/2027 23:59');
});

test('v6 Stage 4: organizeCourseWithAi validates Gemini JSON, grounds URLs strictly, and persists to course-materials.json', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v6-s4-ch-'));
  try {
    const scanned = normalizeCourseMaterialsPayload({
      pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=7777',
      courseHeader: 'EE1009 - Kỹ thuật số',
      rawSections: [
        {
          title: 'General',
          items: [
            { title: 'Slide C1 Hệ đếm', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=101', modType: 'resource' },
            { title: 'Bài tập C1', url: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=102', modType: 'assign', deadline: '10/02/2027' },
            { title: 'Slide C2 Đại số Boole', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=103', modType: 'resource' },
          ],
        },
      ],
    });

    const mockAiPayload = {
      courseCode: 'EE1009',
      courseName: 'Kỹ thuật số',
      updatedAt: '2026-12-30T10:00:00.000Z',
      chapters: [
        {
          index: 1,
          title: 'Chương 1: Hệ đếm & Mã hóa',
          summary: 'Chuyển đổi nhị phân, thập lục phân và mã BCD.',
          items: [
            { title: 'Slide C1 Hệ đếm', type: 'pdf', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=101', deadline: '' },
            { title: 'Bài tập C1', type: 'assignment', url: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=102', deadline: '10/02/2027' },
          ],
        },
        {
          index: 2,
          title: 'Chương 2: Đại số Boole',
          summary: 'Cổng logic và tối giản bìa Karnaugh.',
          items: [
            // Hallucinated URL should be stripped by allowlist grounding
            { title: 'Slide C2 Đại số Boole', type: 'pdf', url: 'https://evil.example.com/fake.pdf', deadline: '' },
          ],
        },
      ],
    };

    const res = await organizeCourseWithAi({
      apiKey: 'AIzaTestKey',
      courseData: scanned,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(mockAiPayload) }] } }],
        }),
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.course.organizedByAi, true);
    assert.equal(res.course.chapters.length, 2);
    assert.equal(res.course.chapters[0].items[0].url, 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=101');
    assert.equal(res.course.chapters[1].items[0].url, '', 'Hallucinated URL must be stripped');

    // Invalid schema must throw
    assert.throws(() => validateOrganizedCourseMaterials({ courseCode: 'EE1009', chapters: [] }), /chapters/i);

    const store = createCourseMaterialsStore(tmpDir);
    store.upsertCourse(res.course);
    assert.equal(fs.existsSync(path.join(tmpDir, 'course-materials.json')), true);
    assert.equal(store.getCourse('ee1009').chapters.length, 2);
    store.deleteCourse('EE1009');
    assert.equal(store.getCourse('EE1009'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6 Stage 4: Course Hub tab, topbar scan button, and main IPCs are wired cleanly', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  assert.ok(html.includes('data-tab="coursehub"'));
  assert.ok(html.includes('id="btn-scan-lms-course"'));

  const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main/main.js'), 'utf8');
  for (const ch of [
    "ipcMain.handle('coursehub:get-all'",
    "ipcMain.handle('coursehub:scan-current'",
    "ipcMain.handle('coursehub:ai-organize'",
    "ipcMain.handle('coursehub:delete-course'",
    "ipcMain.handle('coursehub:open-url'",
  ]) {
    assert.ok(mainSrc.includes(ch), `main.js missing ${ch}`);
  }
});
