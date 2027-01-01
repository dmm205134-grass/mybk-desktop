'use strict';

/**
 * Stage 4: BK-LMS Course Chapter Organizer & Persistent Course Materials Store (`course-materials.json`)
 * - On-demand DOM extraction using shared `lmsCoursePage` selectors from selector-config.js
 * - Strict resource classification (`pdf | assignment | quiz | link | notice`)
 * - Optional Gemini AI chapter organizer with strict JSON validation & URL grounding
 * - Never bulk-downloads files or crawls in the background
 */

const fs = require('fs');
const path = require('path');
const { DEFAULT_LMS_COURSE_PAGE_SELECTORS } = require('./selector-config');
const { callGeminiJson } = require('./ai-client');

const COURSE_MATERIALS_SCHEMA_VERSION = 1;
const VALID_RESOURCE_TYPES = Object.freeze(['pdf', 'assignment', 'quiz', 'link', 'notice']);

function cleanText(str) {
  return String(str == null ? '' : str)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeHttpUrl(rawUrl) {
  const s = cleanText(rawUrl);
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractCourseCodeFromText(text = '', pageUrl = '') {
  const combined = `${cleanText(text)} ${cleanText(pageUrl)}`;
  const match = combined.match(/\b([A-Z]{2}\d{4})\b/i);
  if (match) return match[1].toUpperCase();
  const idMatch = String(pageUrl || '').match(/[?&]id=(\d+)/i);
  if (idMatch) return `LMS_${idMatch[1]}`;
  return '';
}

function classifyResourceType({ url = '', title = '', modType = '' } = {}) {
  const u = cleanText(url).toLowerCase();
  const t = cleanText(title).toLowerCase();
  const m = cleanText(modType).toLowerCase();

  if (m.includes('assign') || u.includes('/mod/assign/') || /\b(assignment|bai tap|bài tập|nop bai|nộp bài|homework|lab\s*\d|project|đồ án)\b/i.test(t)) {
    return 'assignment';
  }
  if (m.includes('quiz') || u.includes('/mod/quiz/') || /\b(quiz|kiem tra|kiểm tra|trac nghiem|trắc nghiệm|midterm|final exam|test\s*\d)\b/i.test(t)) {
    return 'quiz';
  }
  if (
    m.includes('forum') ||
    m.includes('label') ||
    u.includes('/mod/forum/') ||
    /\b(thong bao|thông báo|announcement|announcements|forum|diễn đàn|tin tức|notice)\b/i.test(t)
  ) {
    return 'notice';
  }
  if (
    m.includes('resource') ||
    m.includes('folder') ||
    u.includes('/mod/resource/') ||
    u.includes('/mod/folder/') ||
    /\.(pdf|pptx?|docx?|zip|rar)\b/i.test(u) ||
    /\.(pdf|pptx?|docx?)\b|\b(slide|slides|bai giang|bài giảng|lecture|giao trinh|giáo trình|tailieu|tài liệu|handout|chương|chapter)\b/i.test(t)
  ) {
    return 'pdf';
  }
  return 'link';
}

function buildLmsCourseScanScript(selectors = null) {
  const s = selectors && typeof selectors === 'object' ? selectors : {};
  const cp = s.lmsCoursePage && typeof s.lmsCoursePage === 'object' ? s.lmsCoursePage : {};

  const safeHeader = JSON.stringify(cp.courseHeader || DEFAULT_LMS_COURSE_PAGE_SELECTORS.courseHeader);
  const safeBreadcrumb = JSON.stringify(cp.breadcrumbCourse || DEFAULT_LMS_COURSE_PAGE_SELECTORS.breadcrumbCourse);
  const safeSectionContainer = JSON.stringify(cp.sectionContainer || DEFAULT_LMS_COURSE_PAGE_SELECTORS.sectionContainer);
  const safeSectionTitle = JSON.stringify(cp.sectionTitle || DEFAULT_LMS_COURSE_PAGE_SELECTORS.sectionTitle);
  const safeSectionSummary = JSON.stringify(cp.sectionSummary || DEFAULT_LMS_COURSE_PAGE_SELECTORS.sectionSummary);
  const safeActivityItem = JSON.stringify(cp.activityItem || DEFAULT_LMS_COURSE_PAGE_SELECTORS.activityItem);
  const safeActivityTitle = JSON.stringify(cp.activityTitle || DEFAULT_LMS_COURSE_PAGE_SELECTORS.activityTitle);
  const safeActivityLink = JSON.stringify(cp.activityLink || DEFAULT_LMS_COURSE_PAGE_SELECTORS.activityLink);
  const safeActivityDates = JSON.stringify(cp.activityDates || DEFAULT_LMS_COURSE_PAGE_SELECTORS.activityDates);

  return `(() => {
    try {
      const clean = (v) => String(v == null ? '' : v).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
      const getText = (el) => clean(el ? (el.innerText || el.textContent || '') : '');
      const getAttr = (el, name) => (el && typeof el.getAttribute === 'function' ? el.getAttribute(name) : null);

      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const pageTitle = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';
      const headerEl = document.querySelector(${safeHeader});
      const breadcrumbEl = document.querySelector(${safeBreadcrumb});

      const courseHeader = getText(headerEl);
      const breadcrumbTitle = getText(breadcrumbEl);

      const rawSections = [];
      const seenSections = new Set();
      const sectionNodes = Array.from(document.querySelectorAll(${safeSectionContainer}));

      for (const sec of sectionNodes) {
        if (!sec || seenSections.has(sec)) continue;
        seenSections.add(sec);

        const titleEl = sec.querySelector(${safeSectionTitle});
        const summaryEl = sec.querySelector(${safeSectionSummary});
        const actNodes = Array.from(sec.querySelectorAll(${safeActivityItem}));

        const items = [];
        const seenAct = new Set();
        for (const act of actNodes) {
          if (!act || seenAct.has(act)) continue;
          seenAct.add(act);

          const linkEl = act.querySelector(${safeActivityLink});
          const titleNode = act.querySelector(${safeActivityTitle}) || linkEl;
          let rawTitle = getText(titleNode);
          // Strip Moodle screen-reader suffixes like "File", "Assignment", "URL"
          rawTitle = rawTitle.replace(/\\s+(File|Assignment|Quiz|URL|Forum|Page|Folder|Tệp tin|Bài tập|Trắc nghiệm)$/i, '').trim();
          const url = linkEl ? clean(getAttr(linkEl, 'href') || linkEl.href || '') : '';
          const dateEl = act.querySelector(${safeActivityDates});
          const dateText = getText(dateEl);
          const cls = String(act.className || '');
          const modMatch = cls.match(/modtype_([a-z0-9_]+)/i);
          const modType = modMatch ? modMatch[1].toLowerCase() : '';

          if (!rawTitle && !url) continue;
          items.push({
            title: rawTitle || url,
            url,
            modType,
            deadline: dateText,
          });
        }

        const sectionTitle = getText(titleEl);
        const sectionSummary = getText(summaryEl);
        if (sectionTitle || items.length > 0) {
          rawSections.push({
            title: sectionTitle,
            summary: sectionSummary,
            items,
          });
        }
      }

      return {
        ok: true,
        pageUrl,
        pageTitle,
        courseHeader,
        breadcrumbTitle,
        rawSections,
        scannedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function normalizeDeadlineText(raw) {
  const s = cleanText(raw);
  if (!s) return '';
  // Extract "Due: ..." / "Hạn nộp: ..." / date strings cleanly
  const dueMatch = s.match(/(?:due|hạn\s*nộp|closes|đóng|deadline)\s*:?\s*([^\n|;]{4,80})/i);
  if (dueMatch) return cleanText(dueMatch[1]).slice(0, 80);
  if (/\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 80);
  }
  return '';
}

function detectScatteredCourse(chapters = []) {
  const totalItems = chapters.reduce((sum, ch) => sum + ((ch.items && ch.items.length) || 0), 0);
  if (totalItems < 3) return false;
  if (chapters.length <= 1 && totalItems >= 4) return true;
  const genericCount = chapters.filter((ch) =>
    /^(general|chung|tổng quan|topic\s*\d+|chủ đề\s*\d+|tuần\s*\d+|week\s*\d+|section\s*\d+)$/i.test(cleanText(ch.title))
  ).length;
  return chapters.length > 0 && genericCount / chapters.length >= 0.5;
}

function normalizeCourseMaterialsPayload(raw, { fallbackCourseCode = '', fallbackCourseName = '' } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu quét trang môn học BK-LMS không hợp lệ.');
  }
  const pageUrl = isSafeHttpUrl(raw.pageUrl) ? cleanText(raw.pageUrl) : '';
  const rawTitle = cleanText(raw.courseHeader || raw.breadcrumbTitle || raw.pageTitle || fallbackCourseName);
  const cleanedName = rawTitle
    .replace(/^Course\s*:\s*/i, '')
    .replace(/\s*\|\s*BK-?LMS.*$/i, '')
    .trim();

  const courseCode =
    cleanText(fallbackCourseCode).toUpperCase() ||
    extractCourseCodeFromText(`${raw.courseHeader || ''} ${raw.breadcrumbTitle || ''} ${raw.pageTitle || ''}`, pageUrl) ||
    'LMS_COURSE';

  const courseName = cleanedName || courseCode;
  const rawSections = Array.isArray(raw.rawSections) ? raw.rawSections : [];

  const chapters = [];
  for (let i = 0; i < rawSections.length; i += 1) {
    const sec = rawSections[i];
    if (!sec || typeof sec !== 'object') continue;
    const rawItems = Array.isArray(sec.items) ? sec.items : [];
    const items = [];
    const seenKeys = new Set();

    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const title = cleanText(it.title);
      const url = isSafeHttpUrl(it.url) ? cleanText(it.url) : '';
      if (!title && !url) continue;
      const key = `${url.toLowerCase()}|${title.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      items.push({
        title: title || url,
        type: VALID_RESOURCE_TYPES.includes(it.type)
          ? it.type
          : classifyResourceType({ url, title, modType: it.modType }),
        url,
        deadline: normalizeDeadlineText(it.deadline || ''),
      });
    }

    const secTitle = cleanText(sec.title) || `Mục ${chapters.length + 1}`;
    const secSummary = cleanText(sec.summary).slice(0, 320);
    if (items.length === 0 && !secSummary) continue;

    chapters.push({
      index: chapters.length + 1,
      title: secTitle,
      summary: secSummary,
      items,
    });
  }

  return {
    courseCode,
    courseName,
    courseUrl: pageUrl,
    updatedAt: raw.scannedAt || new Date().toISOString(),
    organizedByAi: false,
    isScattered: detectScatteredCourse(chapters),
    chapters,
  };
}

function validateOrganizedCourseMaterials(input, fallbackMeta = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Dữ liệu chương học không phải đối tượng JSON hợp lệ.');
  }

  const courseCode = cleanText(input.courseCode || fallbackMeta.courseCode).toUpperCase();
  if (!courseCode) {
    throw new Error('Thiếu mã môn học (courseCode).');
  }
  const courseName = cleanText(input.courseName || fallbackMeta.courseName) || courseCode;
  const courseUrl = isSafeHttpUrl(input.courseUrl || fallbackMeta.courseUrl)
    ? cleanText(input.courseUrl || fallbackMeta.courseUrl)
    : '';
  const updatedAt = cleanText(input.updatedAt) || new Date().toISOString();

  if (!Array.isArray(input.chapters) || input.chapters.length === 0) {
    throw new Error('Danh sách chapters phải là mảng không rỗng.');
  }

  // Optional URL allowlist from original scanned items so AI cannot hallucinate arbitrary URLs
  const allowedUrls = fallbackMeta.allowedUrls instanceof Set ? fallbackMeta.allowedUrls : null;

  const chapters = [];
  for (let i = 0; i < input.chapters.length; i += 1) {
    const ch = input.chapters[i];
    if (!ch || typeof ch !== 'object') {
      throw new Error(`Chương thứ ${i + 1} không hợp lệ.`);
    }
    const title = cleanText(ch.title);
    if (!title) {
      throw new Error(`Chương thứ ${i + 1} thiếu tiêu đề.`);
    }
    const summary = cleanText(ch.summary || '').slice(0, 400);
    const rawItems = Array.isArray(ch.items) ? ch.items : [];
    const items = [];

    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const itemTitle = cleanText(it.title);
      if (!itemTitle) continue;
      let itemUrl = isSafeHttpUrl(it.url) ? cleanText(it.url) : '';
      if (allowedUrls && itemUrl && !allowedUrls.has(itemUrl)) {
        itemUrl = '';
      }
      const rawType = cleanText(it.type).toLowerCase();
      const type = VALID_RESOURCE_TYPES.includes(rawType)
        ? rawType
        : classifyResourceType({ url: itemUrl, title: itemTitle });
      items.push({
        title: itemTitle,
        type,
        url: itemUrl,
        deadline: cleanText(it.deadline || '').slice(0, 80),
      });
    }

    chapters.push({
      index: Number.isInteger(ch.index) && ch.index >= 1 ? ch.index : chapters.length + 1,
      title,
      summary,
      items,
    });
  }

  // Re-index sequentially 1..N
  chapters.sort((a, b) => a.index - b.index);
  chapters.forEach((ch, idx) => {
    ch.index = idx + 1;
  });

  return {
    courseCode,
    courseName,
    courseUrl,
    updatedAt,
    organizedByAi: Boolean(input.organizedByAi),
    isScattered: detectScatteredCourse(chapters),
    chapters,
  };
}

