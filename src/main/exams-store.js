const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_SUBJECTS = [
  { id: 'subj-gt', name: 'Giải tích', color: '#38bdf8' },
  { id: 'subj-ds', name: 'Đại số tuyến tính', color: '#818cf8' },
  { id: 'subj-vl', name: 'Vật lý đại cương', color: '#c084fc' },
  { id: 'subj-ctdl', name: 'Cấu trúc dữ liệu', color: '#f472b6' },
  { id: 'subj-other', name: 'Môn khác', color: '#22d3ee' },
];

const SUBJECT_COLORS = ['#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#22d3ee', '#34d399', '#fbbf24', '#fb7185'];

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function createExamsStore(baseDir) {
  const filePath = path.join(baseDir, 'exams-db.json');

  function loadDb() {
    try {
      if (!fs.existsSync(filePath)) {
        return {
          subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
          exams: [],
        };
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const subjects = Array.isArray(parsed.subjects) && parsed.subjects.length > 0
        ? parsed.subjects
        : DEFAULT_SUBJECTS.map((s) => ({ ...s }));
      const exams = Array.isArray(parsed.exams) ? parsed.exams : [];
      return { subjects, exams };
    } catch {
      return {
        subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s })),
        exams: [],
      };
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

  function addSubject(name) {
    const clean = String(name || '').trim();
    if (!clean) throw new Error('Tên môn học không được để trống.');
    const db = loadDb();
    const existing = db.subjects.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (existing) return { subject: existing, db };

    const subject = {
      id: createId('subj'),
      name: clean,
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
    // Keep the 15 most recent attempts per exam
    if (exam.attempts.length > 15) {
      exam.attempts = exam.attempts.slice(0, 15);
    }
    saveDb(db);
    return { attempt: record, exam, db };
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
  };
}

module.exports = {
  DEFAULT_SUBJECTS,
  createExamsStore,
};
