const fs = require('fs');
const path = require('path');

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
];
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.rtf': 'text/plain',
  '.tex': 'text/plain',
};

const INLINE_BINARY_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
]);

/**
 * Encrypted Gemini API key vault backed by Electron safeStorage (Windows DPAPI).
 */
function createAiKeyVault(baseDir, safeStorageImpl) {
  const filePath = path.join(baseDir, 'gemini-key.enc');

  function isEncryptionAvailable() {
    try {
      return Boolean(safeStorageImpl && safeStorageImpl.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  function saveApiKey(apiKey) {
    const clean = String(apiKey || '').trim();
    if (!clean) {
      throw new Error('Vui lòng nhập Gemini API Key hợp lệ.');
    }
    if (!isEncryptionAvailable()) {
      throw new Error('Hệ thống không hỗ trợ mã hóa bảo mật (safeStorage).');
    }
    const encrypted = safeStorageImpl.encryptString(clean);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, encrypted.toString('base64'), { encoding: 'utf8', mode: 0o600 });
    return getStatus();
  }

  function loadApiKey() {
    try {
      if (!fs.existsSync(filePath) || !isEncryptionAvailable()) return '';
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (!raw) return '';
      return safeStorageImpl.decryptString(Buffer.from(raw, 'base64')).trim();
    } catch {
      return '';
    }
  }

  function clearApiKey() {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore
    }
    return getStatus();
  }

  function getStatus() {
    const key = loadApiKey();
    return {
      hasApiKey: Boolean(key),
      maskedKey: key ? `${key.slice(0, 6)}••••${key.slice(-4)}` : '',
    };
  }

  return {
    filePath,
    saveApiKey,
    loadApiKey,
    clearApiKey,
    getStatus,
  };
}

/**
 * Prepare any uploaded file (.pdf, images, .docx, .txt, .md, .html, etc.) into Gemini content parts.
 */
async function buildPartsFromFiles(filePaths = [], pastedText = '') {
  const parts = [];
  const sourceNames = [];

  for (const filePath of filePaths) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    const ext = path.extname(filePath).toLowerCase();
    const baseName = path.basename(filePath);
    sourceNames.push(baseName);

    if (ext === '.docx') {
      let mammoth;
      try {
        mammoth = require('mammoth');
      } catch {
        throw new Error('Thiếu thư viện đọc file .docx (mammoth).');
      }
      const result = await mammoth.extractRawText({ path: filePath });
      const text = (result && result.value ? result.value : '').trim();
      if (text) {
        parts.push({ text: `--- Nội dung file Word (${baseName}) ---\n${text}` });
      }
      continue;
    }

    const mimeType = MIME_BY_EXT[ext] || 'text/plain';
    if (INLINE_BINARY_MIMES.has(mimeType)) {
      const stats = fs.statSync(filePath);
      if (stats.size > 19 * 1024 * 1024) {
        throw new Error(`File "${baseName}" vượt quá 19MB. Hãy nén nhỏ hơn hoặc tách trang.`);
      }
      const data = fs.readFileSync(filePath).toString('base64');
      parts.push({
        inlineData: {
          mimeType,
          data,
        },
      });
    } else {
      const text = fs.readFileSync(filePath, 'utf8').trim();
      if (text) {
        parts.push({ text: `--- Nội dung file (${baseName}) ---\n${text}` });
      }
    }
  }

  const cleanPasted = String(pastedText || '').trim();
  if (cleanPasted) {
    sourceNames.push('Văn bản dán trực tiếp');
    parts.push({ text: `--- Nội dung đề thi dán trực tiếp ---\n${cleanPasted}` });
  }

  return { parts, sourceNames };
}