async function organizeCourseWithAi({ apiKey, courseData, fetchImpl = global.fetch } = {}) {
  if (!courseData || typeof courseData !== 'object' || !Array.isArray(courseData.chapters)) {
    throw new Error('Chưa có dữ liệu môn học để AI sắp xếp.');
  }

  const allItems = [];
  const allowedUrls = new Set();
  for (const ch of courseData.chapters) {
    for (const it of (ch.items || [])) {
      allItems.push({
        section: ch.title,
        title: it.title,
        type: it.type,
        url: it.url || '',
        deadline: it.deadline || '',
      });
      if (it.url) allowedUrls.add(it.url);
    }
  }

  if (allItems.length === 0) {
    throw new Error('Môn học này chưa có tài liệu/hoạt động nào để sắp xếp.');
  }

  const systemInstruction =
    'Bạn là trợ lý tổ chức học liệu cho sinh viên ĐH Bách Khoa TP.HCM (HCMUT). ' +
    'Nhiệm vụ: gom nhóm danh sách tài liệu BK-LMS rời rạc thành các chương học logic (Chương 0: Thông tin chung & Thông báo, Chương 1, Chương 2...). ' +
    'BẮT BUỘC giữ nguyên chính xác tuyệt đối trường "url" và "deadline" gốc của từng tài liệu (không bịa URL), chỉ phân loại "type" trong tập ["pdf","assignment","quiz","link","notice"]. ' +
    'Trả về DUY NHẤT JSON hợp lệ theo schema: { "courseCode": string, "courseName": string, "updatedAt": ISOString, "chapters": [{ "index": number, "title": string, "summary": string, "items": [{ "title": string, "type": "pdf"|"assignment"|"quiz"|"link"|"notice", "url": string, "deadline": string }] }] }.';

  const userPrompt =
    `Môn học: ${courseData.courseCode} - ${courseData.courseName}\n` +
    `Danh sách tài liệu gốc (${allItems.length} mục):\n` +
    JSON.stringify(allItems.slice(0, 120), null, 2);

  const aiRes = await callGeminiJson({
    apiKey,
    systemInstruction,
    parts: [{ text: userPrompt }],
    temperature: 0.2,
    maxOutputTokens: 8192,
    fetchImpl,
  });

  const validated = validateOrganizedCourseMaterials(
    {
      ...(aiRes.data || {}),
      courseCode: courseData.courseCode,
      courseName: (aiRes.data && aiRes.data.courseName) || courseData.courseName,
      courseUrl: courseData.courseUrl,
      updatedAt: new Date().toISOString(),
      organizedByAi: true,
    },
    {
      courseCode: courseData.courseCode,
      courseName: courseData.courseName,
      courseUrl: courseData.courseUrl,
      allowedUrls,
    }
  );

  return {
    ok: true,
    model: aiRes.model || '',
    course: validated,
  };
}

