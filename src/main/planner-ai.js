/**
 * Academic Study Planner AI Engine powered by shared ai-client.js:
 * 1. summarizeCourseWithAi: 2-layer course overview + BK-LMS/slide summary
 * 2. generateRoadmapWithAi: Track-aware 8-semester TKVM K2024 roadmap
 * 3. extractPortalPageWithAi: Tier-2 on-demand DOM text -> structured JSON parser
 * 4. analyzeDkmhWithAi: ĐKMH schedule option ranking commentary & registration tips
 */
const fs = require('fs');
const path = require('path');
const { callGeminiJson } = require('./ai-client');
const { COURSES, CAREER_TRACKS, CURRICULUM_META } = require('./curriculum-data');

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function buildFileParts(filePaths = []) {
  const parts = [];
  for (const fp of filePaths || []) {
    if (!fp || !fs.existsSync(fp)) continue;
    const ext = path.extname(fp).toLowerCase();
    const mime = MIME_BY_EXT[ext];
    try {
      if (mime) {
        const b64 = fs.readFileSync(fp).toString('base64');
        parts.push({ inlineData: { mimeType: mime, data: b64 } });
      } else {
        const text = fs.readFileSync(fp, 'utf8').slice(0, 24000);
        parts.push({ text: `--- FILE: ${path.basename(fp)} ---\n${text}` });
      }
    } catch {
      // Skip unreadable file
    }
  }
  return parts;
}

