const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const { createAcademicStore } = require('../src/main/academic-store');
const {
  CURRICULUM_META,
  SEMESTERS,
  ELECTIVE_RULES,
  COURSES,
} = require('../src/main/curriculum-data');
const {
  parseLmsCourseHtmlPage,
  normalizeCourseMaterialsPayload,
  discoverCurrentSemesterLmsCourses,
  scanAllCurrentLmsCourses,
  createCourseMaterialsStore,
} = require('../src/main/lms-course-parser');

function getCurriculumPayload() {
  return {
    meta: CURRICULUM_META,
    semesters: SEMESTERS,
    electiveRules: ELECTIVE_RULES,
    courses: COURSES,
  };
}

function loadStudyPlannerPureExports() {
  const code = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');
  const sandbox = { window: {}, console, Math, Date, Set, Map, Array, Object, Number, String, Boolean };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window;
}

test('v6.2.0: Credit overrides (targetCredits, ±adjustment, manual total, reset) & per-course manual credits persist and match renderer model', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v62-credits-'));
  try {
    const store = createAcademicStore(tmpDir);
    store.updateCourseStatus('MT1003', { status: 'completed' }); // 4 TC
    store.updateCourseStatus('PH1003', { status: 'completed' }); // 4 TC
    // Manual per-course credit edit on catalog course (4 -> 5 TC)
    store.updateCourseStatus('PH1003', { credits: 5 });

    let progress = store.computeProgressSummary();
    assert.equal(progress.autoCompletedCredits, 9, 'per-course manual credit override should apply (4 + 5 = 9 TC)');
    assert.equal(progress.completedCredits, 9);
    assert.equal(progress.totalRequired, 132);

    // Apply ± adjustment & custom graduation target (140 TC)
    store.updateCreditOverrides({ targetCredits: 140, completedAdjustment: 6, manualCompletedCredits: null });
    progress = store.computeProgressSummary();
    assert.equal(progress.totalRequired, 140);
    assert.equal(progress.autoCompletedCredits, 9);
    assert.equal(progress.completedCredits, 15);
    assert.equal(progress.remainingCredits, 125);

    // Verify renderer buildRoadmapPathModel computes identical numbers
    const sp = loadStudyPlannerPureExports();
    const cur = getCurriculumPayload();
    const modelAdj = sp.buildRoadmapPathModel({ curriculum: cur, state: store.getState() });
    assert.equal(modelAdj.totalRequiredCredits, 140);
    assert.equal(modelAdj.autoCompletedCredits, 9);
    assert.equal(modelAdj.totalCompletedCredits, 15);

    // Apply direct manual total override (e.g. 68 TC)
    store.updateCreditOverrides({ manualCompletedCredits: 68 });
    progress = store.computeProgressSummary();
    assert.equal(progress.completedCredits, 68);
    const modelManual = sp.buildRoadmapPathModel({ curriculum: cur, state: store.getState() });
    assert.equal(modelManual.totalCompletedCredits, 68);

    // Reload from disk & verify persistence, then reset
    const storeReload = createAcademicStore(tmpDir);
    assert.equal(storeReload.computeProgressSummary().completedCredits, 68);
    assert.equal(storeReload.computeProgressSummary().totalRequired, 140);

    storeReload.updateCreditOverrides({ reset: true });
    const afterReset = storeReload.computeProgressSummary();
    assert.equal(afterReset.totalRequired, 132);
    assert.equal(afterReset.completedCredits, 9);
    assert.equal(afterReset.creditOverrides.manualCompletedCredits, null);
    assert.equal(afterReset.creditOverrides.completedAdjustment, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6.2.0: Mindmap syncs upcoming semesters 2-way with Board personalizedPlan while keeping completed courses unchanged', () => {
  const sp = loadStudyPlannerPureExports();
  const cur = getCurriculumPayload();
  const state = {
    courses: {
      MT1003: { code: 'MT1003', status: 'completed', credits: 4 },
      MT1005: { code: 'MT1005', status: 'in_progress', credits: 4 },
    },
  };
  const personalizedPlan = {
    semesters: [
      {
        semester: 'HK261',
        isSummer: false,
        totalCredits: 15,
        courseDetails: [
          { code: 'MT1003' }, // already completed -> must NOT get plannedSemester badge
          { code: 'EE1007' }, // upcoming -> gets 📌 HK261
        ],
      },
      {
        semester: 'HK263',
        isSummer: true,
        totalCredits: 6,
        courseDetails: [{ code: 'EE2033' }], // summer -> gets ☀️ HK263
      },
    ],
  };

  const mm = sp.buildRoadmapMindmapModel({ curriculum: cur, state, personalizedPlan });
  assert.equal(mm.plannedSemesters.length, 2);
  assert.equal(mm.plannedSemesters[0].id, 'HK261');
  assert.equal(mm.plannedSemesters[1].isSummer, true);

  assert.equal(mm.mindmapNodes.MT1003.nodeState, 'completed');
  assert.equal(mm.mindmapNodes.MT1003.plannedSemester, '', 'completed course must remain unchanged without plannedSemester');

  assert.equal(mm.mindmapNodes.EE1007.plannedSemester, 'HK261');
  assert.equal(mm.mindmapNodes.EE1007.isPlannedSummer, false);

  assert.equal(mm.mindmapNodes.EE2033.plannedSemester, 'HK263');
  assert.equal(mm.mindmapNodes.EE2033.isPlannedSummer, true);
});

test('v6.2.0: Mindmap hover-only edges default & Windows Electron 35 GPU zoom black-box fix invariants hold', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/renderer/styles.css'), 'utf8');
  const spJs = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');

  // 1. Hover-only edges by default (showAllEdges: false + .mm-edge { opacity: 0 })
  assert.match(spJs, /showAllEdges:\s*false/);
  const mmEdgeBlock = css.match(/\.mm-edge\s*\{[^}]+\}/);
  assert.ok(mmEdgeBlock, '.mm-edge rule exists');
  assert.match(mmEdgeBlock[0], /opacity:\s*0\s*;/, '.mm-edge must default to opacity: 0');
  assert.match(css, /\.mindmap-edges-svg\.show-all-edges\s+\.mm-edge\s*\{[^}]*opacity:\s*0\.4/);
  assert.match(css, /\.mm-edge\.edge-active\s*\{[^}]*opacity:\s*1\s*!important/);

  // 2. Windows GPU black-box fix: NO backdrop-filter on mindmap nodes, audit panel, sticky header, CTĐT column; NO will-change: transform on mindmap canvas
  const canvasRule = css.match(/\.roadmap-mindmap-canvas\s*\{[^}]+\}/);
  assert.ok(canvasRule, '.roadmap-mindmap-canvas exists');
  assert.doesNotMatch(canvasRule[0], /will-change\s*:\s*transform/i, 'canvas must not force oversized D3D11 will-change texture');

  const nodeRule = css.match(/\.roadmap-map-node\.mindmap-node\s*\{[^}]+\}/);
  assert.ok(nodeRule);
  assert.doesNotMatch(nodeRule[0], /backdrop-filter/i, 'mindmap nodes must not use backdrop-filter inside scaled canvas');

  const auditRule = css.match(/\.roadmap-credit-audit-panel\s*\{[^}]+\}/);
  assert.ok(auditRule);
  assert.doesNotMatch(auditRule[0], /backdrop-filter/i, 'credit audit panel must not use backdrop-filter');

  const stickyRule = css.match(/\.roadmap-sticky-header\s*\{[^}]+\}/);
  assert.ok(stickyRule);
  assert.doesNotMatch(stickyRule[0], /backdrop-filter/i, 'roadmap sticky header must not use backdrop-filter');

  // 3. Mindmap canvas uses GPU-safe 2D translate()+scale() (no translate3d on zoom canvas) and clears tab-slide on animationend
  assert.match(spJs, /canvas\.style\.transform\s*=\s*`translate\(\$\{Math\.round\(mm\.panX\)\}px,\s*\$\{Math\.round\(mm\.panY\)\}px\)\s*scale\(\$\{mm\.zoom\.toFixed\(3\)\}\)`/);
  assert.match(spJs, /animationend/);
});

