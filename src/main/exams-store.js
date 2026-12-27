const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CURRICULUM_VERSION = 2;

const SEMESTERS = [
  { id: 'HK1', label: 'Học kỳ 1' },
  { id: 'HK2', label: 'Học kỳ 2' },
  { id: 'HK3', label: 'Học kỳ 3' },
  { id: 'HK4', label: 'Học kỳ 4' },
  { id: 'HK5', label: 'Học kỳ 5' },
  { id: 'HK6', label: 'Học kỳ 6' },
  { id: 'HK7', label: 'Học kỳ 7' },
  { id: 'HK8', label: 'Học kỳ 8' },
  { id: 'ELECTIVE', label: 'Tự chọn' },
];

/**
 * Official HCMUT 2024 Curriculum — Ngành Thiết kế vi mạch (Integrated Circuit Design)
 * Source: 2024_DD_TKVM.pdf (Khoa Điện - Điện tử, ĐHBK TP.HCM)
 */
const DEFAULT_SUBJECTS = [
  // Học kỳ 1
  { id: 'LA1003', code: 'LA1003', name: 'Anh văn 1', semester: 'HK1', credits: 2, color: '#38bdf8' },
  { id: 'MT1007', code: 'MT1007', name: 'Đại số Tuyến tính', semester: 'HK1', credits: 3, color: '#818cf8' },
  { id: 'MT1003', code: 'MT1003', name: 'Giải tích 1', semester: 'HK1', credits: 4, color: '#c084fc' },
  { id: 'PH1003', code: 'PH1003', name: 'Vật lý 1', semester: 'HK1', credits: 4, color: '#f472b6' },
  { id: 'PH1007', code: 'PH1007', name: 'Thí nghiệm Vật lý', semester: 'HK1', credits: 1, color: '#22d3ee' },
  { id: 'EE1001', code: 'EE1001', name: 'Nhập môn Về kỹ thuật', semester: 'HK1', credits: 3, color: '#34d399' },

  // Học kỳ 2
  { id: 'LA1005', code: 'LA1005', name: 'Anh văn 2', semester: 'HK2', credits: 2, color: '#38bdf8' },
  { id: 'MT1005', code: 'MT1005', name: 'Giải tích 2', semester: 'HK2', credits: 4, color: '#818cf8' },
  { id: 'EE1007', code: 'EE1007', name: 'Vật lý Bán dẫn', semester: 'HK2', credits: 4, color: '#c084fc' },
  { id: 'MT1009', code: 'MT1009', name: 'Phương pháp tính', semester: 'HK2', credits: 3, color: '#f472b6' },
  { id: 'CH1003', code: 'CH1003', name: 'Hóa đại cương', semester: 'HK2', credits: 3, color: '#22d3ee' },

  // Học kỳ 3
  { id: 'LA1007', code: 'LA1007', name: 'Anh văn 3', semester: 'HK3', credits: 2, color: '#38bdf8' },
  { id: 'MT2013', code: 'MT2013', name: 'Xác suất và Thống kê', semester: 'HK3', credits: 4, color: '#818cf8' },
  { id: 'EE2033', code: 'EE2033', name: 'Giải tích mạch', semester: 'HK3', credits: 3, color: '#c084fc' },
  { id: 'EE1009', code: 'EE1009', name: 'Kỹ thuật số', semester: 'HK3', credits: 3, color: '#f472b6' },
  { id: 'EE2081', code: 'EE2081', name: 'Ngôn ngữ lập trình', semester: 'HK3', credits: 3, color: '#22d3ee' },
  { id: 'SP1007', code: 'SP1007', name: 'Pháp luật VN Đại cương', semester: 'HK3', credits: 2, color: '#fbbf24' },

  // Học kỳ 4
  { id: 'LA1009', code: 'LA1009', name: 'Anh văn 4', semester: 'HK4', credits: 2, color: '#38bdf8' },
  { id: 'EE2003', code: 'EE2003', name: 'Trường điện từ', semester: 'HK4', credits: 3, color: '#818cf8' },
  { id: 'EE2005', code: 'EE2005', name: 'Tín hiệu và Hệ thống', semester: 'HK4', credits: 3, color: '#c084fc' },
  { id: 'EE2039', code: 'EE2039', name: 'Vi xử lý', semester: 'HK4', credits: 3, color: '#f472b6' },
  { id: 'EE2035', code: 'EE2035', name: 'Mạch điện tử', semester: 'HK4', credits: 3, color: '#22d3ee' },
  { id: 'SP1031', code: 'SP1031', name: 'Triết học Mác - Lênin', semester: 'HK4', credits: 3, color: '#fbbf24' },

  // Học kỳ 5
  { id: 'EE3201', code: 'EE3201', name: 'Cơ sở thiết kế vi mạch', semester: 'HK5', credits: 3, color: '#38bdf8' },
  { id: 'EE3203', code: 'EE3203', name: 'Kiến trúc máy tính', semester: 'HK5', credits: 3, color: '#818cf8' },
  { id: 'EE3205', code: 'EE3205', name: 'Mạch điện tử nâng cao', semester: 'HK5', credits: 3, color: '#c084fc' },
  { id: 'EE2025', code: 'EE2025', name: 'Thực tập Điện 1', semester: 'HK5', credits: 1, color: '#22d3ee' },
  { id: 'EE2023', code: 'EE2023', name: 'Thực tập Điện tử 1', semester: 'HK5', credits: 1, color: '#34d399' },
  { id: 'SP1033', code: 'SP1033', name: 'Kinh tế Chính trị Mác - Lênin', semester: 'HK5', credits: 2, color: '#fbbf24' },

  // Học kỳ 6
  { id: 'EE2015', code: 'EE2015', name: 'Xử lý số Tín hiệu', semester: 'HK6', credits: 3, color: '#38bdf8' },
  { id: 'EE3117', code: 'EE3117', name: 'Thiết kế Vi mạch số', semester: 'HK6', credits: 3, color: '#818cf8' },
  { id: 'EE3207', code: 'EE3207', name: 'Thiết kế vi mạch tương tự', semester: 'HK6', credits: 3, color: '#c084fc' },
  { id: 'EE3021', code: 'EE3021', name: 'Thực tập Điện tử 2', semester: 'HK6', credits: 1, color: '#22d3ee' },
  { id: 'SP1035', code: 'SP1035', name: 'Chủ nghĩa Xã hội Khoa học', semester: 'HK6', credits: 2, color: '#fbbf24' },
  { id: 'EE3211', code: 'EE3211', name: 'Đồ án 1 (TKVM)', semester: 'HK6', credits: 1, color: '#f472b6' },
  { id: 'EE3209', code: 'EE3209', name: 'Thực tập ngoài trường', semester: 'HK6', credits: 2, color: '#34d399' },

  // Học kỳ 7
  { id: 'EE3025', code: 'EE3025', name: 'Kỹ thuật Siêu cao tần', semester: 'HK7', credits: 3, color: '#38bdf8' },
  { id: 'EE4345', code: 'EE4345', name: 'Đồ án 2 (TKVM)', semester: 'HK7', credits: 2, color: '#c084fc' },
  { id: 'SP1039', code: 'SP1039', name: 'Lịch sử Đảng CSVN', semester: 'HK7', credits: 2, color: '#fbbf24' },

  // Học kỳ 8
  { id: 'SP1037', code: 'SP1037', name: 'Tư tưởng Hồ Chí Minh', semester: 'HK8', credits: 2, color: '#fbbf24' },
  { id: 'EE4349', code: 'EE4349', name: 'Đồ án tốt nghiệp (TKVM)', semester: 'HK8', credits: 4, color: '#f472b6' },

  // Tự chọn chuyên ngành (Nhóm A) + Quản lý (Nhóm B) + Môi trường/Kỹ năng (Nhóm C) + Tự do
  { id: 'EE3041', code: 'EE3041', name: 'Xử lý Tín hiệu số với FPGA', semester: 'ELECTIVE', credits: 3, color: '#38bdf8' },
  { id: 'EE3213', code: 'EE3213', name: 'Thiết kế & kiểm định hệ thống số', semester: 'ELECTIVE', credits: 3, color: '#818cf8' },
  { id: 'EE3215', code: 'EE3215', name: 'Thiết kế hệ thống trên chip (SoC)', semester: 'ELECTIVE', credits: 3, color: '#c084fc' },
  { id: 'EE3217', code: 'EE3217', name: 'AI trong thiết kế vi mạch', semester: 'ELECTIVE', credits: 3, color: '#f472b6' },
  { id: 'EE3219', code: 'EE3219', name: 'Máy tính lượng tử', semester: 'ELECTIVE', credits: 3, color: '#22d3ee' },
  { id: 'EE3221', code: 'EE3221', name: 'Thông tin số', semester: 'ELECTIVE', credits: 3, color: '#34d399' },
  { id: 'EE3223', code: 'EE3223', name: 'Vi mạch thông tin', semester: 'ELECTIVE', credits: 3, color: '#fbbf24' },
  { id: 'EE3225', code: 'EE3225', name: 'Tương thích điện từ', semester: 'ELECTIVE', credits: 3, color: '#fb7185' },
  { id: 'EE3227', code: 'EE3227', name: 'Chuyên đề thiết kế vi mạch', semester: 'ELECTIVE', credits: 3, color: '#38bdf8' },
  { id: 'IM1023', code: 'IM1023', name: 'Quản lý Sản xuất cho Kỹ sư', semester: 'ELECTIVE', credits: 3, color: '#818cf8' },
  { id: 'IM1025', code: 'IM1025', name: 'Quản lý Dự án cho Kỹ sư', semester: 'ELECTIVE', credits: 3, color: '#c084fc' },
  { id: 'IM3001', code: 'IM3001', name: 'Quản trị Kinh doanh cho Kỹ sư', semester: 'ELECTIVE', credits: 3, color: '#f472b6' },
  { id: 'IM1031', code: 'IM1031', name: 'Khởi nghiệp & đổi mới sáng tạo', semester: 'ELECTIVE', credits: 3, color: '#22d3ee' },
  { id: 'EN1003', code: 'EN1003', name: 'Con người và Môi trường', semester: 'ELECTIVE', credits: 3, color: '#34d399' },
  { id: 'ME1019', code: 'ME1019', name: 'Quản lý năng suất và chất lượng', semester: 'ELECTIVE', credits: 3, color: '#fbbf24' },
  { id: 'FREE', code: 'TCTD', name: 'Môn tự chọn tự do', semester: 'ELECTIVE', credits: 3, color: '#94a3b8' },
];