function createCourseMaterialsStore(baseDir) {
  const filePath = path.join(baseDir, 'course-materials.json');

  function makeEmptyDb() {
    return {
      schemaVersion: COURSE_MATERIALS_SCHEMA_VERSION,
      courses: {},
    };
  }

  function loadDb() {
    try {
      if (!fs.existsSync(filePath)) return makeEmptyDb();
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || !parsed.courses || typeof parsed.courses !== 'object') {
        return makeEmptyDb();
      }
      return {
        schemaVersion: COURSE_MATERIALS_SCHEMA_VERSION,
        courses: parsed.courses,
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
    return loadDb().courses;
  }

  function getCourse(courseCode) {
    const key = cleanText(courseCode).toUpperCase();
    if (!key) return null;
    const db = loadDb();
    return db.courses[key] || null;
  }

  function upsertCourse(courseData) {
    const validated = validateOrganizedCourseMaterials(courseData);
    const db = loadDb();
    db.courses[validated.courseCode] = validated;
    persist(db);
    return { course: validated, courses: db.courses };
  }

  function deleteCourse(courseCode) {
    const key = cleanText(courseCode).toUpperCase();
    const db = loadDb();
    delete db.courses[key];
    persist(db);
    return db.courses;
  }

  return {
    filePath,
    getAll,
    getCourse,
    upsertCourse,
    deleteCourse,
  };
}

module.exports = {
  COURSE_MATERIALS_SCHEMA_VERSION,
  VALID_RESOURCE_TYPES,
  extractCourseCodeFromText,
  classifyResourceType,
  buildLmsCourseScanScript,
  normalizeCourseMaterialsPayload,
  validateOrganizedCourseMaterials,
  organizeCourseWithAi,
  createCourseMaterialsStore,
};