async function summarizeCourseWithAi({
  apiKey,
  course = {},
  lmsData = null,
  files = [],
  fetchImpl = global.fetch,
} = {}) {
  const code = String(course.code || '').toUpperCase();
  const name = course.name || code;
  const promptText = [
    `Hãy tóm tắt môn học ĐHBK TP.HCM (ngành Thiết kế Vi mạch K2024):`,
    `- Mã môn: ${code} | Tên: ${name} | Tín chỉ: ${course.credits || 3}`,
    course.prerequisites && course.prerequisites.length
      ? `- Tiên quyết/Song hành: ${course.prerequisites.map((p) => `${p.code}(${p.type})`).join(', ')}`
      : '',
    lmsData ? `- Dữ liệu thực tế từ BK-LMS: ${JSON.stringify(lmsData).slice(0, 6000)}` : '',
    `Trả về JSON duy nhất với cấu trúc:`,
    `{`,
    `  "courseCode": "${code}",`,
    `  "overview": "Tóm tắt cốt lõi môn học (2-4 câu súc tích bằng tiếng Việt)",`,
    `  "difficulty": "Dễ | Trung bình | Khó | Rất nặng",`,
    `  "keyTopics": ["Chủ đề 1", "Chủ đề 2", "..."],`,
    `  "studyTips": ["Mẹo học & ôn thi hiệu quả 1", "..."],`,
    `  "lmsDigest": { "activeWeeks": 0, "upcomingDeadlines": [], "notes": "" }`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n');

  const parts = [{ text: promptText }, ...buildFileParts(files)];
  const res = await callGeminiJson({
    apiKey,
    parts,
    systemInstruction: 'Bạn là cố vấn học tập chuyên ngành Thiết kế Vi mạch (HCMUT). Chỉ trả về JSON hợp lệ bằng tiếng Việt.',
    temperature: 0.25,
    maxOutputTokens: 4096,
    fetchImpl,
  });

  return {
    ...(res.data || {}),
    courseCode: (res.data && res.data.courseCode) || code,
    model: res.model,
    updatedAt: new Date().toISOString(),
  };
}

async function generateRoadmapWithAi({
  apiKey,
  progressSummary = {},
  completedCodes = [],
  enrolledCodes = [],
  track = 'balanced',
  targetCreditsPerTerm = 17,
  goal = '',
  fetchImpl = global.fetch,
} = {}) {
  const trackInfo = CAREER_TRACKS[track] || CAREER_TRACKS.balanced || { label: track };
  const remainingCatalog = COURSES.filter(
    (c) => !completedCodes.includes(c.code)
  ).map((c) => ({
    code: c.code,
    name: c.name,
    sem: c.semester,
    tc: c.credits,
    group: c.electiveGroup || null,
    prereq: c.prerequisites || [],
  }));

  const promptText = [
    `Lập lộ trình học cá nhân cho sinh viên ngành ${CURRICULUM_META.majorCode} ${CURRICULUM_META.cohort} (tổng ${CURRICULUM_META.totalRequiredCredits} TC).`,
    `- Định hướng: ${track} (${trackInfo.label || ''})`,
    `- Mục tiêu tín chỉ/kỳ: ~${targetCreditsPerTerm} TC`,
    goal ? `- Mục tiêu riêng: ${goal}` : '',
    `- Tiến độ hiện tại: ${JSON.stringify(progressSummary)}`,
    `- Đã hoàn thành: ${JSON.stringify(completedCodes)}`,
    `- Đang học: ${JSON.stringify(enrolledCodes)}`,
    `- Danh sách môn còn lại (kèm TQ/SHT/KN): ${JSON.stringify(remainingCatalog).slice(0, 14000)}`,
    `Yêu cầu: Tôn trọng tuyệt đối điều kiện tiên quyết (TQ), không xếp môn vào trước môn TQ của nó, cân bằng tải tín chỉ mỗi kỳ, cảnh báo nút cổ chai Đồ án 1/2/Tốt nghiệp.`,
    `Trả về JSON duy nhất:`,
    `{`,
    `  "track": "${track}",`,
    `  "summary": "Nhận xét tổng quan lộ trình",`,
    `  "semesters": [`,
    `    { "semester": "HK kế tiếp", "courses": ["EE3201", "..."], "totalCredits": 16, "notes": "Lý do chọn" }`,
    `  ],`,
    `  "warnings": ["Cảnh báo tiên quyết / nút cổ chai nếu có"]`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiJson({
    apiKey,
    parts: [{ text: promptText }],
    systemInstruction: 'Bạn là cố vấn học vụ HCMUT Thiết kế Vi mạch. Chỉ trả về JSON hợp lệ bằng tiếng Việt.',
    temperature: 0.25,
    maxOutputTokens: 8192,
    fetchImpl,
  });

  return {
    ...(res.data || {}),
    track: (res.data && res.data.track) || track,
    model: res.model,
    generatedAt: new Date().toISOString(),
  };
}

async function extractPortalPageWithAi({
  apiKey,
  portalId = 'stinfo',
  pageUrl = '',
  pageText = '',
  fetchImpl = global.fetch,
} = {}) {
  const promptText = [
    `Trích xuất dữ liệu học vụ từ văn bản trang web HCMUT (${portalId} — ${pageUrl}).`,
    `Chỉ trích xuất những thông tin thực sự có trong văn bản bên dưới, không bịa đặt.`,
    `Trả về JSON duy nhất với các mảng có thể rỗng:`,
    `{`,
    `  "portalId": "${portalId}",`,
    `  "profile": { "name": "", "studentId": "", "major": "" },`,
    `  "transcript": [{ "code": "MT1003", "name": "", "credits": 4, "grade10": 8.5, "status": "completed" }],`,
    `  "timetable": [{ "courseCode": "EE3201", "courseName": "", "group": "L01", "day": 2, "startPeriod": 2, "endPeriod": 4, "room": "" }],`,
    `  "exams": [{ "courseCode": "EE3201", "title": "", "date": "2027-05-20", "time": "07:30", "room": "" }],`,
    `  "deadlines": [{ "courseCode": "EE3201", "title": "", "dueAt": "2027-01-10T23:59:00+07:00" }],`,
    `  "dkmhWindows": [{ "name": "", "startAt": "", "endAt": "" }],`,
    `  "dkmhSections": [{ "courseCode": "EE3201", "group": "L01", "day": 2, "startPeriod": 2, "endPeriod": 4, "room": "", "lecturer": "", "campus": "CS1" }]`,
    `}`,
    `--- NỘI DUNG TRANG ---`,
    String(pageText || '').slice(0, 18000),
  ].join('\n');

  const res = await callGeminiJson({
    apiKey,
    parts: [{ text: promptText }],
    systemInstruction: 'Bạn là bộ trích xuất dữ liệu học vụ HCMUT chính xác. Chỉ trả về JSON hợp lệ.',
    temperature: 0.1,
    maxOutputTokens: 8192,
    fetchImpl,
  });

  return {
    ...(res.data || {}),
    portalId: (res.data && res.data.portalId) || portalId,
    model: res.model,
  };
}

async function analyzeDkmhWithAi({
  apiKey,
  options = [],
  bottlenecks = [],
  preferences = {},
  fetchImpl = global.fetch,
} = {}) {
  const promptText = [
    `Phân tích các phương án Thời khóa biểu ĐKMH sau cho sinh viên HCMUT Thiết kế Vi mạch:`,
    `- Các phương án xếp lịch: ${JSON.stringify(options).slice(0, 8000)}`,
    `- Môn nút cổ chai cần ưu tiên: ${JSON.stringify(bottlenecks)}`,
    `- Sở thích sinh viên: ${JSON.stringify(preferences)}`,
    `Trả về JSON duy nhất:`,
    `{`,
    `  "recommendedOptionId": "opt-1",`,
    `  "commentary": "Nhận xét so sánh ngắn gọn ưu/nhược điểm từng phương án bằng tiếng Việt",`,
    `  "tips": ["Mẹo săn lớp ĐKMH ưu tiên môn nào trước", "..."]`,
    `}`,
  ].join('\n');

  const res = await callGeminiJson({
    apiKey,
    parts: [{ text: promptText }],
    systemInstruction: 'Bạn là cố vấn ĐKMH HCMUT. Chỉ trả về JSON hợp lệ bằng tiếng Việt.',
    temperature: 0.25,
    maxOutputTokens: 4096,
    fetchImpl,
  });

  return {
    ...(res.data || {}),
    model: res.model,
  };
}

module.exports = {
  summarizeCourseWithAi,
  generateRoadmapWithAi,
  extractPortalPageWithAi,
  analyzeDkmhWithAi,
};