const LEGACY_SUBJECT_MAP = {
  'subj-gt': 'MT1003',
  'subj-ds': 'MT1007',
  'subj-vl': 'PH1003',
  'subj-ctdl': 'EE2081',
  'subj-other': 'FREE',
};

const SUBJECT_COLORS = ['#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#22d3ee', '#34d399', '#fbbf24', '#fb7185'];

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function createExamsStore(baseDir) {
  const filePath = path.join(baseDir, 'exams-db.json');

  function makeFreshDb() {
    return {
      curriculumVersion: CURRICULUM_VERSION,
      curriculumName: 'Thiết kế Vi mạch (K2024)',
      semesters: SEMESTERS.map((s) => ({ ...s })),
      subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
      exams: [],
    };
  }

  function migrateIfNeeded(parsed) {
    const exams = Array.isArray(parsed.exams) ? parsed.exams : [];
    const existingSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];

    if (parsed.curriculumVersion === CURRICULUM_VERSION && existingSubjects.length > 0) {
      return {
        curriculumVersion: CURRICULUM_VERSION,
        curriculumName: parsed.curriculumName || 'Thiết kế Vi mạch (K2024)',
        semesters: SEMESTERS.map((s) => ({ ...s })),
        subjects: existingSubjects,
        exams,
      };
    }

    // Preserve any user-created custom subjects (not in legacy default IDs)
    const legacyIds = new Set(Object.keys(LEGACY_SUBJECT_MAP));
    const defaultIds = new Set(DEFAULT_SUBJECTS.map((s) => s.id));
    const customSubjects = existingSubjects
      .filter((s) => !legacyIds.has(s.id) && !defaultIds.has(s.id))
      .map((s) => ({
        ...s,
        semester: s.semester || 'ELECTIVE',
      }));

    // Remap any exams saved under legacy starter IDs to the matching TKVM 2024 course
    const migratedExams = exams.map((exam) => ({
      ...exam,
      subjectId: LEGACY_SUBJECT_MAP[exam.subjectId] || exam.subjectId,
    }));

    const upgraded = {
      curriculumVersion: CURRICULUM_VERSION,
      curriculumName: 'Thiết kế Vi mạch (K2024)',
      semesters: SEMESTERS.map((s) => ({ ...s })),
      subjects: [...DEFAULT_SUBJECTS.map((s) => ({ ...s })), ...customSubjects],
      exams: migratedExams,
    };
    saveDb(upgraded);
    return upgraded;
  }

  function loadDb() {
    try {
      if (!fs.existsSync(filePath)) {
        return makeFreshDb();
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return migrateIfNeeded(parsed);
    } catch {
      return makeFreshDb();
    }
  }

  function saveDb(db) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(db, null, 2), 'utf8');
    return db;
  }

  function getState() {
    return loadDb();
  }

  function addSubject(name, semester = 'ELECTIVE') {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Tên môn học không được để trống.');
    const db = loadDb();
    const existing = db.subjects.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (existing) return { subject: existing, db };

    const validSemester = SEMESTERS.some((s) => s.id === semester) ? semester : 'ELECTIVE';
    const subject = {
      id: createId('subj'),
      code: '',
      name: clean,
      semester: validSemester,
      credits: 0,
      color: SUBJECT_COLORS[db.subjects.length % SUBJECT_COLORS.length],
    };
    db.subjects.push(subject);
    saveDb(db);
    return { subject, db };
  }

  function deleteSubject(subjectId) {
    const db = loadDb();
    if (db.subjects.length <= 1) {
      throw new Error('Cần giữ lại ít nhất 1 môn học.');
    }
    const remaining = db.subjects.filter((s) => s.id !== subjectId);
    const fallbackId = remaining[0].id;
    for (const exam of db.exams) {
      if (exam.subjectId === subjectId) {
        exam.subjectId = fallbackId;
      }
    }
    db.subjects = remaining;
    saveDb(db);
    return db;
  }

  function addExam({ subjectId, title, sourceFiles, durationMinutes, questions }) {
    const db = loadDb();
    const validSubject = db.subjects.find((s) => s.id === subjectId) || db.subjects[0];
    const exam = {
      id: createId('exam'),
      subjectId: validSubject.id,
      title: String(title || 'Đề thi thử mới').trim(),
      sourceFiles: Array.isArray(sourceFiles) ? sourceFiles : [],
      durationMinutes: Math.max(5, Math.min(240, Number(durationMinutes) || 60)),
      questions: Array.isArray(questions) ? questions : [],
      createdAt: new Date().toISOString(),
      attempts: [],
    };
    db.exams.unshift(exam);
    saveDb(db);
    return { exam, db };
  }

  function moveExam(examId, newSubjectId) {
    const db = loadDb();
    const exam = db.exams.find((e) => e.id === examId);
    const subj = db.subjects.find((s) => s.id === newSubjectId);
    if (!exam || !subj) throw new Error('Không tìm thấy đề thi hoặc môn học.');
    exam.subjectId = subj.id;
    saveDb(db);
    return db;
  }

  function deleteExam(examId) {
    const db = loadDb();
    db.exams = db.exams.filter((e) => e.id !== examId);
    saveDb(db);
    return db;
  }

  function saveAttempt(examId, attempt) {
    const db = loadDb();
    const exam = db.exams.find((e) => e.id === examId);
    if (!exam) throw new Error('Không tìm thấy đề thi.');
    const record = {
      id: createId('att'),
      submittedAt: new Date().toISOString(),
      ...attempt,
    };
    exam.attempts = Array.isArray(exam.attempts) ? exam.attempts : [];
    exam.attempts.unshift(record);
    if (exam.attempts.length > 15) {
      exam.attempts = exam.attempts.slice(0, 15);
    }
    saveDb(db);
    return { attempt: record, exam, db };
  }

  function getMistakes(subjectId = null) {
    const db = loadDb();
    const mistakes = [];
    for (const exam of db.exams) {
      if (subjectId && exam.subjectId !== subjectId) continue;
      const latest = Array.isArray(exam.attempts) && exam.attempts.length > 0 ? exam.attempts[0] : null;
      if (!latest || !Array.isArray(latest.results)) continue;
      for (const res of latest.results) {
        if (res.status === 'incorrect' || res.status === 'wrong' || res.status === 'partial' || res.status === 'unanswered') {
          const q = (exam.questions || []).find((item) => item.id === res.id);
          if (q) {
            mistakes.push({
              examId: exam.id,
              examTitle: exam.title,
              subjectId: exam.subjectId,
              question: q,
              status: res.status,
              correctAnswer: res.correctAnswer || '',
              explanation: res.explanation || '',
            });
          }
        }
      }
    }
    return mistakes;
  }

  function buildMistakeExam(subjectId) {
    const db = loadDb();
    const subj = db.subjects.find((s) => s.id === subjectId);
    const mistakes = getMistakes(subjectId);
    if (mistakes.length === 0) {
      throw new Error('Chưa có câu làm sai nào trong môn này để ôn lại!');
    }
    const questions = mistakes.map((m, idx) => ({
      ...m.question,
      id: `q-${idx + 1}`,
      number: idx + 1,
    }));
    const subjLabel = subj ? (subj.code ? `${subj.code} · ${subj.name}` : subj.name) : 'Tổng hợp';
    return addExam({
      subjectId: subj ? subj.id : db.subjects[0].id,
      title: `Ôn câu sai — ${subjLabel} (${questions.length} câu)`,
      sourceFiles: ['Sổ câu làm sai'],
      durationMinutes: Math.max(10, Math.min(90, questions.length * 3)),
      questions,
    });
  }

  return {
    filePath,
    getState,
    addSubject,
    deleteSubject,
    addExam,
    moveExam,
    deleteExam,
    saveAttempt,
    getMistakes,
    buildMistakeExam,
  };
}

module.exports = {
  CURRICULUM_VERSION,
  SEMESTERS,
  DEFAULT_SUBJECTS,
  createExamsStore,
};
