'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const {
  CURRICULUM_META,
  SEMESTERS,
  ELECTIVE_RULES,
  COURSES,
} = require('../src/main/curriculum-data');
const { createAcademicStore } = require('../src/main/academic-store');
const {
  VALID_CONTENT_CATEGORIES,
  stripMoodleNoise,
  classifyItemCategoryLocal,
  extractPdfTextSnippet,
  extractMoodleHtmlSnippet,
  deepInspectCourseItems,
  classifyCourseFilesWithAi,
  normalizeCourseMaterialsPayload,
  createCourseMaterialsStore,
} = require('../src/main/lms-course-parser');

const ROOT = path.join(__dirname, '..');

function loadPlannerWindowSandbox() {
  const code = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');
  const sandbox = {
    window: {},
    document: { getElementById: () => null, querySelectorAll: () => [] },
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window;
}

test('v6.1.0: Credit reconciliation preserves active LMS/Timetable in_progress courses on StInfo sync, excludes PE/MI/SA/SK, and caps electives', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v61-credits-'));
  try {
    const store = createAcademicStore(tmpDir);

    // 1. Sync LMS active courses + Timetable
    store.mergeSyncedData('lms', {
      lmsCourses: [
        { courseCode: 'EE3201', name: 'Cơ sở thiết kế vi mạch', semester: 'HK252' },
        { courseCode: 'EE3203', name: 'Kiến trúc máy tính', semester: 'HK252' },
      ],
    });
    store.mergeSyncedData('stinfo', {
      replaceStaleTranscript: true,
      courses: [
        { code: 'LA1003', name: 'Anh văn 1', credits: 2, status: 'completed', semesterTaken: 'HK241' },
        { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed', semesterTaken: 'HK241' },
        { code: 'PE1009', name: 'Bóng đá 1', credits: 0, status: 'completed', semesterTaken: 'HK241' },
        { code: 'SA1001', name: 'Hoạt động SV', credits: 0, status: 'completed', semesterTaken: 'HK241' },
        { code: 'IM1023', name: 'QLSX', credits: 3, status: 'completed', semesterTaken: 'HK242' },
        { code: 'IM1025', name: 'QLDA', credits: 3, status: 'completed', semesterTaken: 'HK242' },
      ],
      timetable: [
        { courseCode: 'EE3205', courseName: 'Mạch điện tử nâng cao', day: 2, startPeriod: 1, endPeriod: 3 },
      ],
    });

    const summary = store.computeProgressSummary();
    // LA1003 (2) + MT1003 (4) + IM1023 (3 in B) + IM1025 (3 overflow to FREE) = 12 TC
    assert.equal(summary.completedCredits, 12);
    // EE3201 (3) + EE3203 (3) + EE3205 (3) = 9 TC (preserved despite replaceStaleTranscript!)
    assert.equal(summary.inProgressCredits, 9);
    assert.ok(summary.countedInProgressCourses.some((c) => c.code === 'EE3201'));
    assert.ok(summary.countedInProgressCourses.some((c) => c.code === 'EE3205'));
    assert.ok(!summary.countedCompletedCourses.some((c) => c.code === 'PE1009'));
    assert.ok(!summary.countedCompletedCourses.some((c) => c.code === 'SA1001'));

    // Also verify renderer buildRoadmapPathModel matches academic-store credit totals
    const win = loadPlannerWindowSandbox();
    const state = store.getState();
    const model = win.buildRoadmapPathModel({
      curriculum: { meta: CURRICULUM_META, semesters: SEMESTERS, electiveRules: ELECTIVE_RULES, courses: COURSES },
      state,
    });
    assert.equal(model.totalCompletedCredits, 12);
    assert.equal(model.totalInProgressCredits, 9);
    assert.equal(model.nodesByCode.EE3201.nodeState, 'in_progress');
    assert.equal(model.nodesByCode.EE3205.nodeState, 'in_progress');
    assert.equal(model.nodesByCode.SA1001, undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6.1.0: buildRoadmapMindmapModel builds 6 Domain Branches, topological depth columns, and TQ/SHT/KN Bezier SVG edges', () => {
  const win = loadPlannerWindowSandbox();
  assert.equal(typeof win.buildRoadmapMindmapModel, 'function');
  assert.equal(typeof win.buildMindmapBezierSvgPath, 'function');

  const mm = win.buildRoadmapMindmapModel({
    curriculum: { meta: CURRICULUM_META, semesters: SEMESTERS, electiveRules: ELECTIVE_RULES, courses: COURSES },
    state: {
      courses: {
        LA1003: { code: 'LA1003', status: 'completed' },
        EE1009: { code: 'EE1009', status: 'in_progress' },
      },
    },
  });

  // 6 Domain Branches (NOT HK1..HK8)
  assert.equal(mm.lanes.length, 6);
  const laneIds = mm.lanes.map((l) => l.id);
  assert.deepEqual(Array.from(laneIds), ['foundation', 'core_ee', 'digital_ic', 'capstone', 'electives', 'politics']);

  // Edges cover all 3 relationship types (TQ, SHT, KN) with cubic Bezier paths
  const edgeTypes = new Set(mm.edges.map((e) => e.type));
  assert.ok(edgeTypes.has('TQ'));
  assert.ok(edgeTypes.has('SHT'));
  assert.ok(edgeTypes.has('KN'));
  assert.ok(mm.edges.every((e) => e.d.startsWith('M ') && e.d.includes(' C ')));

  // Topological left->right ordering: LA1003.x < LA1005.x < LA1007.x < LA1009.x
  assert.ok(mm.mindmapNodes.LA1003.x < mm.mindmapNodes.LA1005.x);
  assert.ok(mm.mindmapNodes.LA1005.x < mm.mindmapNodes.LA1007.x);
  assert.ok(mm.mindmapNodes.LA1007.x < mm.mindmapNodes.LA1009.x);

  // traceRoadmapDependencyChain supports optional includeKN: true
  const withKn = win.traceRoadmapDependencyChain('MT1003', mm.graph, { includeKN: true });
  assert.ok(withKn.edges.some((e) => e.from === 'MT1003' && e.to === 'MT1005' && e.type === 'KN'));
});

test('v6.1.0: Board View removes AI tối ưu and provides fixed side-by-side CTĐT mẫu vs Tự kéo-thả with Credits Audit Panel', () => {
  const plannerSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');

  // Removed AI tối ưu UI clutter
  assert.ok(!plannerSrc.includes('data-mode="ai"'));
  assert.ok(!plannerSrc.includes('id="btn-gen-roadmap"'));

  // Added Credits Audit Panel + Side-by-Side CTĐT reference column + Mindmap controls
  assert.ok(plannerSrc.includes('id="btn-roadmap-credit-audit"'));
  assert.ok(plannerSrc.includes('id="roadmap-credit-audit-panel"'));
  assert.ok(plannerSrc.includes('id="btn-board-compare-ctdt"'));
  assert.ok(plannerSrc.includes('id="roadmap-ctdt-reference-col"'));
  assert.ok(plannerSrc.includes('id="roadmap-manual-board-col"'));
  assert.ok(plannerSrc.includes('id="roadmap-mindmap-viewport"'));
  assert.ok(plannerSrc.includes('data-mm-edge="showKN"'));
});

test('v6.1.0: Compact Titlebar consolidates tools into #toolbox-popover while preserving all legacy control IDs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  const headerMatch = html.match(/<header class="titlebar">[\s\S]*?<\/header>/);
  assert.ok(headerMatch, 'Expected <header class="titlebar">');
  const titlebarHtml = headerMatch[0];

  // Titlebar keeps compact Toolbox trigger + live mini pills (no clutter)
  assert.ok(titlebarHtml.includes('id="btn-toolbox-toggle"'));
  assert.ok(titlebarHtml.includes('id="toolbox-live-pomo"'));
  assert.ok(titlebarHtml.includes('id="toolbox-live-music"'));
  assert.ok(titlebarHtml.includes('id="toolbox-badge-dot"'));
  assert.ok(!titlebarHtml.includes('id="mini-music-seek"'), 'Seek slider should be inside toolbox popover, not titlebar');
  assert.ok(!titlebarHtml.includes('id="btn-pomo-reset"'), 'Pomodoro reset should be inside toolbox popover, not titlebar');

  // All legacy IDs preserved inside #toolbox-popover
  const popoverMatch = html.match(/<div class="toolbox-popover[\s\S]*?<!-- Downloads Manager Popover -->/);
  assert.ok(popoverMatch, 'Expected #toolbox-popover in index.html');
  const popHtml = popoverMatch[0];
  for (const id of [
    'btn-pomo-toggle',
    'pomo-label',
    'btn-pomo-reset',
    'music-bar-controls',
    'btn-music-toggle',
    'mini-music-seek',
    'btn-flashcards-open',
    'flashcards-due-badge',
    'btn-split-toggle',
    'btn-downloads',
    'downloads-dot',
    'btn-toolbox-calc',
    'btn-external',
  ]) {
    assert.ok(popHtml.includes(`id="${id}"`), `Expected legacy/toolbox ID "${id}" inside #toolbox-popover`);
  }
});

test('v6.1.0: Deep LMS Per-File Reader strips Moodle noise, extracts PDF/HTML snippets, classifies 5 categories via AI/offline, and supports manual override', async () => {
  // 1. Moodle noise stripping
  assert.equal(stripMoodleNoise('Collapse all General'), 'General');
  assert.equal(stripMoodleNoise('Bài giảng Chương 1 File'), 'Bài giảng Chương 1');
  assert.equal(stripMoodleNoise('Expand all'), '');

  // 2. Pure Node FlateDecode PDF text snippet extractor
  const rawPdfOps = Buffer.from('BT /F1 12 Tf (Chapter 2 CMOS Inverter Theory) Tj [(Logic ) -20 (Gates)] TJ ET', 'latin1');
  const compressed = zlib.deflateSync(rawPdfOps);
  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const pdfText = extractPdfTextSnippet(fakePdf);
  assert.ok(pdfText.includes('Chapter 2 CMOS Inverter Theory'));
  assert.ok(pdfText.includes('Logic Gates'));

  // 3. Moodle HTML extractor + 1-hop pluginfile link resolution
  const htmlRes = extractMoodleHtmlSnippet(
    '<main><p>Đề cương học phần Thiết kế Vi mạch</p><a href="/pluginfile.php/123/mod_resource/content/1/ch2.pdf">Tải slide</a></main>',
    'https://lms.hcmut.edu.vn/mod/resource/view.php?id=99'
  );
  assert.ok(htmlRes.snippet.includes('Thiết kế Vi mạch'));
  assert.equal(htmlRes.embeddedFileUrl, 'https://lms.hcmut.edu.vn/pluginfile.php/123/mod_resource/content/1/ch2.pdf');

  // 4. Local smart 5-category classification
  assert.equal(classifyItemCategoryLocal({ title: 'Slide Chương 1 - Giới thiệu VLSI', type: 'pdf' }), 'theory');
  assert.equal(classifyItemCategoryLocal({ title: 'Lab 2 - Mô phỏng Cadence Virtuoso', type: 'assignment' }), 'exercises');
  assert.equal(classifyItemCategoryLocal({ title: 'Video bài giảng tuần 3', url: 'https://youtu.be/abc123' }), 'reference');
  assert.equal(classifyItemCategoryLocal({ title: 'Bảng điểm quá trình & Giữa kỳ', type: 'pdf' }), 'grades');
  assert.equal(classifyItemCategoryLocal({ title: 'Thông báo nghỉ lễ & Link Zalo lớp', type: 'notice' }), 'notices');

  // 5. End-to-end deepInspectCourseItems + classifyCourseFilesWithAi + store manual override
  const normalized = normalizeCourseMaterialsPayload({
    pageUrl: 'https://lms.hcmut.edu.vn/course/view.php?id=555',
    courseHeader: 'EE3201 — Cơ sở Thiết kế Vi mạch Collapse all',
    rawSections: [
      {
        title: 'General Collapse all',
        items: [
          { title: 'Collapse all', url: '' },
          { title: 'Slide Chương 2 File', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=101', modType: 'resource' },
          { title: 'Bảng điểm GK', url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=102', modType: 'resource' },
        ],
      },
    ],
  });
  // Junk "Collapse all" item stripped cleanly
  assert.equal(normalized.chapters[0].items.length, 2);
  assert.ok(!normalized.courseName.includes('Collapse all'));

  const mockSessionFetch = async (url) => {
    if (url.includes('id=101')) {
      return {
        ok: true,
        url,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/pdf' : String(fakePdf.length)) },
        arrayBuffer: async () => fakePdf,
      };
    }
    const gradeText = Buffer.from('MSSV 2410001 2410002 2410003 Bảng điểm giữa kỳ tổng kết môn EE3201', 'utf8');
    return {
      ok: true,
      url,
      headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/plain' : String(gradeText.length)) },
      arrayBuffer: async () => gradeText,
    };
  };

  const progressHits = [];
  const inspected = await deepInspectCourseItems({
    items: normalized.chapters[0].items,
    fetchWithSession: mockSessionFetch,
    onProgress: (p) => progressHits.push(p),
  });
  assert.equal(inspected.length, 2);
  assert.equal(inspected[0].inspected, true);
  assert.ok(inspected[0].snippet.includes('CMOS Inverter'));
  assert.ok(progressHits.length >= 2);

  // Mock Gemini AI response classifying both items
  const mockGeminiFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  items: [
                    { id: 0, category: 'theory', chapterTag: 'Chương 2', summary: 'Slide lý thuyết cổng đảo CMOS và logic.' },
                    { id: 1, category: 'grades', chapterTag: 'Giữa kỳ', summary: 'Bảng điểm thi giữa kỳ môn EE3201.' },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  });

  const clsRes = await classifyCourseFilesWithAi({
    apiKey: 'AIzaTestKey123',
    courseData: normalized,
    fetchWithSession: mockSessionFetch,
    fetchImpl: mockGeminiFetch,
  });
  assert.equal(clsRes.ok, true);
  assert.equal(clsRes.usedAi, true);
  assert.equal(clsRes.inspectedCount, 2);
  assert.equal(clsRes.course.chapters[0].items[0].category, 'theory');
  assert.equal(clsRes.course.chapters[0].items[0].chapterTag, 'Chương 2');
  assert.equal(clsRes.course.chapters[0].items[1].category, 'grades');

  // Persist & test manual user category override
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v61-ch-'));
  try {
    const chStore = createCourseMaterialsStore(tmpDir);
    chStore.upsertCourse(clsRes.course);
    const moved = chStore.updateItemCategory('EE3201', {
      url: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=101',
      category: 'reference',
    });
    assert.equal(moved.course.chapters[0].items[0].category, 'reference');
    assert.equal(VALID_CONTENT_CATEGORIES.length, 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6.1.0: Liquid Glass motion system includes flying tab pill indicator, directional slides, smooth grid accordions, 3-theme parity & reduced motion', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/renderer/styles.css'), 'utf8');
  const plannerJs = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');

  assert.ok(html.includes('id="planner-tab-indicator"'));
  assert.ok(plannerJs.includes('updateTabIndicator'));
  assert.ok(css.includes('@keyframes tabSlideFromRight'));
  assert.ok(css.includes('@keyframes tabSlideFromLeft'));
  assert.ok(css.includes('.ch-acc-collapse'));
  assert.ok(css.includes('grid-template-rows: 1fr'));
  assert.ok(css.includes('html[data-theme="light"] .toolbox-popover'));
  assert.ok(css.includes('html[data-theme="original"] .roadmap-mindmap-viewport'));
  assert.ok(css.includes('.planner-tab-indicator'));
});