function parseJsonResponse(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callGeminiJson(apiKey, parts, fetchImpl = fetch) {
  if (!apiKey) {
    throw new Error('Bạn chưa nhập Gemini API Key. Hãy bấm "Cài đặt AI Key" để thêm key miễn phí từ Google AI Studio.');
  }

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    const endpoint = `${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 65536,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      let errMsg = `Gemini API lỗi (${response.status})`;
      try {
        const errBody = await response.json();
        if (errBody && errBody.error && errBody.error.message) {
          errMsg = errBody.error.message;
        }
      } catch {
        // Ignore parse failure
      }
      lastError = new Error(errMsg);

      const lower = errMsg.toLowerCase();
      const isModelUnavailable =
        response.status === 404 ||
        lower.includes('no longer available') ||
        lower.includes('not found') ||
        lower.includes('not supported');
      if (isModelUnavailable) {
        continue;
      }
      throw lastError;
    }

    const data = await response.json();
    const candidate = data && data.candidates && data.candidates[0];
    const rawText = candidate && candidate.content && candidate.content.parts
      ? candidate.content.parts.map((p) => p.text || '').join('')
      : '';

    if (!rawText) {
      throw new Error('AI không trả về dữ liệu. Hãy thử lại với file rõ nét hơn.');
    }

    return parseJsonResponse(rawText);
  }

  throw lastError || new Error('Không tìm thấy model Gemini khả dụng cho API Key này.');
}

/**
 * Extract structured interactive mock exam questions from any uploaded exam file(s)
 * and automatically detect which curriculum subject the exam belongs to.
 */
async function extractExamWithAi({ apiKey, filePaths, pastedText, customTitle, subjects = [], fetchImpl = fetch }) {
  const { parts, sourceNames } = await buildPartsFromFiles(filePaths, pastedText);
  if (parts.length === 0) {
    throw new Error('Không tìm thấy nội dung đề thi để phân tích.');
  }

  const subjectCatalog = Array.isArray(subjects) && subjects.length > 0
    ? subjects
        .map((s) => `- "${s.id}": ${s.code ? `[${s.code}] ` : ''}${s.name} (${s.semester || 'ELECTIVE'})`)
        .join('\n')
    : '';

  const instruction = `Bạn là trợ lý chuyển đổi đề thi đại học (đặc biệt là Đại học Bách Khoa TP.HCM) thành bài thi thử tương tác.
Hãy đọc toàn bộ tài liệu / hình ảnh / PDF / văn bản đề thi được đính kèm và trích xuất TẤT CẢ các câu hỏi thành JSON hợp lệ theo đúng cấu trúc sau:
{
  "title": "Tên đề thi ngắn gọn (VD: Đề thi giữa kỳ Ngôn ngữ lập trình - HK251)",
  "detectedSubjectId": "ID môn học phù hợp nhất từ danh sách bên dưới (VD: EE2081), hoặc chuỗi rỗng nếu không chắc",
  "durationMinutes": 60,
  "questions": [
    {
      "number": 1,
      "type": "mcq" | "short" | "essay",
      "prompt": "Nội dung câu hỏi đầy đủ. Mọi công thức toán học/vật lý viết bằng LaTeX với $...$ hoặc $$...$$. Mọi đoạn code (C, C++, Verilog, Python, Assembly...) BẮT BUỘC đặt trong fenced code block chuẩn Markdown như \`\`\`c\\n...\\n\`\`\` với thụt lề chuẩn.",
      "options": [
        { "key": "A", "text": "Nội dung đáp án A (dùng LaTeX nếu có công thức, dùng \`code\` nếu là code ngắn)" },
        { "key": "B", "text": "Nội dung đáp án B" },
        { "key": "C", "text": "Nội dung đáp án C" },
        { "key": "D", "text": "Nội dung đáp án D" }
      ],
      "points": 1
    }
  ]
}
${subjectCatalog ? `\nDanh sách các môn học trong chương trình đào tạo (hãy chọn đúng 1 ID phù hợp nhất cho "detectedSubjectId" dựa vào nội dung đề thi):\n${subjectCatalog}\n` : ''}
Quy tắc quan trọng (BẮT BUỘC TUÂN THỦ):
1. Nếu câu hỏi có các lựa chọn A, B, C, D (hoặc 1, 2, 3, 4) -> đặt "type": "mcq" và điền đầy đủ mảng "options".
2. Nếu câu hỏi yêu cầu điền đáp số ngắn -> đặt "type": "short", "options": [].
3. Nếu câu hỏi là bài toán tự luận / chứng minh / phân tích lỗi / viết code -> đặt "type": "essay", "options": [].
4. TUYỆT ĐỐI KHÔNG ĐƯỢC TÓM TẮT HOẶC BỎ SÓT CODE! Nếu đề bài có chương trình mẫu, đoạn code C/C++/Verilog/Python/Assembly, hàm, struct, bảng dữ liệu hoặc bài toán nhiều dòng (ví dụ "Analyze the provided C program...", "Given the following code..."), BẮT BUỘC phải chép NGUYÊN VĂN 100% từng dòng code đầy đủ vào bên trong \`\`\`ngôn_ngữ\n...\n\`\`\` ngay trong trường "prompt" của câu hỏi đó. Không bao giờ chỉ viết "Analyze the provided program" mà thiếu code!
5. KHÔNG được đưa đáp án hoặc lời giải vào trong "prompt" hay "options" (nếu file đề có bảng đáp án ở cuối, hãy bỏ qua để sinh viên tự làm bài thi thử).
6. Giữ nguyên ngôn ngữ gốc của câu hỏi (Tiếng Việt / Tiếng Anh) và độ chính xác tuyệt đối của số liệu, tên biến, con trỏ, công thức toán.`;

  const parsed = await callGeminiJson(apiKey, [{ text: instruction }, ...parts], fetchImpl);
  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('Không trích xuất được câu hỏi nào từ đề thi này. Hãy kiểm tra lại file.');
  }

  const normalizedQuestions = rawQuestions.map((q, idx) => {
    const type = ['mcq', 'short', 'essay'].includes(q.type) ? q.type : (Array.isArray(q.options) && q.options.length > 0 ? 'mcq' : 'essay');
    return {
      id: `q-${idx + 1}`,
      number: Number(q.number) || idx + 1,
      type,
      prompt: String(q.prompt || '').trim(),
      options: type === 'mcq' && Array.isArray(q.options)
        ? q.options.map((opt, optIdx) => ({
            key: String(opt.key || String.fromCharCode(65 + optIdx)).trim(),
            text: String(opt.text || '').trim(),
          }))
        : [],
      points: Number(q.points) > 0 ? Number(q.points) : 1,
    };
  });

  const validSubjectIds = new Set(subjects.map((s) => s.id));
  const rawDetected = String(parsed.detectedSubjectId || '').trim();
  const detectedSubjectId = validSubjectIds.has(rawDetected) ? rawDetected : '';

  return {
    title: String(customTitle || parsed.title || sourceNames[0] || 'Đề thi thử').trim(),
    detectedSubjectId,
    durationMinutes: Math.max(5, Math.min(240, Number(parsed.durationMinutes) || 60)),
    sourceFiles: sourceNames,
    questions: normalizedQuestions,
  };
}

