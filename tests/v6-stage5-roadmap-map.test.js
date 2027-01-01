'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const {
  CURRICULUM_META,
  SEMESTERS,
  ELECTIVE_RULES,
  COURSES,
} = require('../src/main/curriculum-data');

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

test('v6 Stage 5: buildRoadmapSCurveSvgPath generates smooth cubic Bezier S-curve SVG path', () => {
  const win = loadPlannerWindowSandbox();
  assert.equal(typeof win.buildRoadmapSCurveSvgPath, 'function');
  const d = win.buildRoadmapSCurveSvgPath(280, 56, 168, 164);
  assert.equal(d, 'M 280 56 C 280 110, 168 110, 168 164');
});

test('v6 Stage 5: buildRoadmapPathModel computes 8 semester units, 4 elective branches, 5 node states, SHT & LMS badges (excluding PE*/MI*)', () => {
  const win = loadPlannerWindowSandbox();
  assert.equal(typeof win.buildRoadmapPathModel, 'function');

  const curriculum = {
    meta: CURRICULUM_META,
    semesters: SEMESTERS,
    electiveRules: ELECTIVE_RULES,
    courses: COURSES,
  };

  const state = {
    courses: {
      LA1003: { code: 'LA1003', status: 'completed' }, // 2 TC, unlocks LA1005
      MT1003: { code: 'MT1003', status: 'completed' }, // 4 TC
      PH1003: { code: 'PH1003', status: 'failed' }, // 4 TC -> failed / retake
      EE1009: { code: 'EE1009', status: 'in_progress' }, // 3 TC in HK3
      PE1009: { code: 'PE1009', status: 'completed' }, // non-credit PE -> must be excluded
      MI1003: { code: 'MI1003', status: 'completed' }, // non-credit GDQP -> must be excluded
      CO2003: { code: 'CO2003', name: 'Cấu trúc dữ liệu & Giải thuật', credits: 3, status: 'completed' }, // custom free elective
    },
  };

  const courseMaterials = {
    EE1009: {
      courseCode: 'EE1009',
      chapters: [
        { index: 1, title: 'C1', items: [] },
        { index: 2, title: 'C2', items: [] },
        { index: 3, title: 'C3', items: [] },
        { index: 4, title: 'C4', items: [] },
      ],
    },
  };

  const model = win.buildRoadmapPathModel({ curriculum, state, courseMaterials });

  // Overall credits & structure
  assert.equal(model.totalRequiredCredits, 132);
  assert.equal(model.totalCompletedCredits, 2 + 4 + 3); // LA1003 (2) + MT1003 (4) + CO2003 (3) = 9 TC
  assert.equal(model.totalInProgressCredits, 3); // EE1009 (3)
  assert.equal(model.units.length, 8);
  assert.equal(model.electiveBranches.length, 4);

  // Non-credit PE/MI courses excluded from map
  assert.equal(model.nodesByCode.PE1009, undefined);
  assert.equal(model.nodesByCode.MI1003, undefined);

  // Compulsory credits across 8 units sum to 108 TC
  const compulsorySum = model.units.reduce((sum, u) => sum + u.totalCredits, 0);
  assert.equal(compulsorySum, 108);

  // Current semester unit tracks HK3 where EE1009 is in_progress
  assert.equal(model.currentUnitId, 'HK3');
  const hk1 = model.units.find((u) => u.id === 'HK1');
  const hk3 = model.units.find((u) => u.id === 'HK3');
  assert.equal(hk3.isCurrent, true);
  assert.equal(hk1.completedCredits, 6);

  // Solid S-Curve connector when leading node is completed
  const firstConnector = hk1.connectors[0];
  assert.ok(firstConnector && firstConnector.d.startsWith('M '));
  assert.equal(firstConnector.from, 'LA1003');
  assert.equal(firstConnector.solid, true);

  // 5 canonical node states
  assert.equal(model.nodesByCode.LA1003.nodeState, 'completed');
  assert.equal(model.nodesByCode.EE1009.nodeState, 'in_progress');
  assert.equal(model.nodesByCode.PH1003.nodeState, 'failed');
  assert.equal(model.nodesByCode.PH1003.isRetake, true);
  assert.equal(model.nodesByCode.LA1005.nodeState, 'unlocked'); // LA1003 completed -> unlocked
  assert.equal(model.nodesByCode.LA1007.nodeState, 'locked'); // LA1005 not completed -> locked
  assert.deepEqual(Array.from(model.nodesByCode.LA1007.blockedByTQ), ['LA1005']);

  // EE3201 requires TQ: EE1009 (which is only in_progress, not completed) -> locked
  assert.equal(model.nodesByCode.EE3201.nodeState, 'locked');
  assert.ok(model.nodesByCode.EE3201.blockedByTQ.includes('EE1009'));

  // Secondary badges: SHT prerequisite & LMS chapter count dot
  assert.ok(model.nodesByCode.EE2039.shtReqs.includes('EE1009'));
  assert.equal(model.nodesByCode.EE1009.lmsChapterCount, 4);

  // Custom / synced free elective merged into FREE branch
  const freeBranch = model.electiveBranches.find((b) => b.key === 'FREE');
  assert.ok(freeBranch);
  assert.equal(freeBranch.completedCredits, 3);
  assert.ok(freeBranch.nodes.some((n) => n.code === 'CO2003'));
});

