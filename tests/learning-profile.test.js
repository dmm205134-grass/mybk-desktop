'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  analyzeLearningStyle,
  buildPersonalizedRoadmap,
  normalizeLearningProfile,
  normalizeRoadmapRules,
} = require('../src/main/learning-profile');
const { createAcademicStore } = require('../src/main/academic-store');

test('analyzeLearningStyle infers credit pace, summer term, domain strengths, non-curriculum courses, and retake candidates', () => {
  const state = {
    courses: {
      MT1003: { code: 'MT1003', name: 'Giải tích 1', credits: 4, status: 'completed', grade10: 8.5, letter: 'B+', semester: 'HK241' },
      PH1003: { code: 'PH1003', name: 'Vật lý 1', credits: 4, status: 'completed', grade10: 5.2, letter: 'D+', semester: 'HK241' },
      EE1009: { code: 'EE1009', name: 'Nhập môn Kỹ thuật Điện', credits: 3, status: 'completed', grade10: 9.0, letter: 'A', semester: 'HK241' },
      MT1005: { code: 'MT1005', name: 'Giải tích 2', credits: 4, status: 'completed', grade10: 8.0, letter: 'B', semester: 'HK242' },
      EE2033: { code: 'EE2033', name: 'Mạch điện', credits: 4, status: 'completed', grade10: 9.2, letter: 'A', semester: 'HK242' },
      SP1031: { code: 'SP1031', name: 'Triết học Mác - Lênin', credits: 3, status: 'completed', grade10: 7.0, letter: 'C+', semester: 'HK243' },
      CS9999: { code: 'CS9999', name: 'Môn tự chọn ngoài khung', credits: 3, status: 'completed', grade10: 8.8, letter: 'A', semester: 'HK242' },
      EE2035: { code: 'EE2035', name: 'Hệ thống số', credits: 3, status: 'failed', grade10: 3.5, letter: 'F', semester: 'HK242' },
    },
  };

  const analysis = analyzeLearningStyle(state);
  assert.equal(analysis.completedMainTerms, 2);
  assert.equal(analysis.avgCreditsPerMainTerm, 11);
  assert.equal(analysis.usesSummerTerm, true);
  assert.deepEqual(analysis.detectedSummerTerms, ['HK243']);
  assert.ok(analysis.nonCurriculumCourses.some((c) => c.code === 'CS9999'));
  assert.ok(analysis.retakeCandidates.some((c) => c.code === 'PH1003'));
  assert.ok(analysis.retakeCandidates.some((c) => c.code === 'EE2035'));
  assert.ok(analysis.insights.length >= 4);
});

test('buildPersonalizedRoadmap supports summer terms, genEdStrategy defer, custom courses, and warns on TQ pin violations', () => {
  const state = {
    courses: {
      MT1003: { code: 'MT1003', status: 'completed', credits: 4, semester: 'HK241' },
    },
    learningProfile: {
      targetCreditsMainTerm: 16,
      enableSummerTerm: true,
      targetCreditsSummer: 6,
      genEdStrategy: 'defer',
      graduationGoal: 'standard',
      maxHeavyPerTerm: 2,
    },
    customRoadmapRules: {
      pinnedCourses: {
        // EE3201 requires prerequisites not yet completed -> should trigger pinWarning
        EE3201: 'HK242',
      },
      customCourses: [
        { code: 'CO2003', name: 'Cấu trúc dữ liệu & Giải thuật', credits: 4, targetSemester: 'HK243 (Hè)' },
      ],
      retakeCodes: [],
    },
  };

  const plan = buildPersonalizedRoadmap(state);
  assert.ok(plan.semesters.length >= 3);
  assert.ok(plan.semesters.some((s) => s.isSummer), 'Must generate summer semester when enableSummerTerm is true');
  assert.ok(plan.pinWarnings.some((w) => w.code === 'EE3201'), 'Must warn when pinned course violates TQ prerequisites');
  const summerSem = plan.semesters.find((s) => s.semester === 'HK243 (Hè)');
  assert.ok(summerSem && summerSem.courses.includes('CO2003'), 'Custom non-curriculum course must be scheduled in its target summer term');
});

test('academic-store persists learningProfile, customRoadmapRules, custom courses, and lastSyncAllAt across reloads', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-lp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'academic-db.json');

  const store1 = createAcademicStore(dbPath);
  store1.updateLearningProfile({
    targetCreditsMainTerm: 18,
    enableSummerTerm: true,
    genEdStrategy: 'spread',
    autoSyncOnStartup: true,
  });
  store1.updateCustomRoadmapRules({ pinCourse: { code: 'SP1031', semester: 'HK263 (Hè)' }, toggleRetakeCode: 'PH1003' });
  store1.addCustomCourse({ code: 'CO2003', name: 'DSA', credits: 4, targetSemester: 'HK263 (Hè)' });
  store1.setSyncAllTimestamp('2026-12-26T10:00:00.000Z');

  const store2 = createAcademicStore(dbPath);
  const st = store2.getState();
  assert.equal(st.learningProfile.targetCreditsMainTerm, 18);
  assert.equal(st.learningProfile.enableSummerTerm, true);
  assert.equal(st.learningProfile.genEdStrategy, 'spread');
  assert.equal(st.learningProfile.autoSyncOnStartup, true);
  assert.equal(st.customRoadmapRules.pinnedCourses.SP1031, 'HK263 (Hè)');
  assert.deepEqual(st.customRoadmapRules.retakeCodes, ['PH1003']);
  assert.equal(st.customRoadmapRules.customCourses.length, 1);
  assert.equal(st.lastSyncAllAt, '2026-12-26T10:00:00.000Z');

  store2.removeCustomCourse('CO2003');
  assert.equal(store2.getState().customRoadmapRules.customCourses.length, 0);

  // Sanity check normalizers
  assert.equal(normalizeLearningProfile({ targetCreditsMainTerm: 999 }).targetCreditsMainTerm, 25);
  assert.deepEqual(normalizeRoadmapRules(null).customCourses, []);
});