/**
 * Auto-solve every question in the exam and grade the student's submitted answers.
 */
async function solveAndGradeExamWithAi({ apiKey, exam, userAnswers, fetchImpl = fetch }) {
  const payload = exam.questions.map((q) => ({
    id: q.id,
    number: q.number,
    type: q.type,
    points: q.points,
    prompt: q.prompt,
    options: q.options,
    studentAnswer: userAnswers && userAnswers[q.id] != null ? String(userAnswers[q.id]) : '',
  }));

  const instruction = `Bạn là giảng viên Đại học Bách Khoa TP.HCM đang chấm bài và giải chi tiết đề thi "${exam.title}".
Dưới đây là danh sách câu hỏi và bài làm của sinh viên (JSON). Hãy TỰ GIẢI chính xác TỪNG CÂU HỎI và chấm điểm bài làm của sinh viên.

Trả về JSON hợp lệ theo đúng cấu trúc:
{
  "totalEarned": 7.5,
  "totalPossible": 10,
  "summary": "Nhận xét ngắn gọn 1-2 câu về kết quả làm bài.",
  "studyTips": "Gợi ý ôn tập cụ thể những phần sinh viên làm sai hoặc bỏ trống.",
  "results": [
    {
      "id": "q-1",
      "correctAnswer": "Đáp án đúng ngắn gọn (VD: B hoặc x = 2)",
      "status": "correct" | "partial" | "incorrect" | "unanswered",
      "earnedPoints": 1,
      "maxPoints": 1,
      "explanation": "Lời giải từng bước rõ ràng, dễ hiểu bằng tiếng Việt. Mọi công thức toán học viết bằng LaTeX với $...$ hoặc $$...$$."
    }
  ]
}

Quy tắc:
- Phải giải đầy đủ TẤT CẢ các câu hỏi trong đề (kể cả câu sinh viên bỏ trống).
- Với câu trắc nghiệm ("mcq"), đối chiếu chính xác mã đáp án (A/B/C/D) và giải thích tại sao đúng.
- Với câu tự luận ("essay") hoặc điền đáp số ("short"), chấm linh hoạt theo ý đúng ("correct", "partial", "incorrect") và trình bày bài giải mẫu hoàn chỉnh.`;

  const parsed = await callGeminiJson(
    apiKey,
    [
      { text: instruction },
      { text: JSON.stringify(payload) },
    ],
    fetchImpl
  );

  const resultsById = new Map();
  if (Array.isArray(parsed.results)) {
    for (const r of parsed.results) {
      resultsById.set(r.id, r);
    }
  }

  let totalEarned = 0;
  let totalPossible = 0;
  const normalizedResults = exam.questions.map((q) => {
    const r = resultsById.get(q.id) || {};
    const maxPoints = Number(q.points) || 1;
    const earnedPoints = Math.max(0, Math.min(maxPoints, Number(r.earnedPoints) || 0));
    totalEarned += earnedPoints;
    totalPossible += maxPoints;
    const studentAns = userAnswers && userAnswers[q.id] != null ? String(userAnswers[q.id]).trim() : '';
    const status = ['correct', 'partial', 'incorrect', 'unanswered'].includes(r.status)
      ? r.status
      : (studentAns ? 'incorrect' : 'unanswered');
    return {
      id: q.id,
      number: q.number,
      studentAnswer: studentAns,
      correctAnswer: String(r.correctAnswer || '').trim(),
      status,
      earnedPoints,
      maxPoints,
      explanation: String(r.explanation || 'Chưa có lời giải chi tiết.').trim(),
    };
  });

  return {
    totalEarned: Math.round(totalEarned * 100) / 100,
    totalPossible: Math.round(totalPossible * 100) / 100,
    score10: totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) / 10 : 0,
    summary: String(parsed.summary || '').trim(),
    studyTips: String(parsed.studyTips || '').trim(),
    results: normalizedResults,
  };
}

module.exports = {
  GEMINI_MODEL,
  createAiKeyVault,
  buildPartsFromFiles,
  parseJsonResponse,
  extractExamWithAi,
  solveAndGradeExamWithAi,
};
