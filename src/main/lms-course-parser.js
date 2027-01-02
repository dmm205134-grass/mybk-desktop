'use strict';

/**
 * Stage 4 + v6.1.0: BK-LMS Course Hub — Deep Per-File Reader & AI 5-Category Classifier (`course-materials.json`)
 * - On-demand DOM extraction using shared `lmsCoursePage` selectors from selector-config.js
 * - Strips Moodle UI noise (`Collapse all`, `Expand all`, screen-reader suffixes)
 * - Authenticated per-file deep content inspection (PDF FlateDecode/text parser, DOCX via mammoth, Moodle HTML + 1-hop resource resolution, bounded <6MB)
 * - 5 Canonical Learning Categories: `theory | exercises | reference | grades | notices`
 * - Gemini AI classification with strict grounding + smart offline local fallback + manual user recategorization
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const mammoth = require('mammoth');
const { DEFAULT_LMS_COURSE_PAGE_SELECTORS } = require('./selector-config');
const { callGeminiJson } = require('./ai-client');

const COURSE_MATERIALS_SCHEMA_VERSION = 2;
const VALID_RESOURCE_TYPES = Object.freeze(['pdf', 'assignment', 'quiz', 'link', 'notice']);
const VALID_CONTENT_CATEGORIES = Object.freeze(['theory', 'exercises', 'reference', 'grades', 'notices']);

const CONTENT_CATEGORY_META = Object.freeze({
  theory: Object.freeze({ key: 'theory', icon: '📘', label: 'Lý thuyết chính & Slide', order: 1 }),
  exercises: Object.freeze({ key: 'exercises', icon: '📝', label: 'Bài tập, Lab & Quiz', order: 2 }),
  reference: Object.freeze({ key: 'reference', icon: '🎬', label: 'Tài liệu tham khảo & Video', order: 3 }),
  grades: Object.freeze({ key: 'grades', icon: '📊', label: 'Điểm số & Thi cử', order: 4 }),
  notices: Object.freeze({ key: 'notices', icon: '📢', label: 'Thông báo & Khảo sát', order: 5 }),
});

function cleanText(str) {
  return String(str == null ? '' : str)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripMoodleNoise(raw) {
  let s = cleanText(raw);
  if (!s) return '';
  // Remove Moodle collapse/expand UI controls & screen-reader suffixes
  s = s
    .replace(/\b(collapse\s+all|expand\s+all|thu\s*gọn\s*tất\s*cả|mở\s*rộng\s*tất\s*cả)\b/gi, '')
    .replace(/\b(mark\s+as\s+done|done|to\s+do|add\s+an\s+activity\s+or\s+resource|jump\s+to\.{0,3})\b$/gi, '')
    .replace(/\s+(File|Assignment|Quiz|URL|Forum|Page|Folder|Feedback|Survey|Choice|Lesson|Book|Tệp\s*tin|Bài\s*tập|Trắc\s*nghiệm|Diễn\s*đàn|Trang|Thư\s*mục)$/i, '')
    .replace(/^[-–—•·:\s]+|[-–—•·:\s]+$/g, '')
    .trim();
  return cleanText(s);
}

function isPureMoodleNoiseTitle(str) {
  const s = cleanText(str).toLowerCase();
  if (!s) return true;
  return /^(collapse all|expand all|thu gọn tất cả|mở rộng tất cả|mark as done|done|to do|skip to main content|course dashboard|my courses)$/.test(s);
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

function isHcmutLmsUrl(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    const u = new URL(rawUrl);
    return /(^|\.)hcmut\.edu\.vn$/i.test(u.hostname);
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
    m.includes('feedback') ||
    m.includes('choice') ||
    u.includes('/mod/forum/') ||
    /\b(thong bao|thông báo|announcement|announcements|forum|diễn đàn|tin tức|notice|khảo sát|survey)\b/i.test(t)
  ) {
    return 'notice';
  }
  if (
    m.includes('resource') ||
    m.includes('folder') ||
    u.includes('/mod/resource/') ||
    u.includes('/mod/folder/') ||
    /\.(pdf|pptx?|docx?|xlsx?|zip|rar)\b/i.test(u) ||
    /\.(pdf|pptx?|docx?|xlsx?)\b|\b(slide|slides|bai giang|bài giảng|lecture|giao trinh|giáo trình|tailieu|tài liệu|handout|chương|chapter)\b/i.test(t)
  ) {
    return 'pdf';
  }
  return 'link';
}

function detectChapterTag(text = '') {
  const s = cleanText(text);
  if (!s) return '';
  const m = s.match(/\b(chương|chapter|ch\.|chuong|tuần|week|unit|bài|part|phần|module)\s*(\d{1,2})\b/i);
  if (m) {
    const label = /tuần|week/i.test(m[1]) ? 'Tuần' : (/bài|lesson/i.test(m[1]) ? 'Bài' : 'Chương');
    return `${label} ${m[2]}`;
  }
  if (/\b(giữa\s*kỳ|midterm|gk)\b/i.test(s)) return 'Giữa kỳ';
  if (/\b(cuối\s*kỳ|final|ck)\b/i.test(s)) return 'Cuối kỳ';
  if (/\b(lab|thí\s*nghiệm|thực\s*hành)\s*(\d{1,2})?\b/i.test(s)) {
    const lm = s.match(/\b(?:lab|thí\s*nghiệm|thực\s*hành)\s*(\d{1,2})\b/i);
    return lm ? `Lab ${lm[1]}` : 'Lab / TN';
  }
  return '';
}

function classifyItemCategoryLocal({
  title = '',
  section = '',
  url = '',
  type = '',
  modType = '',
  snippet = '',
  detectedFileType = '',
} = {}) {
  const t = cleanText(title);
  const sec = cleanText(section);
  const snip = cleanText(snippet);
  const u = cleanText(url).toLowerCase();
  const m = cleanText(modType).toLowerCase();
  const combinedTitle = `${t} ${sec}`;
  const combinedAll = `${t} ${sec} ${snip.slice(0, 400)}`;

  // 1. Grades & Exams (Điểm số & Thi cử)
  const mssvMatches = (snip.match(/\b2[0-6]\d{5}\b/g) || []).length;
  if (
    /\b(điểm|diem|bảng\s*điểm|bang\s*diem|score|scores|grade|grades|gradebook|kết\s*quả\s*thi|ket\s*qua\s*thi|điểm\s*quá\s*trình|điểm\s*giữa\s*kỳ|điểm\s*cuối\s*kỳ|đề\s*thi|de\s*thi|đáp\s*án|dap\s*an|solution\s*exam|midterm\s*exam|final\s*exam|lịch\s*thi|exam\s*schedule|chấm\s*điểm|rubric|phúc\s*khảo)\b/i.test(combinedTitle) ||
    (mssvMatches >= 3 && /\b(điểm|score|grade|tổng|total|btl|gk|ck|lab)\b/i.test(snip)) ||
    (detectedFileType === 'xlsx' && /\b(điểm|score|grade|kết\s*quả|danh\s*sách|mssv)\b/i.test(combinedAll))
  ) {
    return 'grades';
  }

  // 2. Exercises, Labs & Quizzes (Bài tập, Lab & Quiz)
  if (
    type === 'assignment' ||
    type === 'quiz' ||
    m.includes('assign') ||
    m.includes('quiz') ||
    u.includes('/mod/assign/') ||
    u.includes('/mod/quiz/') ||
    /\b(bài\s*tập|bai\s*tap|bt\s*\d+|btvn|btl|bài\s*tập\s*lớn|assignment|homework|hw\s*\d+|exercise|problem\s*set|tutorial|worksheet|lab\s*\d*|thí\s*nghiệm|thi\s*nghiem|thực\s*hành|thuc\s*hanh|quiz|trắc\s*nghiệm|kiểm\s*tra|nộp\s*bài|nop\s*bai|submit|project|đồ\s*án|do\s*an|mini\s*project)\b/i.test(combinedTitle)
  ) {
    return 'exercises';
  }

  // 3. Notices & Surveys (Thông báo & Khảo sát)
  if (
    type === 'notice' ||
    m.includes('forum') ||
    m.includes('feedback') ||
    m.includes('choice') ||
    m.includes('attendance') ||
    u.includes('/mod/forum/') ||
    u.includes('/mod/feedback/') ||
    u.includes('/mod/choice/') ||
    /\b(thông\s*báo|thong\s*bao|announcement|announcements|forum|diễn\s*đàn|khảo\s*sát|khao\s*sat|survey|feedback|poll|zalo|facebook|discord|google\s*meet|ms\s*teams|zoom|điểm\s*danh|attendance|đăng\s*ký\s*nhóm|chia\s*nhóm|group\s*selection|tin\s*tức|notice)\b/i.test(combinedTitle)
  ) {
    return 'notices';
  }

  // 4. Reference & Videos (Tài liệu tham khảo & Video)
  if (
    /(youtube\.com|youtu\.be|vimeo\.com|drive\.google\.com|github\.com|ieee\.org|arxiv\.org|coursera|mit\.edu)/i.test(u) ||
    detectedFileType === 'video' ||
    /\b(tham\s*khảo|tham\s*khao|reference|references|ref\b|video|record|recording|ghi\s*hình|bài\s*giảng\s*video|datasheet|manual|user\s*guide|ebook|textbook|sách\s*tham\s*khảo|đọc\s*thêm|extra\s*reading|sample\s*code|source\s*code|template|tool|cài\s*đặt|install|software|phần\s*mềm)\b/i.test(combinedTitle)
  ) {
    return 'reference';
  }

  // 5. Core Theory & Slides (Lý thuyết chính & Slide)
  if (
    /\b(slide|slides|bài\s*giảng|bai\s*giang|lecture|lec\s*\d*|chương|chuong|chapter|ch\s*\d+|lý\s*thuyết|ly\s*thuyet|theory|giáo\s*trình|giao\s*trinh|syllabus|đề\s*cương|de\s*cuong|outline|handout|tài\s*liệu\s*chính|notes|tóm\s*tắt|overview|introduction|tổng\s*quan)\b/i.test(combinedAll) ||
    detectedFileType === 'pdf' ||
    detectedFileType === 'pptx' ||
    detectedFileType === 'docx' ||
    type === 'pdf'
  ) {
    return 'theory';
  }

  return 'reference';
}

function summarizeSnippetLocal(item) {
  const snip = cleanText(item.snippet || '');
  if (snip.length >= 24) {
    return snip.slice(0, 140) + (snip.length > 140 ? '…' : '');
  }
  const sec = stripMoodleNoise(item.section || '');
  if (sec && sec.toLowerCase() !== cleanText(item.title || '').toLowerCase()) {
    return `Thuộc mục: ${sec}`;
  }
  return '';
}

/**
 * Pure Node CSP-safe PDF text snippet extractor.
 * Parses FlateDecode streams & raw text blocks for PDF text operators `(...) Tj` / `[...] TJ`.
 */
