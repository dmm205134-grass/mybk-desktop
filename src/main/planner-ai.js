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
  learningAnalysis = null,
  learningProfile = null,
  customRoadmapRules = null,
  deterministicPlan = null,
  fetchImpl = global.fetch,
} = {}) {
  const trackInfo = Array.isArray(CAREER_TRACKS)
    ? (CAREER_TRACKS.find((t) => t && t.id === track) || CAREER_TRACKS[0] || { label: track })
    : (CAREER_TRACKS[track] || CAREER_TRACKS.balanced || { label: track });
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
    `Lập lộ trình học CÁ NHÂN HÓA cho sinh viên ngành ${CURRICULUM_META.majorCode} ${CURRICULUM_META.cohort} (tổng ${CURRICULUM_META.totalRequiredCredits} TC).`,
    `LƯU Ý QUAN TRỌNG: Sinh viên KHÔNG học cứng theo khung 8 học kỳ mẫu của CTĐT — hãy tối ưu theo phong cách học thực tế và quy tắc cá nhân dưới đây, chỉ giữ cứng điều kiện Tiên quyết (TQ) và Song hành (SHT).`,
    `- Định hướng: ${track} (${trackInfo.label || ''})`,
    `- Mục tiêu tín chỉ/kỳ chính: ~${targetCreditsPerTerm} TC`,
    goal ? `- Mục tiêu / ghi chú riêng của sinh viên: ${goal}` : '',
    learningProfile ? `- Hồ sơ phong cách học tùy chỉnh: ${JSON.stringify(learningProfile)}` : '',
    learningAnalysis ? `- Phân tích tự động từ lịch sử học thật: ${JSON.stringify({
      avgCreditsPerMainTerm: learningAnalysis.avgCreditsPerMainTerm,
      usesSummerTerm: learningAnalysis.usesSummerTerm,
      inferredGenEdStrategy: learningAnalysis.inferredGenEdStrategy,
      strongestDomain: learningAnalysis.strongestDomain,
      weakestDomain: learningAnalysis.weakestDomain,
      retakeCandidates: (learningAnalysis.retakeCandidates || []).slice(0, 5),
      nonCurriculumCourses: (learningAnalysis.nonCurriculumCourses || []).slice(0, 8),
    })}` : '',
    customRoadmapRules ? `- Quy tắc ghim/dời môn, cải thiện & môn ngoài khung: ${JSON.stringify(customRoadmapRules)}` : '',
    deterministicPlan && Array.isArray(deterministicPlan.semesters)
      ? `- Khung lộ trình đã kiểm tra sạch TQ/SHT (làm chuẩn để tinh chỉnh & giải thích): ${JSON.stringify(deterministicPlan.semesters.map((s) => ({ semester: s.semester, courses: s.courses, totalCredits: s.totalCredits }))).slice(0, 4000)}`
      : '',
    `- Tiến độ hiện tại: ${JSON.stringify(progressSummary)}`,
    `- Đã hoàn thành: ${JSON.stringify(completedCodes)}`,
    `- Đang học: ${JSON.stringify(enrolledCodes)}`,
    `- Danh sách môn còn lại (kèm TQ/SHT/KN): ${JSON.stringify(remainingCatalog).slice(0, 11000)}`,
    `Yêu cầu: Tôn trọng tuyệt đối điều kiện tiên quyết (TQ), tôn trọng các môn sinh viên đã ghim, hỗ trợ học kỳ Hè (HKx3) nếu được bật, giữ môn ngoài khung & môn cải thiện, và cảnh báo nút cổ chai Đồ án 1/2/Tốt nghiệp.`,
    `Trả về JSON duy nhất:`,
    `{`,
    `  "track": "${track}",`,
    `  "summary": "Nhận xét tổng quan lộ trình theo đúng phong cách học của sinh viên",`,
    `  "styleAdvice": ["Lời khuyên tối ưu theo thói quen học & thế mạnh 1", "..."],`,
    `  "semesters": [`,
    `    { "semester": "HK kế tiếp", "courses": ["EE3201", "..."], "totalCredits": 16, "notes": "Lý do chọn phù hợp kiểu học" }`,
    `  ],`,
    `  "warnings": ["Cảnh báo tiên quyết / nút cổ chai nếu có"]`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiJson({
    apiKey,
    parts: [{ text: promptText }],
    systemInstruction: 'Bạn là cố vấn học vụ cá nhân hóa HCMUT Thiết kế Vi mạch. Luôn tối ưu theo phong cách học riêng của sinh viên và chỉ trả về JSON hợp lệ bằng tiếng Việt.',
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
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const currentYear = now.getFullYear();

  const promptText = [
    `Trích xuất dữ liệu học vụ từ văn bản trang web HCMUT (${portalId} — ${pageUrl}).`,
    `Ngày hiện tại là ${todayIso} (năm ${currentYear}).`,
    `QUY TẮC BẮT BUỘC:`,
    `1. Chỉ trích xuất thông tin thực sự có trong văn bản bên dưới, không bịa đặt.`,
    `2. Nếu ngày/tháng không ghi năm, hãy dùng đúng năm học hiện tại (${currentYear}) — TUYỆT ĐỐI KHÔNG tự tăng sang năm sau (${currentYear + 1}) nếu trang không ghi rõ năm ${currentYear + 1}.`,
    `3. Trường "courseCode" PHẢI là mã môn học chuẩn HCMUT gồm đúng 2 chữ cái + 4 chữ số (VD: EE3201, MT1003, PH1003). KHÔNG đưa mã lớp/nhóm như CC03, L01, DT01 vào "courseCode" (nếu không thấy mã 6 ký tự thì để "").`,
    `Trả về JSON duy nhất với các mảng có thể rỗng:`,
    `{`,
    `  "portalId": "${portalId}",`,
    `  "profile": { "name": "", "studentId": "", "major": "" },`,
    `  "transcript": [{ "code": "MT1003", "name": "", "credits": 4, "grade10": 8.5, "status": "completed", "semester": "HK251" }],`,
    `  "timetable": [{ "courseCode": "EE3201", "courseName": "", "group": "L01", "day": 2, "startPeriod": 2, "endPeriod": 4, "room": "" }],`,
    `  "exams": [{ "courseCode": "EE3201", "title": "", "date": "${todayIso}", "time": "07:30", "room": "" }],`,
    `  "deadlines": [{ "courseCode": "", "courseName": "", "title": "", "dueAt": "${todayIso}T23:59:00+07:00" }],`,
    `  "dkmhWindows": [{ "name": "", "startAt": "", "endAt": "" }],`,
    `  "dkmhSections": [{ "courseCode": "EE3201", "group": "L01", "day": 2, "startPeriod": 2, "endPeriod": 4, "room": "", "lecturer": "", "campus": "CS1" }]`,
    `}`,
    `--- NỘI DUNG TRANG ---`,
    String(pageText || '').slice(0, 18000),
  ].join('\n');

  const res = await callGeminiJson({
    apiKey,
    parts: [{ text: promptText }],
    systemInstruction: 'Bạn là bộ trích xuất dữ liệu học vụ HCMUT chính xác. Chỉ trả về JSON hợp lệ, giữ nguyên đúng ngày tháng thực tế trên trang.',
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
