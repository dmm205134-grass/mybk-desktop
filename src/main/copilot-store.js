const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COPILOT_SCHEMA_VERSION = 1;
const MAX_MESSAGES_PER_THREAD = 80;
const MAX_CONTEXT_TURNS = 12;

const COPILOT_SYSTEM_INSTRUCTION =
  'Bạn là MyBK AI Copilot — trợ lý học tập kỹ thuật thông minh cho sinh viên ĐH Bách Khoa TP.HCM (HCMUT). ' +
  'Trả lời bằng tiếng Việt rõ ràng, chính xác, súc tích và có cấu trúc (Markdown + công thức toán học LaTeX dạng $...$ hoặc $$...$$ khi cần, code block có tên ngôn ngữ). ' +
  'Nếu người dùng gửi kèm đoạn văn bản bôi đen từ bài giảng/BK-LMS, hãy bám sát ngữ cảnh đó để giải thích dễ hiểu, kèm ví dụ minh họa khi phù hợp.';

const ACTION_PROMPTS = Object.freeze({
  ask: 'Hãy giải đáp và phân tích ngắn gọn, trọng tâm đoạn nội dung sau giúp mình:',
  explain: 'Hãy giải thích chi tiết từng khái niệm, công thức (nếu có) và cho ví dụ trực quan cho đoạn nội dung sau:',
  summarize: 'Hãy tóm tắt các ý chính quan trọng nhất dưới dạng gạch đầu dòng dễ ôn tập cho đoạn nội dung sau:',
});

function createMessageId() {
  return `msg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeCourseId(courseId) {
  const raw = String(courseId || '').trim().toUpperCase();
  if (!raw || raw === 'GENERAL') return 'GENERAL';
  return raw.slice(0, 48);
}

function detectCourseIdFromContext({ pageTitle = '', pageUrl = '', knownCourses = [] } = {}) {
  const combined = `${String(pageTitle || '')} ${String(pageUrl || '')}`;
  const codeMatch = combined.match(/\b([A-Z]{2}\d{4})\b/i);
  if (codeMatch) {
    return codeMatch[1].toUpperCase();
  }
  const urlStr = String(pageUrl || '').trim();
  const idMatch = urlStr.match(/[?&]id=(\d+)/i);
  if (idMatch && Array.isArray(knownCourses)) {
    const targetId = idMatch[1];
    const found = knownCourses.find((c) => c && (String(c.id) === targetId || String(c.url || '').includes(`id=${targetId}`)));
    if (found && found.code) {
      return String(found.code).trim().toUpperCase();
    }
  }
  return 'GENERAL';
}

function buildCopilotUserPrompt({ text = '', action = 'chat', context = null } = {}) {
  const cleanText = String(text || '').trim();
  const ctx = context && typeof context === 'object' ? context : null;
  const selection = ctx && ctx.selection ? String(ctx.selection).trim() : '';
  const pageTitle = ctx && ctx.pageTitle ? String(ctx.pageTitle).trim() : '';
  const pageUrl = ctx && ctx.pageUrl ? String(ctx.pageUrl).trim() : '';

  const headerLines = [];
  if (pageTitle) headerLines.push(`[Ngữ cảnh trang]: ${pageTitle}`);
  if (pageUrl) headerLines.push(`[URL]: ${pageUrl}`);

  const prefix = ACTION_PROMPTS[action] || '';
  const parts = [];
  if (headerLines.length > 0) parts.push(headerLines.join('\n'));
  if (prefix && !cleanText) {
    parts.push(prefix);
  } else if (prefix && cleanText && selection && cleanText === selection) {
    parts.push(prefix);
  } else if (cleanText) {
    parts.push(cleanText);
  }
  if (selection) {
    parts.push(`"""\n${selection.slice(0, 6000)}\n"""`);
  }
  return parts.join('\n\n').trim();
}

function buildGeminiContents(threadMessages = [], latestPromptText = '') {
  const recent = (Array.isArray(threadMessages) ? threadMessages : [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_CONTEXT_TURNS);

  const contents = [];
  for (const m of recent) {
    contents.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.slice(0, 8000) }],
    });
  }
  if (latestPromptText) {
    contents.push({
      role: 'user',
      parts: [{ text: String(latestPromptText).slice(0, 8000) }],
    });
  }
  return contents;
}

function createCopilotStore(baseDir) {
  const filePath = path.join(baseDir, 'copilot-history.json');

  function makeEmptyDb() {
    return {
      schemaVersion: COPILOT_SCHEMA_VERSION,
      threads: {},
    };
  }

  function loadDb() {
    try {
      if (!fs.existsSync(filePath)) return makeEmptyDb();
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || !parsed.threads || typeof parsed.threads !== 'object') {
        return makeEmptyDb();
      }
      return {
        schemaVersion: COPILOT_SCHEMA_VERSION,
        threads: parsed.threads,
      };
    } catch {
      return makeEmptyDb();
    }
  }

  function persist(db) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function getAll() {
    return loadDb().threads;
  }

  function getThread(courseId = 'GENERAL') {
    const key = normalizeCourseId(courseId);
    const db = loadDb();
    const existing = db.threads[key];
    if (existing && typeof existing === 'object' && Array.isArray(existing.messages)) {
      return existing;
    }
    return {
      courseId: key,
      courseTitle: key === 'GENERAL' ? 'Trợ lý chung MyBK' : key,
      updatedAt: null,
      messages: [],
    };
  }

  function appendMessage(courseId, message, courseTitle = '') {
    const key = normalizeCourseId(courseId);
    const db = loadDb();
    const existing = db.threads[key] && Array.isArray(db.threads[key].messages)
      ? db.threads[key]
      : {
          courseId: key,
          courseTitle: courseTitle || (key === 'GENERAL' ? 'Trợ lý chung MyBK' : key),
          updatedAt: null,
          messages: [],
        };

    const now = new Date().toISOString();
    const msg = {
      id: (message && message.id) || createMessageId(),
      role: message && message.role === 'assistant' ? 'assistant' : 'user',
      content: String((message && message.content) || '').trim(),
      action: (message && message.action) || null,
      context: message && message.context && typeof message.context === 'object' ? message.context : null,
      model: (message && message.model) || '',
      createdAt: (message && message.createdAt) || now,
    };

    existing.messages.push(msg);
    if (existing.messages.length > MAX_MESSAGES_PER_THREAD) {
      existing.messages = existing.messages.slice(-MAX_MESSAGES_PER_THREAD);
    }
    if (courseTitle && typeof courseTitle === 'string' && courseTitle.trim()) {
      existing.courseTitle = courseTitle.trim();
    }
    existing.updatedAt = now;
    db.threads[key] = existing;
    persist(db);
    return { message: msg, thread: existing };
  }

  function clearThread(courseId = 'GENERAL') {
    const key = normalizeCourseId(courseId);
    const db = loadDb();
    if (db.threads[key]) {
      db.threads[key] = {
        ...db.threads[key],
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      persist(db);
    }
    return getThread(key);
  }

  function deleteThread(courseId) {
    const key = normalizeCourseId(courseId);
    const db = loadDb();
    delete db.threads[key];
    persist(db);
    return db.threads;
  }

  return {
    filePath,
    getAll,
    getThread,
    appendMessage,
    clearThread,
    deleteThread,
  };
}

module.exports = {
  COPILOT_SCHEMA_VERSION,
  COPILOT_SYSTEM_INSTRUCTION,
  ACTION_PROMPTS,
  normalizeCourseId,
  detectCourseIdFromContext,
  buildCopilotUserPrompt,
  buildGeminiContents,
  createCopilotStore,
};