function decodePdfLiteralString(raw) {
  return String(raw || '')
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, ' ')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\([0-7]{1,3})/g, (_m, oct) => {
      const code = parseInt(oct, 8);
      return code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    });
}

function extractTextOpsFromPdfChunk(str, outParts, maxChars) {
  if (!str) return;
  let currentLen = outParts.reduce((s, p) => s + p.length, 0);
  if (currentLen >= maxChars) return;

  // Match (...) Tj
  const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m;
  while ((m = tjRe.exec(str)) !== null) {
    const decoded = decodePdfLiteralString(m[1]).replace(/[^\x20-\x7E\u00C0-\u1EF9]/g, ' ').trim();
    if (decoded.length >= 2) {
      outParts.push(decoded);
      currentLen += decoded.length + 1;
      if (currentLen >= maxChars) return;
    }
  }

  // Match [...] TJ
  const tjArrRe = /\[([^\]]{2,1200})\]\s*TJ/g;
  while ((m = tjArrRe.exec(str)) !== null) {
    const inner = m[1];
    const litRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let lm;
    const pieces = [];
    while ((lm = litRe.exec(inner)) !== null) {
      pieces.push(decodePdfLiteralString(lm[1]));
    }
    const joined = pieces.join('').replace(/[^\x20-\x7E\u00C0-\u1EF9]/g, ' ').trim();
    if (joined.length >= 2) {
      outParts.push(joined);
      currentLen += joined.length + 1;
      if (currentLen >= maxChars) return;
    }
  }
}

function extractPdfTextSnippet(buffer, maxChars = 650) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 16) return '';
  const outParts = [];
  const rawLatin1 = buffer.toString('latin1');

  // 1. Scan uncompressed text operators
  extractTextOpsFromPdfChunk(rawLatin1.slice(0, 260000), outParts, maxChars);

  // 2. Inflate FlateDecode streams (bounded to first 24 streams for speed)
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let sm;
  let count = 0;
  while ((sm = streamRe.exec(rawLatin1)) !== null && count < 24) {
    const curLen = outParts.reduce((s, p) => s + p.length, 0);
    if (curLen >= maxChars) break;
    count += 1;
    const slice = Buffer.from(sm[1], 'latin1');
    if (slice.length < 8 || slice.length > 1024 * 1024) continue;
    let inflated = null;
    try {
      inflated = zlib.inflateSync(slice);
    } catch {
      try {
        inflated = zlib.inflateRawSync(slice);
      } catch {
        inflated = null;
      }
    }
    if (inflated && inflated.length > 0) {
      extractTextOpsFromPdfChunk(inflated.toString('latin1'), outParts, maxChars);
    }
  }

  return cleanText(outParts.join(' ')).slice(0, maxChars);
}