test('v6.2.0: 1-click Batch BK-LMS discovers current-semester courses via Moodle 4 AJAX, reads & saves live, detects SSO login, and supports AbortSignal cancel', async () => {
  const sampleCourseHtml = (code, title, resTitle) => `
    <html><head><title>Course: ${code} - ${title}</title></head><body>
      <h1>${code} - ${title}</h1>
      <li class="section course-section">
        <h3 class="sectionname">Tuần 1: Mở đầu</h3>
        <li class="activity modtype_resource">
          <a href="https://lms.hcmut.edu.vn/mod/resource/view.php?id=901"><span class="instancename">${resTitle}</span></a>
        </li>
        <li class="activity modtype_assign">
          <a href="https://lms.hcmut.edu.vn/mod/assign/view.php?id=902"><span class="instancename">Bài tập 1</span></a>
          <div>Hạn nộp: 20/05/2027</div>
        </li>
      </li>
    </body></html>
  `;

  // Unit check parseLmsCourseHtmlPage + normalizeCourseMaterialsPayload directly
  const rawParsed = parseLmsCourseHtmlPage(
    sampleCourseHtml('EE2001', 'Mạch điện 1', 'Slide Chương 1 - Định luật Kirchhoff'),
    'https://lms.hcmut.edu.vn/course/view.php?id=101'
  );
  assert.equal(rawParsed.ok, true);
  assert.equal(rawParsed.rawSections.length, 1);
  assert.equal(rawParsed.rawSections[0].items.length, 2);

  const normalized = normalizeCourseMaterialsPayload(rawParsed);
  assert.equal(normalized.courseCode, 'EE2001');
  assert.equal(normalized.chapters.length, 1);
  assert.equal(normalized.chapters[0].items.length, 2);

  const makeFetchRes = (bodyStr, url, contentType = 'text/html') => {
    const buf = Buffer.from(bodyStr, 'utf8');
    return {
      ok: true,
      status: 200,
      url,
      headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? contentType : null) },
      text: async () => bodyStr,
      json: async () => JSON.parse(bodyStr),
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    };
  };

  // Check SSO login detection
  const loginRes = await discoverCurrentSemesterLmsCourses({
    fetchWithSession: async () =>
      makeFetchRes('<form id="fm1" action="/cas/login"></form>', 'https://sso.hcmut.edu.vn/cas/login'),
  });
  assert.equal(loginRes.ok, false);
  assert.equal(loginRes.needsLogin, true);

  // Check full Moodle 4 AJAX discovery + sequential batch scan + live save
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-v62-batch-'));
  try {
    const materialsStore = createCourseMaterialsStore(tmpDir);
    const mockFetch = async (url) => {
      if (url.includes('/my/courses.php')) {
        return makeFetchRes('<html><script>M.cfg = {"sesskey":"abc123xyz"};</script></html>', url);
      }
      if (url.includes('/lib/ajax/service.php')) {
        return makeFetchRes(
          JSON.stringify([
            {
              error: false,
              data: {
                courses: [
                  { id: 101, fullname: 'Mạch điện 1 (EE2001)_L01', shortname: 'EE2001_L01', viewurl: 'https://lms.hcmut.edu.vn/course/view.php?id=101' },
                  { id: 102, fullname: 'Kỹ thuật số (EE2039)_L02', shortname: 'EE2039_L02', viewurl: 'https://lms.hcmut.edu.vn/course/view.php?id=102' },
                ],
              },
            },
          ]),
          url,
          'application/json'
        );
      }
      if (url.includes('course/view.php?id=101')) {
        return makeFetchRes(sampleCourseHtml('EE2001', 'Mạch điện 1', 'Slide Bài giảng Chương 1'), url);
      }
      if (url.includes('course/view.php?id=102')) {
        return makeFetchRes(sampleCourseHtml('EE2039', 'Kỹ thuật số', 'Đề thi mẫu giữa kỳ'), url);
      }
      return makeFetchRes('<html><main><p>Nội dung bài giảng môn học Đại học Bách Khoa TP.HCM.</p></main></html>', url);
    };

    const savedEvents = [];
    const progressEvents = [];
    const result = await scanAllCurrentLmsCourses({
      fetchWithSession: mockFetch,
      apiKey: '',
      courseMaterialsStore: materialsStore,
      onProgress: (p) => progressEvents.push(p),
      onCourseSaved: (saved) => savedEvents.push(saved.course.courseCode),
    });

    assert.equal(result.ok, true);
    assert.equal(result.cancelled, false);
    assert.equal(result.totalCourses, 2);
    assert.equal(result.processedCount, 2);
    assert.deepEqual(savedEvents, ['EE2001', 'EE2039']);
    assert.ok(progressEvents.some((p) => p.batch && p.courseCode === 'EE2001'));
    assert.ok(materialsStore.getCourse('EE2001'));
    assert.ok(materialsStore.getCourse('EE2039'));

    // Test AbortSignal mid-batch cancellation after 1st course saves
    const controller = new AbortController();
    const cancelRes = await scanAllCurrentLmsCourses({
      fetchWithSession: mockFetch,
      apiKey: '',
      courseMaterialsStore: materialsStore,
      signal: controller.signal,
      onCourseSaved: () => controller.abort(),
    });
    assert.equal(cancelRes.ok, true);
    assert.equal(cancelRes.cancelled, true);
    assert.equal(cancelRes.processedCount, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v6.2.0: UI controls and Command Palette wiring exist for Mindmap sync, Credit Overrides, and 1-click Batch Course Hub', () => {
  const spJs = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');
  const rendererJs = fs.readFileSync(path.join(ROOT, 'src/renderer/renderer.js'), 'utf8');

  for (const id of [
    'btn-mm-toggle-all-edges',
    'roadmap-mindmap-sem-filter',
    'rm-drawer-plan-sem',
    'rm-drawer-credits-input',
    'rm-override-target-tc',
    'rm-override-mode',
    'rm-override-val',
    'btn-rm-save-credit-override',
    'rm-audit-add-course',
    'btn-ch-scan-all-current',
    'btn-ch-cancel-batch',
  ]) {
    assert.ok(spJs.includes(id), `Expected DOM ID #${id} in study-planner.js`);
  }

  assert.ok(rendererJs.includes('coursehub:scan-all-current'), 'Command Palette includes 1-click batch Course Hub action');
});