test('v6 Stage 5: traceRoadmapDependencyChain walks upstream and downstream TQ/SHT chains cleanly', () => {
  const win = loadPlannerWindowSandbox();
  assert.equal(typeof win.traceRoadmapDependencyChain, 'function');

  const model = win.buildRoadmapPathModel({
    curriculum: {
      meta: CURRICULUM_META,
      semesters: SEMESTERS,
      electiveRules: ELECTIVE_RULES,
      courses: COURSES,
    },
    state: {},
  });

  // LA1007 should trace upstream to LA1005 -> LA1003 (TQ) and downstream to LA1009 (TQ)
  const laChain = win.traceRoadmapDependencyChain('LA1007', model.graph);
  assert.equal(laChain.originCode, 'LA1007');
  for (const code of ['LA1003', 'LA1005', 'LA1007', 'LA1009']) {
    assert.ok(laChain.relatedCodes.includes(code), `Expected ${code} in LA1007 chain`);
  }
  assert.ok(laChain.edges.some((e) => e.from === 'LA1005' && e.to === 'LA1007' && e.type === 'TQ'));
  assert.ok(laChain.edges.some((e) => e.from === 'LA1007' && e.to === 'LA1009' && e.type === 'TQ'));

  // EE1009 should trace downstream to EE2039 (SHT) and EE3201/EE3203/EE3117 (TQ)
  const eeChain = win.traceRoadmapDependencyChain('EE1009', model.graph);
  assert.ok(eeChain.edges.some((e) => e.from === 'EE1009' && e.to === 'EE2039' && e.type === 'SHT'));
  assert.ok(eeChain.edges.some((e) => e.from === 'EE1009' && e.to === 'EE3201' && e.type === 'TQ'));
  assert.ok(eeChain.edges.some((e) => e.from === 'EE1009' && e.to === 'EE3117' && e.type === 'TQ'));
});

test('v6 Stage 5: Roadmap UI wiring includes Sticky Header, Map/Board toggle, SVG chain overlay, Course Detail Drawer & cross-tool bridges', () => {
  const plannerSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/study-planner.js'), 'utf8');
  const toolsSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/study-tools.js'), 'utf8');
  const examSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/exam-studio.js'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/renderer.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/styles.css'), 'utf8');

  // Sticky Header, Map <-> Board switcher, Jump to Current Semester, Status Filter
  assert.ok(plannerSrc.includes('id="roadmap-sticky-header"'));
  assert.ok(plannerSrc.includes('data-rm-view="map"'));
  assert.ok(plannerSrc.includes('data-rm-view="board"'));
  assert.ok(plannerSrc.includes('id="btn-roadmap-jump-current"'));
  assert.ok(plannerSrc.includes('id="roadmap-status-filter"'));
  assert.ok(plannerSrc.includes('renderRoadmapPathView'));
  assert.ok(plannerSrc.includes('renderRoadmapBoardView'));

  // Hover SVG dependency overlay + Course Detail Drawer + quick actions
  assert.ok(plannerSrc.includes('id="roadmap-dep-overlay-svg"'));
  assert.ok(plannerSrc.includes('id="roadmap-detail-drawer"'));
  assert.ok(plannerSrc.includes('id="btn-rm-open-notes"'));
  assert.ok(plannerSrc.includes('id="btn-rm-open-exam"'));
  assert.ok(plannerSrc.includes('id="btn-rm-ask-ai"'));

  // Cross-module bridges & Command Palette actions
  assert.ok(toolsSrc.includes('openNotesForSubject'));
  assert.ok(examSrc.includes('openSubject'));
  assert.ok(rendererSrc.includes("id: 'planner:roadmap'"));
  assert.ok(rendererSrc.includes("id: 'planner:roadmap-board'"));

  // Stage 5 CSS classes & reduced-motion support
  assert.ok(cssSrc.includes('.roadmap-map-node'));
  assert.ok(cssSrc.includes('.state-in_progress'));
  assert.ok(cssSrc.includes('.roadmap-detail-drawer'));
  assert.ok(cssSrc.includes('.dep-curve-tq'));
  assert.ok(cssSrc.includes('.dep-curve-sht'));
});