async function extractDocxTextSnippet(buffer, maxChars = 650) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 32) return '';
  try {
    const res = await mammoth.extractRawText({ buffer });
    return cleanText((res && res.value) || '').slice(0, maxChars);
  } catch {
    return '';
  }
}

function extractMoodleHtmlSnippet(html, baseUrl = '', maxChars = 650) {
  const s = String(html || '');
  if (!s) return { snippet: '', embeddedFileUrl: '' };

  // Find 1-hop embedded pluginfile PDF/DOCX/PPTX/XLSX link if Moodle resource wrapper page
  let embeddedFileUrl = '';
  const linkRe = /(?:href|src)=["']([^"']*\/pluginfile\.php\/[^"']+\.(?:pdf|docx?|pptx?|xlsx?)(?:\?[^"']*)?)["']/i;
  const lm = s.match(linkRe);
  if (lm && lm[1]) {
    try {
      embeddedFileUrl = new URL(lm[1].replace(/&amp;/g, '&'), baseUrl || 'https://lms.hcmut.edu.vn').href;
    } catch {
      embeddedFileUrl = '';
    }
  }

  // Focus on main Moodle content region when available
  const mainMatch = s.match(/<(?:main|div[^>]+id=["']region-main["']|div[^>]+role=["']main["'])[\s\S]*$/i);
  const body = (mainMatch ? mainMatch[0] : s)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"');

  const snippet = stripMoodleNoise(body).slice(0, maxChars);
  return { snippet, embeddedFileUrl };
}

function detectFileTypeFromMeta(url = '', contentType = '', title = '') {
  const u = cleanText(url).toLowerCase();
  const ct = cleanText(contentType).toLowerCase();
  const t = cleanText(title).toLowerCase();
  if (ct.includes('application/pdf') || /\.pdf(\?|$)/i.test(u) || /\.pdf\b/i.test(t)) return 'pdf';
  if (ct.includes('wordprocessingml') || /\.docx(\?|$)/i.test(u) || /\.docx?\b/i.test(t)) return 'docx';
  if (ct.includes('presentationml') || /\.pptx?(\?|$)/i.test(u) || /\.pptx?\b/i.test(t)) return 'pptx';
  if (ct.includes('spreadsheetml') || /\.xlsx?(\?|$)/i.test(u) || /\.xlsx?\b/i.test(t)) return 'xlsx';
  if (ct.includes('video/') || /(youtube\.com|youtu\.be|vimeo\.com)/i.test(u)) return 'video';
  if (ct.includes('text/html')) return 'html';
  return 'link';
}

async function fetchBoundedBuffer(fetchWithSession, url, { maxBytes = 6 * 1024 * 1024, timeoutMs = 8000 } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchWithSession(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller ? controller.signal : undefined,
    });
    if (!res || !res.ok) return null;
    const contentType = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
    const contentLen = Number((res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : 0) || 0);
    const finalUrl = res.url || url;
    if (contentLen > maxBytes) {
      return { finalUrl, contentType, buffer: null, skippedTooLarge: true };
    }
    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength > maxBytes) {
      return { finalUrl, contentType, buffer: null, skippedTooLarge: true };
    }
    return { finalUrl, contentType, buffer: Buffer.from(ab), skippedTooLarge: false };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function inspectSingleCourseItem(item, fetchWithSession, opts = {}) {
  const base = {
    ...item,
    snippet: cleanText(item.snippet || ''),
    detectedFileType: detectFileTypeFromMeta(item.url, '', item.title),
    inspected: false,
  };
  if (typeof fetchWithSession !== 'function' || !isHcmutLmsUrl(item.url)) {
    return base;
  }

  const fetched = await fetchBoundedBuffer(fetchWithSession, item.url, opts);
  if (!fetched) return base;

  let fileType = detectFileTypeFromMeta(fetched.finalUrl, fetched.contentType, item.title);
  base.detectedFileType = fileType;
  if (!fetched.buffer) return base;

  if (fileType === 'pdf') {
    base.snippet = extractPdfTextSnippet(fetched.buffer, 650);
    base.inspected = true;
    return base;
  }
  if (fileType === 'docx') {
    base.snippet = await extractDocxTextSnippet(fetched.buffer, 650);
    base.inspected = true;
    return base;
  }
  if (fetched.contentType.toLowerCase().includes('text/plain') || fetched.contentType.toLowerCase().includes('text/csv')) {
    base.snippet = cleanText(fetched.buffer.toString('utf8')).slice(0, 650);
    base.inspected = true;
    return base;
  }
  if (fileType === 'html' || fetched.contentType.toLowerCase().includes('text/html')) {
    const htmlInfo = extractMoodleHtmlSnippet(fetched.buffer.toString('utf8'), fetched.finalUrl, 650);
    base.snippet = htmlInfo.snippet;
    base.inspected = true;
    // Follow 1-hop embedded PDF/DOCX inside Moodle resource wrapper
    if (htmlInfo.embeddedFileUrl && isHcmutLmsUrl(htmlInfo.embeddedFileUrl)) {
      const sub = await fetchBoundedBuffer(fetchWithSession, htmlInfo.embeddedFileUrl, opts);
      if (sub && sub.buffer) {
        const subType = detectFileTypeFromMeta(sub.finalUrl, sub.contentType, item.title);
        base.detectedFileType = subType;
        if (subType === 'pdf') {
          const pdfText = extractPdfTextSnippet(sub.buffer, 650);
          if (pdfText) base.snippet = pdfText;
        } else if (subType === 'docx') {
          const docxText = await extractDocxTextSnippet(sub.buffer, 650);
          if (docxText) base.snippet = docxText;
        }
      }
    }
    return base;
  }

  return base;
}

async function deepInspectCourseItems({
  items = [],
  fetchWithSession = null,
  onProgress = null,
  concurrency = 3,
  maxItems = 60,
  maxBytes = 6 * 1024 * 1024,
  timeoutMs = 8000,
  signal = null,
} = {}) {
  const list = Array.isArray(items) ? items.slice(0, maxItems) : [];
  const total = list.length;
  const results = new Array(total);
  let nextIdx = 0;
  let completed = 0;

  const emitProgress = (title, status = 'inspecting') => {
    if (typeof onProgress === 'function') {
      try {
        onProgress({ current: completed, total, title, status });
      } catch {
        // Ignore progress listener errors
      }
    }
  };

  const worker = async () => {
    while (true) {
      if (signal && signal.aborted) break;
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= total) break;
      const item = list[idx];
      emitProgress(item.title || '', 'reading');
      const inspected = await inspectSingleCourseItem(item, fetchWithSession, { maxBytes, timeoutMs });
      results[idx] = inspected;
      completed += 1;
      emitProgress(item.title || '', 'done');
    }
  };

  const poolSize = Math.max(1, Math.min(concurrency, total || 1));
  await Promise.all(Array.from({ length: poolSize }, () => worker()));
  return results.map((r, idx) => r || { ...list[idx], snippet: '', detectedFileType: detectFileTypeFromMeta(list[idx].url, '', list[idx].title), inspected: false });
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
      const stripNoise = (v) => clean(v)
        .replace(/\\b(collapse\\s+all|expand\\s+all|thu\\s*gọn\\s*tất\\s*cả|mở\\s*rộng\\s*tất\\s*cả)\\b/gi, '')
        .replace(/\\s+(File|Assignment|Quiz|URL|Forum|Page|Folder|Feedback|Survey|Tệp\\s*tin|Bài\\s*tập|Trắc\\s*nghiệm)$/i, '')
        .trim();
      const getText = (el) => {
        if (!el) return '';
        try {
          const clone = el.cloneNode(true);
          clone.querySelectorAll('.accesshide, .sr-only, .visually-hidden, button.collapseall, .section-collapsemenu').forEach((n) => n.remove());
          return clean(clone.innerText || clone.textContent || '');
        } catch {
          return clean(el.innerText || el.textContent || '');
        }
      };
      const getAttr = (el, name) => (el && typeof el.getAttribute === 'function' ? el.getAttribute(name) : null);

      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const pageTitle = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';
      const headerEl = document.querySelector(${safeHeader});
      const breadcrumbEl = document.querySelector(${safeBreadcrumb});

      const courseHeader = stripNoise(getText(headerEl));
      const breadcrumbTitle = stripNoise(getText(breadcrumbEl));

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
          const rawTitle = stripNoise(getText(titleNode));
          const url = linkEl ? clean(getAttr(linkEl, 'href') || linkEl.href || '') : '';
          const dateEl = act.querySelector(${safeActivityDates});
          const dateText = getText(dateEl);
          const cls = String(act.className || '');
          const modMatch = cls.match(/modtype_([a-z0-9_]+)/i);
          const modType = modMatch ? modMatch[1].toLowerCase() : '';

          if (!rawTitle && !url) continue;
          if (/^(collapse all|expand all|thu gọn tất cả|mở rộng tất cả)$/i.test(rawTitle)) continue;
          items.push({
            title: rawTitle || url,
            url,
            modType,
            deadline: dateText,
          });
        }

        const sectionTitle = stripNoise(getText(titleEl));
        const sectionSummary = stripNoise(getText(summaryEl));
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
  const rawTitle = stripMoodleNoise(raw.courseHeader || raw.breadcrumbTitle || raw.pageTitle || fallbackCourseName);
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
    const secTitle = stripMoodleNoise(sec.title) || `Mục ${chapters.length + 1}`;
    const secSummary = stripMoodleNoise(sec.summary).slice(0, 320);

    const items = [];
    const seenKeys = new Set();

    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const title = stripMoodleNoise(it.title);
      const url = isSafeHttpUrl(it.url) ? cleanText(it.url) : '';
      if ((!title || isPureMoodleNoiseTitle(title)) && !url) continue;
      const finalTitle = (!title || isPureMoodleNoiseTitle(title)) ? url : title;
      const key = `${url.toLowerCase()}|${finalTitle.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const resType = VALID_RESOURCE_TYPES.includes(it.type)
        ? it.type
        : classifyResourceType({ url, title: finalTitle, modType: it.modType });
      const category = VALID_CONTENT_CATEGORIES.includes(it.category)
        ? it.category
        : classifyItemCategoryLocal({
            title: finalTitle,
            section: secTitle,
            url,
            type: resType,
            modType: it.modType,
            snippet: it.snippet || '',
            detectedFileType: it.detectedFileType || '',
          });

      items.push({
        title: finalTitle,
        type: resType,
        category,
        chapterTag: cleanText(it.chapterTag || detectChapterTag(`${finalTitle} ${secTitle}`)).slice(0, 40),
        summary: cleanText(it.summary || summarizeSnippetLocal({ title: finalTitle, section: secTitle, snippet: it.snippet })).slice(0, 200),
        detectedFileType: cleanText(it.detectedFileType || detectFileTypeFromMeta(url, '', finalTitle)).slice(0, 16),
        inspected: Boolean(it.inspected),
        url,
        deadline: normalizeDeadlineText(it.deadline || ''),
      });
    }

    if (items.length === 0 && (!secSummary || isPureMoodleNoiseTitle(secTitle))) continue;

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
    deepAnalyzed: false,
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
  const courseName = stripMoodleNoise(input.courseName || fallbackMeta.courseName) || courseCode;
  const courseUrl = isSafeHttpUrl(input.courseUrl || fallbackMeta.courseUrl)
    ? cleanText(input.courseUrl || fallbackMeta.courseUrl)
    : '';
  const updatedAt = cleanText(input.updatedAt) || new Date().toISOString();

  if (!Array.isArray(input.chapters) || input.chapters.length === 0) {
    throw new Error('Danh sách chapters phải là mảng không rỗng.');
  }

  const allowedUrls = fallbackMeta.allowedUrls instanceof Set ? fallbackMeta.allowedUrls : null;

  const chapters = [];
  for (let i = 0; i < input.chapters.length; i += 1) {
    const ch = input.chapters[i];
    if (!ch || typeof ch !== 'object') {
      throw new Error(`Chương thứ ${i + 1} không hợp lệ.`);
    }
    const title = stripMoodleNoise(ch.title) || cleanText(ch.title);
    if (!title) {
      throw new Error(`Chương thứ ${i + 1} thiếu tiêu đề.`);
    }
    const summary = cleanText(ch.summary || '').slice(0, 400);
    const rawItems = Array.isArray(ch.items) ? ch.items : [];
    const items = [];

    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const itemTitle = stripMoodleNoise(it.title) || cleanText(it.title);
      if (!itemTitle || isPureMoodleNoiseTitle(itemTitle)) continue;
      let itemUrl = isSafeHttpUrl(it.url) ? cleanText(it.url) : '';
      if (allowedUrls && itemUrl && !allowedUrls.has(itemUrl)) {
        itemUrl = '';
      }
      const rawType = cleanText(it.type).toLowerCase();
      const type = VALID_RESOURCE_TYPES.includes(rawType)
        ? rawType
        : classifyResourceType({ url: itemUrl, title: itemTitle });
      const rawCat = cleanText(it.category).toLowerCase();
      const category = VALID_CONTENT_CATEGORIES.includes(rawCat)
        ? rawCat
        : classifyItemCategoryLocal({ title: itemTitle, section: title, url: itemUrl, type });
      items.push({
        title: itemTitle,
        type,
        category,
        chapterTag: cleanText(it.chapterTag || detectChapterTag(`${itemTitle} ${title}`)).slice(0, 40),
        summary: cleanText(it.summary || '').slice(0, 220),
        detectedFileType: cleanText(it.detectedFileType || detectFileTypeFromMeta(itemUrl, '', itemTitle)).slice(0, 16),
        inspected: Boolean(it.inspected),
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
    deepAnalyzed: Boolean(input.deepAnalyzed),
    isScattered: detectScatteredCourse(chapters),
    chapters,
  };
}

/**
 * Deeply inspect every file in a scanned course and classify into 5 canonical learning categories
 * (`theory | exercises | reference | grades | notices`) using Gemini AI (with smart offline fallback).
 */
async function classifyCourseFilesWithAi({
  apiKey = '',
  courseData,
  fetchWithSession = null,
  onProgress = null,
  fetchImpl = global.fetch,
  signal = null,
} = {}) {
  if (!courseData || typeof courseData !== 'object' || !Array.isArray(courseData.chapters)) {
    throw new Error('Chưa có dữ liệu môn học để đọc & phân loại.');
  }

  const flatItems = [];
  for (const ch of courseData.chapters) {
    for (const it of (ch.items || [])) {
      flatItems.push({
        idx: flatItems.length,
        chapterIndex: ch.index,
        section: ch.title,
        ...it,
      });
    }
  }

  if (flatItems.length === 0) {
    throw new Error('Môn học này chưa có tài liệu/hoạt động nào để phân loại.');
  }

  // Step 1: Deep per-file inspection via authenticated BK-LMS session (PDF/DOCX/HTML)
  const inspectedList = await deepInspectCourseItems({
    items: flatItems,
    fetchWithSession,
    onProgress,
    signal,
  });

  // Build default local classification first (works 100% offline & as safety fallback)
  const classifiedByIdx = new Map();
  for (let i = 0; i < inspectedList.length; i += 1) {
    const it = inspectedList[i];
    const localCat = classifyItemCategoryLocal(it);
    classifiedByIdx.set(i, {
      category: localCat,
      chapterTag: it.chapterTag || detectChapterTag(`${it.title} ${it.section} ${it.snippet}`),
      summary: summarizeSnippetLocal(it),
      detectedFileType: it.detectedFileType || detectFileTypeFromMeta(it.url, '', it.title),
      inspected: Boolean(it.inspected),
    });
  }

  let usedAi = false;
  let aiModel = '';

  // Step 2: If Gemini API key is configured and not aborted, ask AI to classify every item using its real extracted text snippet
  if (apiKey && !(signal && signal.aborted)) {
    if (typeof onProgress === 'function') {
      try {
        onProgress({ current: flatItems.length, total: flatItems.length, title: 'AI đang phân tích nội dung từng tệp...', status: 'ai' });
      } catch {}
    }

    const compactPayload = inspectedList.slice(0, 60).map((it, idx) => ({
      id: idx,
      section: it.section,
      title: it.title,
      fileType: it.detectedFileType,
      deadline: it.deadline || '',
      snippet: cleanText(it.snippet || '').slice(0, 420),
    }));

    const systemInstruction =
      'Bạn là trợ lý phân loại học liệu đại học thông minh cho sinh viên ĐH Bách Khoa TP.HCM (HCMUT). ' +
      'Hãy đọc kỹ tiêu đề, mục LMS và đoạn nội dung trích xuất thực tế (snippet) của TỪNG TỆP để phân loại chính xác vào ĐÚNG 1 trong 5 thể loại:\n' +
      '- "theory": Nội dung lý thuyết chính, bài giảng, slide, đề cương môn học.\n' +
      '- "exercises": Bài tập, bài tập lớn, hướng dẫn Lab/thí nghiệm, quiz, đề đồ án.\n' +
      '- "reference": Tài liệu tham khảo bổ sung, video bài giảng, sách đọc thêm, datasheet, link GitHub/Drive phụ.\n' +
      '- "grades": Bảng điểm, điểm quá trình/giữa kỳ/cuối kỳ, đề thi cũ, đáp án thi, lịch thi, rubric chấm điểm.\n' +
      '- "notices": Thông báo lớp học, diễn đàn, khảo sát, link nhóm Zalo/Meet, điểm danh, chia nhóm.\n' +
      'Ngoài ra hãy gắn "chapterTag" ngắn (VD: "Chương 1", "Lab 2", "Giữa kỳ", "Chung") và "summary" 1 câu ngắn tiếng Việt (<120 ký tự) mô tả nội dung thực sự của tệp.\n' +
      'Trả về DUY NHẤT JSON: { "items": [{ "id": number, "category": "theory"|"exercises"|"reference"|"grades"|"notices", "chapterTag": string, "summary": string }] }.';

    const userPrompt =
      `Môn học: ${courseData.courseCode} — ${courseData.courseName}\n` +
      `Danh sách ${compactPayload.length} tệp/mục đã đọc nội dung:\n` +
      JSON.stringify(compactPayload, null, 2);

    try {
      const aiRes = await callGeminiJson({
        apiKey,
        systemInstruction,
        parts: [{ text: userPrompt }],
        temperature: 0.15,
        maxOutputTokens: 8192,
        fetchImpl,
      });
      const aiItems = (aiRes && aiRes.data && Array.isArray(aiRes.data.items)) ? aiRes.data.items : [];
      for (const row of aiItems) {
        if (!row || typeof row !== 'object') continue;
        const id = Number(row.id);
        if (!Number.isInteger(id) || !classifiedByIdx.has(id)) continue;
        const cat = cleanText(row.category).toLowerCase();
        const prev = classifiedByIdx.get(id);
        classifiedByIdx.set(id, {
          ...prev,
          category: VALID_CONTENT_CATEGORIES.includes(cat) ? cat : prev.category,
          chapterTag: cleanText(row.chapterTag || prev.chapterTag).slice(0, 40),
          summary: cleanText(row.summary || prev.summary).slice(0, 200),
        });
      }
      if (aiItems.length > 0) {
        usedAi = true;
        aiModel = aiRes.model || '';
      }
    } catch {
      // Keep local heuristic classification seamlessly if Gemini fails/offline
    }
  }

  // Merge classifications back into courseData.chapters (preserving exact structure & URLs)
  let flatCursor = 0;
  const updatedChapters = courseData.chapters.map((ch) => ({
    ...ch,
    items: (ch.items || []).map((it) => {
      const cls = classifiedByIdx.get(flatCursor);
      flatCursor += 1;
      if (!cls) return it;
      return {
        ...it,
        category: cls.category,
        chapterTag: cls.chapterTag,
        summary: cls.summary,
        detectedFileType: cls.detectedFileType,
        inspected: cls.inspected,
      };
    }),
  }));

  const validated = validateOrganizedCourseMaterials({
    ...courseData,
    updatedAt: new Date().toISOString(),
    organizedByAi: usedAi || Boolean(courseData.organizedByAi),
    deepAnalyzed: true,
    chapters: updatedChapters,
  });

  return {
    ok: true,
    usedAi,
    model: aiModel,
    inspectedCount: inspectedList.filter((x) => x.inspected).length,
    totalItems: flatItems.length,
    course: validated,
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
        category: it.category || '',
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
    'Nhiệm vụ: gom nhóm danh sách tài liệu BK-LMS rời rạc thành các chương học logic (Chương 0: Thông tin chung & Thông báo, Chương 1, Chương 2...) và phân loại từng tài liệu vào "category" thuộc ["theory","exercises","reference","grades","notices"]. ' +
    'BẮT BUỘC giữ nguyên chính xác tuyệt đối trường "url" và "deadline" gốc của từng tài liệu (không bịa URL), chỉ phân loại "type" trong tập ["pdf","assignment","quiz","link","notice"]. ' +
    'Trả về DUY NHẤT JSON hợp lệ theo schema: { "courseCode": string, "courseName": string, "updatedAt": ISOString, "chapters": [{ "index": number, "title": string, "summary": string, "items": [{ "title": string, "type": "pdf"|"assignment"|"quiz"|"link"|"notice", "category": "theory"|"exercises"|"reference"|"grades"|"notices", "summary": string, "url": string, "deadline": string }] }] }.';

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
      deepAnalyzed: Boolean(courseData.deepAnalyzed),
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

  function updateItemCategory(courseCode, { url = '', title = '', category = '' } = {}) {
    const key = cleanText(courseCode).toUpperCase();
    const nextCat = cleanText(category).toLowerCase();
    if (!key || !VALID_CONTENT_CATEGORIES.includes(nextCat)) {
      throw new Error('Thể loại tài liệu không hợp lệ.');
    }
    const db = loadDb();
    const existing = db.courses[key];
    if (!existing) throw new Error('Không tìm thấy môn học trong Course Hub.');
    const targetUrl = cleanText(url).toLowerCase();
    const targetTitle = cleanText(title).toLowerCase();
    let updated = false;
    for (const ch of existing.chapters || []) {
      for (const it of ch.items || []) {
        const matchUrl = targetUrl && cleanText(it.url).toLowerCase() === targetUrl;
        const matchTitle = targetTitle && cleanText(it.title).toLowerCase() === targetTitle;
        if (matchUrl || (!targetUrl && matchTitle) || (matchUrl && matchTitle)) {
          it.category = nextCat;
          updated = true;
        }
      }
    }
    if (!updated) throw new Error('Không tìm thấy tệp cần đổi thể loại.');
    existing.updatedAt = new Date().toISOString();
    persist(db);
    return { course: existing, courses: db.courses };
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
    updateItemCategory,
    deleteCourse,
  };
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code >= 32 && code <= 65535 ? String.fromCharCode(code) : ' ';
    });
}

function htmlToPlainText(htmlFragment) {
  return stripMoodleNoise(
    decodeHtmlEntities(
      String(htmlFragment || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<span[^>]+class=["'][^"']*(?:accesshide|sr-only|visually-hidden)[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, ' ')
        .replace(/<button[^>]+class=["'][^"']*collapseall[^"']*["'][^>]*>[\s\S]*?<\/button>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    )
  );
}

/**
 * Pure Node HTML parser for Moodle 4 /course/view.php?id=... pages (used by 1-click batch scanner).
 */
function parseLmsCourseHtmlPage(html, pageUrl = '') {
  const s = String(html || '');
  const titleTagMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleTagMatch ? htmlToPlainText(titleTagMatch[1]) : '';
  const h1Match = s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const courseHeader = (h1Match ? htmlToPlainText(h1Match[1]) : '') || pageTitle;

  const extractActivitiesFromChunk = (chunkHtml) => {
    const items = [];
    const seen = new Set();
    // Match Moodle <li class="...activity...modtype_XXX..."> blocks
    const actStartRe = /<li\b[^>]*class=["'][^"']*\bactivity\b[^"']*["'][^>]*>/gi;
    const starts = [];
    let m;
    while ((m = actStartRe.exec(chunkHtml)) !== null) {
      starts.push({ idx: m.index, tag: m[0] });
    }
    for (let i = 0; i < starts.length; i += 1) {
      const start = starts[i].idx;
      const end = i + 1 < starts.length ? starts[i + 1].idx : chunkHtml.length;
      const block = chunkHtml.slice(start, end);
      const modMatch = starts[i].tag.match(/modtype_([a-z0-9_]+)/i);
      const modType = modMatch ? modMatch[1].toLowerCase() : '';
      const linkMatch = block.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
      let url = '';
      let title = '';
      if (linkMatch) {
        try {
          url = new URL(decodeHtmlEntities(linkMatch[1]), pageUrl || 'https://lms.hcmut.edu.vn').href;
        } catch {
          url = '';
        }
        const instMatch = linkMatch[2].match(/<span[^>]*class=["'][^"']*instancename[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
        title = htmlToPlainText(instMatch ? instMatch[1] : linkMatch[2]);
      } else {
        const instMatch = block.match(/<span[^>]*class=["'][^"']*instancename[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
        title = htmlToPlainText(instMatch ? instMatch[1] : '');
      }
      if ((!title || isPureMoodleNoiseTitle(title)) && !url) continue;
      const dateMatch = block.match(/(?:due|hạn\s*nộp|closes|đóng)\s*:?\s*([^<\n|;]{4,70})/i);
      const deadline = dateMatch ? cleanText(decodeHtmlEntities(dateMatch[1])) : '';
      const key = `${url.toLowerCase()}|${title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ title: title || url, url, modType, deadline });
    }
    if (items.length === 0) {
      const modLinkRe = /<a\b[^>]*href=["']([^"']*\/mod\/([a-z0-9_]+)\/[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let lm;
      while ((lm = modLinkRe.exec(chunkHtml)) !== null) {
        let url = '';
        try {
          url = new URL(decodeHtmlEntities(lm[1]), pageUrl || 'https://lms.hcmut.edu.vn').href;
        } catch {
          url = '';
        }
        const modType = String(lm[2] || '').toLowerCase();
        const title = htmlToPlainText(lm[3]);
        if (!url || !title || isPureMoodleNoiseTitle(title)) continue;
        const key = `${url.toLowerCase()}|${title.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ title, url, modType, deadline: '' });
      }
    }
    return items;
  };

  const rawSections = [];
  const secStartRe = /<li\b[^>]*class=["'][^"']*\bsection\b[^"']*(?:course-section|main)[^"']*["'][^>]*>/gi;
  const secStarts = [];
  let sm;
  while ((sm = secStartRe.exec(s)) !== null) {
    secStarts.push({ idx: sm.index, tag: sm[0] });
  }

  if (secStarts.length > 0) {
    for (let i = 0; i < secStarts.length; i += 1) {
      const start = secStarts[i].idx;
      const end = i + 1 < secStarts.length ? secStarts[i + 1].idx : s.length;
      const chunk = s.slice(start, end);
      const attrNameMatch = secStarts[i].tag.match(/data-sectionname=["']([^"']+)["']/i);
      const headMatch = chunk.match(/<h[23][^>]*class=["'][^"']*sectionname[^"']*["'][^>]*>([\s\S]*?)<\/h[23]>/i);
      const secTitle = stripMoodleNoise(
        (attrNameMatch ? decodeHtmlEntities(attrNameMatch[1]) : '') ||
        (headMatch ? htmlToPlainText(headMatch[1]) : '')
      );
      const items = extractActivitiesFromChunk(chunk);
      if (secTitle || items.length > 0) {
        rawSections.push({ title: secTitle || `Mục ${rawSections.length + 1}`, summary: '', items });
      }
    }
  } else {
    const flatItems = extractActivitiesFromChunk(s);
    if (flatItems.length > 0) {
      rawSections.push({ title: 'Nội dung môn học', summary: '', items: flatItems });
    }
  }

  return {
    ok: true,
    pageUrl,
    pageTitle,
    courseHeader,
    breadcrumbTitle: '',
    rawSections,
    scannedAt: new Date().toISOString(),
  };
}

/**
 * Discover all current-semester ("In progress") courses on BK-LMS using the authenticated session.
 * Layer 1: Moodle 4 native AJAX `core_course_get_enrolled_courses_by_classification` (inprogress)
 * Layer 2: HTML /course/view.php?id=... links on /my/courses.php
 * Layer 3: Fallback synced state.lmsCourses
 */
async function discoverCurrentSemesterLmsCourses({
  fetchWithSession = null,
  fallbackLmsCourses = [],
  timeoutMs = 10000,
} = {}) {
  const dedupeCourses = (list) => {
    const out = [];
    const seen = new Set();
    for (const c of list || []) {
      if (!c || !isHcmutLmsUrl(c.url)) continue;
      const idMatch = String(c.url).match(/[?&]id=(\d+)/i);
      const normUrl = idMatch ? `https://lms.hcmut.edu.vn/course/view.php?id=${idMatch[1]}` : cleanText(c.url);
      if (seen.has(normUrl)) continue;
      seen.add(normUrl);
      const name = stripMoodleNoise(c.name || c.fullname || '');
      const courseCode =
        cleanText(c.courseCode || c.code || '').toUpperCase() ||
        extractCourseCodeFromText(name, normUrl) ||
        (idMatch ? `LMS_${idMatch[1]}` : '');
      if (!courseCode) continue;
      // Skip non-credit PE / MI / general university announcements
      if (/^(PE|MI|SA|SK)\d/i.test(courseCode)) continue;
      out.push({ courseCode, name: name || courseCode, url: normUrl });
    }
    return out;
  };

  if (typeof fetchWithSession === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const pageRes = await fetchWithSession('https://lms.hcmut.edu.vn/my/courses.php', {
        method: 'GET',
        redirect: 'follow',
        signal: controller ? controller.signal : undefined,
      });
      if (pageRes && pageRes.ok) {
        const finalUrl = String(pageRes.url || '');
        const html = await pageRes.text();
        if (/sso\.hcmut\.edu\.vn|\/login\/index\.php/i.test(finalUrl) || /cas\/login/i.test(html.slice(0, 4000))) {
          return {
            ok: false,
            needsLogin: true,
            courses: [],
            error: 'Phiên BK-LMS chưa đăng nhập. Hãy mở cổng BK-LMS để đăng nhập SSO rồi bấm lại.',
          };
        }

        // Layer 1: Moodle 4 AJAX API for "inprogress" (current semester) courses
        const sessMatch = html.match(/"sesskey"\s*:\s*"([a-zA-Z0-9_-]{6,})"/);
        if (sessMatch && sessMatch[1]) {
          try {
            const ajaxUrl = `https://lms.hcmut.edu.vn/lib/ajax/service.php?sesskey=${encodeURIComponent(sessMatch[1])}&info=core_course_get_enrolled_courses_by_classification`;
            const ajaxRes = await fetchWithSession(ajaxUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify([
                {
                  index: 0,
                  methodname: 'core_course_get_enrolled_courses_by_classification',
                  args: {
                    offset: 0,
                    limit: 30,
                    classification: 'inprogress',
                    sort: 'fullname',
                    customfieldname: '',
                    customfieldvalue: '',
                  },
                },
              ]),
            });
            if (ajaxRes && ajaxRes.ok) {
              const json = await ajaxRes.json();
              const entry = Array.isArray(json) ? json[0] : null;
              const rawList = entry && !entry.error && entry.data && Array.isArray(entry.data.courses)
                ? entry.data.courses
                : [];
              const mapped = dedupeCourses(
                rawList.map((rc) => ({
                  courseCode: extractCourseCodeFromText(`${rc.shortname || ''} ${rc.fullname || ''}`, rc.viewurl || ''),
                  name: rc.fullname || rc.shortname || '',
                  url: rc.viewurl || (rc.id ? `https://lms.hcmut.edu.vn/course/view.php?id=${rc.id}` : ''),
                }))
              );
              if (mapped.length > 0) {
                return { ok: true, courses: mapped, source: 'moodle-ajax-inprogress' };
              }
            }
          } catch {
            // Fall through to Layer 2 HTML links
          }
        }

        // Layer 2: Parse /course/view.php?id=... anchors directly from /my/courses.php HTML
        const htmlCourses = [];
        const aRe = /<a\b[^>]*href=["']([^"']*\/course\/view\.php\?id=\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let am;
        while ((am = aRe.exec(html)) !== null) {
          let href = '';
          try {
            href = new URL(decodeHtmlEntities(am[1]), 'https://lms.hcmut.edu.vn').href;
          } catch {
            href = '';
          }
          const text = htmlToPlainText(am[2]);
          if (href && text) {
            htmlCourses.push({ name: text, url: href });
          }
        }
        const dedupedHtml = dedupeCourses(htmlCourses);
        if (dedupedHtml.length > 0) {
          return { ok: true, courses: dedupedHtml, source: 'moodle-html' };
        }
      }
    } catch {
      // Fall through to Layer 3 fallbackLmsCourses
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Layer 3: Fallback from already-synced academicStore.lmsCourses
  const fromSynced = dedupeCourses(
    (Array.isArray(fallbackLmsCourses) ? fallbackLmsCourses : []).map((lc) => ({
      courseCode: lc.courseCode || lc.code || '',
      name: lc.name || '',
      url: lc.url || lc.courseUrl || '',
    }))
  );
  if (fromSynced.length > 0) {
    return { ok: true, courses: fromSynced, source: 'synced-lms-fallback' };
  }

  return {
    ok: false,
    courses: [],
    error: 'Không tìm thấy môn học nào đang mở trong kỳ hiện tại trên BK-LMS. Hãy mở cổng BK-LMS kiểm tra đăng nhập rồi thử lại.',
  };
}

/**
 * 1-Click Batch Scanner: Discovers all current-semester BK-LMS courses, reads every file inside each,
 * classifies into 5 categories with Gemini AI (or offline fallback), saves each course immediately,
 * and supports instant AbortSignal cancellation.
 */
async function scanAllCurrentLmsCourses({
  fetchWithSession = null,
  apiKey = '',
  fallbackLmsCourses = [],
  courseMaterialsStore = null,
  onProgress = null,
  onCourseSaved = null,
  signal = null,
  fetchImpl = global.fetch,
} = {}) {
  const emit = (payload) => {
    if (typeof onProgress === 'function') {
      try {
        onProgress(payload);
      } catch {
        // Ignore progress errors
      }
    }
  };

  emit({
    batch: true,
    phase: 'discover',
    courseIndex: 0,
    totalCourses: 0,
    current: 0,
    total: 1,
    title: 'Đang lấy danh sách môn kỳ hiện tại từ BK-LMS...',
    status: 'scanning',
  });

  const disc = await discoverCurrentSemesterLmsCourses({ fetchWithSession, fallbackLmsCourses });
  if (!disc.ok || !Array.isArray(disc.courses) || disc.courses.length === 0) {
    return {
      ok: false,
      needsLogin: Boolean(disc.needsLogin),
      error: disc.error || 'Không tìm thấy môn học nào trong kỳ hiện tại trên BK-LMS.',
    };
  }

  const totalCourses = disc.courses.length;
  const results = [];
  let completedCourses = 0;
  let lastSavedCoursesMap = courseMaterialsStore ? courseMaterialsStore.getAll() : {};

  for (let i = 0; i < totalCourses; i += 1) {
    if (signal && signal.aborted) {
      return {
        ok: true,
        cancelled: true,
        completedCourses,
        totalCourses,
        results,
        courses: lastSavedCoursesMap,
      };
    }

    const target = disc.courses[i];
    emit({
      batch: true,
      phase: 'course',
      courseIndex: i + 1,
      totalCourses,
      courseCode: target.courseCode,
      courseName: target.name,
      current: 0,
      total: 1,
      title: `Đang mở trang môn ${target.courseCode} — ${target.name}...`,
      status: 'scanning',
    });

    try {
      const pageRes = await fetchWithSession(target.url, { method: 'GET', redirect: 'follow' });
      if (!pageRes || !pageRes.ok) {
        results.push({ courseCode: target.courseCode, ok: false, error: 'Không thể tải trang môn học.' });
        continue;
      }
      const html = await pageRes.text();
      if (/cas\/login/i.test(String(pageRes.url || '')) || /cas\/login/i.test(html.slice(0, 3000))) {
        return {
          ok: false,
          needsLogin: true,
          error: 'Phiên đăng nhập BK-LMS đã hết hạn. Hãy đăng nhập lại rồi thử lại.',
        };
      }

      const raw = parseLmsCourseHtmlPage(html, target.url);
      const normalized = normalizeCourseMaterialsPayload(raw, {
        fallbackCourseCode: target.courseCode,
        fallbackCourseName: target.name,
      });

      if (!normalized.chapters || normalized.chapters.length === 0) {
        results.push({ courseCode: normalized.courseCode, ok: false, error: 'Môn chưa có tài liệu trên BK-LMS.' });
        continue;
      }

      const clsRes = await classifyCourseFilesWithAi({
        apiKey: apiKey || '',
        courseData: normalized,
        fetchWithSession,
        fetchImpl,
        signal,
        onProgress: (p) => {
          emit({
            batch: true,
            phase: 'files',
            courseIndex: i + 1,
            totalCourses,
            courseCode: normalized.courseCode,
            courseName: normalized.courseName,
            ...p,
          });
        },
      });

      const buildSummaryReturn = (cancelledFlag) => {
        const totalFiles = results.reduce((sum, r) => sum + (Number(r.totalItems) || 0), 0);
        const totalInspected = results.reduce((sum, r) => sum + (Number(r.inspectedCount) || 0), 0);
        return {
          ok: true,
          cancelled: cancelledFlag,
          completedCourses,
          processedCount: completedCourses,
          totalCourses,
          totalFiles,
          totalInspected,
          results,
          courses: lastSavedCoursesMap,
        };
      };

      if (signal && signal.aborted) {
        return buildSummaryReturn(true);
      }

      let savedCourse = clsRes.course;
      if (courseMaterialsStore && typeof courseMaterialsStore.upsertCourse === 'function') {
        const saved = courseMaterialsStore.upsertCourse(clsRes.course);
        savedCourse = saved.course;
        lastSavedCoursesMap = saved.courses;
        if (typeof onCourseSaved === 'function') {
          try {
            onCourseSaved(saved);
          } catch {}
        }
      }

      completedCourses += 1;
      results.push({
        courseCode: savedCourse.courseCode,
        ok: true,
        inspectedCount: clsRes.inspectedCount || 0,
        totalItems: clsRes.totalItems || 0,
        usedAi: Boolean(clsRes.usedAi),
      });

      if (signal && signal.aborted) {
        return buildSummaryReturn(true);
      }
    } catch (err) {
      results.push({
        courseCode: target.courseCode,
        ok: false,
        error: (err && err.message) || 'Lỗi quét môn học.',
      });
    }
  }

  const totalFiles = results.reduce((sum, r) => sum + (Number(r.totalItems) || 0), 0);
  const totalInspected = results.reduce((sum, r) => sum + (Number(r.inspectedCount) || 0), 0);
  return {
    ok: true,
    cancelled: false,
    completedCourses,
    processedCount: completedCourses,
    totalCourses,
    totalFiles,
    totalInspected,
    results,
    courses: lastSavedCoursesMap,
  };
}

module.exports = {
  COURSE_MATERIALS_SCHEMA_VERSION,
  VALID_RESOURCE_TYPES,
  VALID_CONTENT_CATEGORIES,
  CONTENT_CATEGORY_META,
  stripMoodleNoise,
  extractCourseCodeFromText,
  classifyResourceType,
  classifyItemCategoryLocal,
  extractPdfTextSnippet,
  extractDocxTextSnippet,
  extractMoodleHtmlSnippet,
  parseLmsCourseHtmlPage,
  discoverCurrentSemesterLmsCourses,
  deepInspectCourseItems,
  classifyCourseFilesWithAi,
  scanAllCurrentLmsCourses,
  buildLmsCourseScanScript,
  normalizeCourseMaterialsPayload,
  validateOrganizedCourseMaterials,
  organizeCourseWithAi,
  createCourseMaterialsStore,
};
