/**
 * HCMUT ĐKMH Conflict-Free Timetable Builder & RFC-5545 .ics Calendar Exporter.
 * - Handles Mon–Sat (day 2..7), Periods 1..16, optional week masks
 * - Checks TQ/SHT/KN prerequisites & bottleneck warnings via curriculum-data.js
 * - Scores & ranks top 2–3 conflict-free schedules according to student preferences
 * - Exports timetable, LMS deadlines, ĐKMH windows, and exams to RFC-5545 .ics
 */
const { getCourseByCode, evaluateEligibility } = require('./curriculum-data');

// HCMUT period start/end times (HHMMSS local +07:00)
const PERIOD_TIMES = {
  1: ['060000', '065000'],
  2: ['070000', '075000'],
  3: ['080000', '085000'],
  4: ['090000', '095000'],
  5: ['100000', '105000'],
  6: ['110000', '115000'],
  7: ['120000', '125000'],
  8: ['130000', '135000'],
  9: ['140000', '145000'],
  10: ['150000', '155000'],
  11: ['160000', '165000'],
  12: ['170000', '175000'],
  13: ['180000', '185000'],
  14: ['190000', '195000'],
  15: ['200000', '205000'],
  16: ['210000', '215000'],
};

function normCode(code) {
  return String(code || '').trim().toUpperCase();
}

function normalizeSlot(raw, section = {}) {
  const day = Number(raw.day);
  const startPeriod = Number(raw.startPeriod);
  const endPeriod = Number(raw.endPeriod || raw.startPeriod);
  if (!Number.isFinite(day) || day < 2 || day > 7) return null;
  if (!Number.isFinite(startPeriod) || startPeriod < 1 || startPeriod > 16) return null;
  const safeEnd = Math.min(16, Math.max(startPeriod, Number.isFinite(endPeriod) ? endPeriod : startPeriod));
  const weeks = Array.isArray(raw.weeks)
    ? raw.weeks.map(Number).filter((w) => Number.isFinite(w) && w > 0)
    : [];
  return {
    courseCode: normCode(raw.courseCode || section.courseCode),
    courseName: raw.courseName || raw.name || section.courseName || section.name || '',
    group: String(raw.group || section.group || '').trim(),
    lecturer: String(raw.lecturer || section.lecturer || '').trim(),
    room: String(raw.room || section.room || '').trim(),
    campus: String(raw.campus || section.campus || '').trim().toUpperCase(),
    semester: String(raw.semester || section.semester || '').trim(),
    day,
    startPeriod,
    endPeriod: safeEnd,
    weeks,
  };
}

function getSectionSlots(section) {
  if (!section || typeof section !== 'object') return [];
  if (Array.isArray(section.slots) && section.slots.length > 0) {
    return section.slots.map((s) => normalizeSlot(s, section)).filter(Boolean);
  }
  const single = normalizeSlot(section, section);
  return single ? [single] : [];
}

function hasTimeConflict(slotA, slotB) {
  if (!slotA || !slotB) return false;
  const dayA = Number(slotA.day);
  const dayB = Number(slotB.day);
  if (!Number.isFinite(dayA) || !Number.isFinite(dayB) || dayA !== dayB) return false;

  const sA = Number(slotA.startPeriod);
  const eA = Number(slotA.endPeriod || slotA.startPeriod);
  const sB = Number(slotB.startPeriod);
  const eB = Number(slotB.endPeriod || slotB.startPeriod);
  if (sA > eB || sB > eA) return false;

  const wA = Array.isArray(slotA.weeks) ? slotA.weeks.filter((w) => Number.isFinite(Number(w))) : [];
  const wB = Array.isArray(slotB.weeks) ? slotB.weeks.filter((w) => Number.isFinite(Number(w))) : [];
  if (wA.length > 0 && wB.length > 0) {
    const setB = new Set(wB.map(Number));
    return wA.some((w) => setB.has(Number(w)));
  }
  return true;
}

function sectionsConflict(secA, secB) {
  const slotsA = secA._slots || getSectionSlots(secA);
  const slotsB = secB._slots || getSectionSlots(secB);
  for (const a of slotsA) {
    for (const b of slotsB) {
      if (hasTimeConflict(a, b)) return true;
    }
  }
  return false;
}

function scoreOption(chosenSections, allSlots, preferences = {}) {
  let score = 100;
  const prefs = preferences && typeof preferences === 'object' ? preferences : {};
  const usedDays = new Set();
  const preferredCampus = String(prefs.preferredCampus || '').trim().toUpperCase();
  const preferredLecturers = Array.isArray(prefs.preferredLecturers)
    ? prefs.preferredLecturers.map((l) => String(l).toLowerCase()).filter(Boolean)
    : [];

  for (const slot of allSlots) {
    usedDays.add(slot.day);
    if (prefs.avoidPeriod1 && slot.startPeriod === 1) {
      score -= 18;
    }
    if (prefs.avoidSaturday && slot.day === 7) {
      score -= 22;
    }
    if (preferredCampus && preferredCampus !== 'ANY' && slot.campus) {
      if (slot.campus === preferredCampus) score += 8;
      else score -= 6;
    }
    if (preferredLecturers.length > 0 && slot.lecturer) {
      const lecLower = slot.lecturer.toLowerCase();
      if (preferredLecturers.some((p) => lecLower.includes(p))) {
        score += 12;
      }
    }
  }

  const freeDays = [2, 3, 4, 5, 6, 7].filter((d) => !usedDays.has(d));
  if (prefs.compactDays) {
    score += freeDays.length * 7;
  }

  // Prefer sections with available seats if seat info is present
  for (const sec of chosenSections) {
    const cap = Number(sec.capacity || sec.maxSeats || 0);
    const enrolled = Number(sec.enrolled || sec.registered || 0);
    if (cap > 0) {
      const remaining = cap - enrolled;
      if (remaining <= 0) score -= 15;
      else if (remaining <= 5) score -= 4;
      else score += 3;
    }
  }

  // Reward scheduling more courses strongly
  score += chosenSections.length * 40;
  return { score: Math.round(score * 10) / 10, freeDays };
}

function buildTimetableOptions({
  sections = [],
  targetCourses = [],
  completedCodes = [],
  enrolledCodes = [],
  preferences = {},
  maxOptions = 3,
} = {}) {
  const limit = Math.max(1, Math.min(10, Number(maxOptions) || 3));
  const completedSet = new Set((completedCodes || []).map(normCode));
  const enrolledSet = new Set((enrolledCodes || []).map(normCode));

  // Normalize target course codes (preserve order, dedupe)
  const targets = [];
  const seenTargets = new Set();
  for (const raw of targetCourses || []) {
    const c = normCode(typeof raw === 'string' ? raw : raw && raw.code);
    if (c && !seenTargets.has(c)) {
      seenTargets.add(c);
      targets.push(c);
    }
  }

  // Group normalized sections by courseCode
  const byCourse = new Map();
  for (const sec of sections || []) {
    const code = normCode(sec && sec.courseCode);
    if (!code) continue;
    const slots = getSectionSlots(sec);
    if (slots.length === 0) continue;
    const meta = getCourseByCode(code);
    const enriched = {
      ...sec,
      courseCode: code,
      courseName: sec.courseName || (meta ? meta.name : code),
      credits: Number.isFinite(Number(sec.credits)) ? Number(sec.credits) : (meta ? meta.credits : 3),
      group: String(sec.group || 'L01').trim(),
      _slots: slots,
    };
    if (!byCourse.has(code)) byCourse.set(code, []);
    byCourse.get(code).push(enriched);
  }

  const effectiveTargets = targets.length > 0 ? targets : Array.from(byCourse.keys());
  const warnings = [];
  const unscheduled = [];
  const schedulable = [];

  for (const code of effectiveTargets) {
    const elig = evaluateEligibility(code, Array.from(completedSet), [
      ...Array.from(enrolledSet),
      ...effectiveTargets,
    ]);
    if (elig && !elig.eligible && elig.blockedByTQ && elig.blockedByTQ.length > 0) {
      warnings.push({
        courseCode: code,
        type: 'prerequisite_tq',
        message: `${code} chưa đạt môn tiên quyết (TQ): ${elig.blockedByTQ.join(', ')}`,
      });
    }
    const list = byCourse.get(code);
    if (!list || list.length === 0) {
      unscheduled.push({ courseCode: code, reason: 'Không tìm thấy nhóm lớp mở trong dữ liệu ĐKMH.' });
    } else {
      schedulable.push({ code, sections: list });
    }
  }

  // Sort courses by fewest sections first (MRV heuristic for fast backtracking)
  schedulable.sort((a, b) => a.sections.length - b.sections.length);

  const candidates = [];
  const conflicts = [];
  const MAX_NODES = 12000;
  let visited = 0;

  function backtrack(idx, chosen, chosenSlots) {
    if (visited >= MAX_NODES) return;
    visited += 1;

    if (idx === schedulable.length) {
      if (chosen.length > 0) {
        candidates.push({ chosen: [...chosen], slots: [...chosenSlots] });
      }
      return;
    }

    const { code, sections: secList } = schedulable[idx];
    let placedAny = false;

    for (const sec of secList) {
      let clash = null;
      for (const prev of chosen) {
        if (sectionsConflict(sec, prev)) {
          clash = prev;
          break;
        }
      }
      if (clash) {
        if (conflicts.length < 30) {
          conflicts.push({
            courseA: code,
            groupA: sec.group,
            courseB: clash.courseCode,
            groupB: clash.group,
          });
        }
        continue;
      }
      placedAny = true;
      chosen.push(sec);
      for (const s of sec._slots) chosenSlots.push(s);
      backtrack(idx + 1, chosen, chosenSlots);
      for (let k = 0; k < sec._slots.length; k++) chosenSlots.pop();
      chosen.pop();
    }

    // Allow skipping this course only if no conflict-free placement worked, so partial options still surface
    if (!placedAny) {
      backtrack(idx + 1, chosen, chosenSlots);
    }
  }

  backtrack(0, [], []);

  // Dedupe identical combinations and rank by (courses count desc, preference score desc)
  const seenKeys = new Set();
  const scored = [];
  for (const cand of candidates) {
    const key = cand.chosen
      .map((s) => `${s.courseCode}:${s.group}`)
      .sort()
      .join('|');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const { score, freeDays } = scoreOption(cand.chosen, cand.slots, preferences);
    const totalCredits = cand.chosen.reduce((sum, s) => sum + (Number(s.credits) || 0), 0);
    const optWarnings = [...warnings];
    const minCredits = Number(preferences && preferences.minCredits);
    const maxCredits = Number(preferences && preferences.maxCredits);
    if (Number.isFinite(minCredits) && minCredits > 0 && totalCredits < minCredits) {
      optWarnings.push({ type: 'credits_low', message: `Tổng ${totalCredits} TC thấp hơn mức tối thiểu ${minCredits} TC.` });
    }
    if (Number.isFinite(maxCredits) && maxCredits > 0 && totalCredits > maxCredits) {
      optWarnings.push({ type: 'credits_high', message: `Tổng ${totalCredits} TC vượt mức tối đa ${maxCredits} TC.` });
    }

    const coursesOut = cand.chosen.map((s) => ({
      courseCode: s.courseCode,
      courseName: s.courseName,
      group: s.group,
      credits: s.credits,
      lecturer: s.lecturer || '',
      campus: s.campus || '',
      slots: s._slots,
    }));

    scored.push({
      score,
      courseCount: cand.chosen.length,
      totalCredits,
      courses: coursesOut,
      slots: cand.slots,
      freeDays,
      warnings: optWarnings,
      highlights: cand.chosen.map((s) => ({
        courseCode: s.courseCode,
        group: s.group,
        reason: 'Phương án TKB đề xuất',
      })),
    });
  }

  scored.sort((a, b) => {
    if (b.courseCount !== a.courseCount) return b.courseCount - a.courseCount;
    return b.score - a.score;
  });

  const options = scored.slice(0, limit).map((opt, idx) => ({
    id: `opt-${idx + 1}`,
    rank: idx + 1,
    score: opt.score,
    totalCredits: opt.totalCredits,
    courses: opt.courses,
    slots: opt.slots,
    freeDays: opt.freeDays,
    warnings: opt.warnings,
    highlights: opt.highlights,
  }));

  return {
    options,
    conflicts: conflicts.slice(0, 20),
    unscheduled,
  };
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsDateUtc(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

function inferAcademicWeekYear(weekNum, semesterStr, refYear = new Date().getFullYear()) {
  const m = String(semesterStr || '').toUpperCase().match(/HK(2\d|3[0-5])([123])/);
  if (m) {
    const acYear = 2000 + Number(m[1]);
    const term = Number(m[2]);
    if (term === 1) return weekNum >= 25 ? acYear : acYear + 1;
    return acYear + 1;
  }
  return refYear;
}

function isoWeekWeekdayDateStr(weekNum, hcmutDay, year) {
  // hcmutDay: Mon=2..Sat=7 -> offset from Monday = hcmutDay - 2
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dow = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4);
  week1Mon.setUTCDate(jan4.getUTCDate() - dow + 1);
  const dt = new Date(week1Mon);
  dt.setUTCDate(week1Mon.getUTCDate() + (weekNum - 1) * 7 + (hcmutDay - 2));
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}`;
}

function nextWeekdayDate(hcmutDay, referenceDate = new Date()) {
  // HCMUT: Mon=2..Sat=7 -> JS getDay: Mon=1..Sat=6
  const targetJsDay = hcmutDay - 1;
  const d = new Date(referenceDate);
  const diff = (targetJsDay - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function normalizeExamTime(raw) {
  const m = String(raw || '07:30').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return '07:30:00';
  return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
}

function exportToIcs({
  timetable = [],
  deadlines = [],
  dkmhWindows = [],
  exams = [],
  calendarName = 'MyBK Desktop',
} = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MyBK Desktop//HCMUT Study Planner//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Ho_Chi_Minh',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Ho_Chi_Minh',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700',
    'TZNAME:+07',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  const stamp = formatIcsDateUtc(new Date()) || '20260101T000000Z';
  let seq = 1;

  const pushEvent = ({ uid, summary, description, location, dtStart, dtEnd, tzid, rrule, rdates }) => {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid || `mybk-${seq++}@mybk.desktop`}`);
    lines.push(`DTSTAMP:${stamp}`);
    if (tzid) {
      lines.push(`DTSTART;TZID=${tzid}:${dtStart}`);
      if (dtEnd) lines.push(`DTEND;TZID=${tzid}:${dtEnd}`);
    } else {
      lines.push(`DTSTART:${dtStart}`);
      if (dtEnd) lines.push(`DTEND:${dtEnd}`);
    }
    if (rrule) lines.push(`RRULE:${rrule}`);
    if (Array.isArray(rdates) && rdates.length > 0) {
      const rdatePrefix = tzid ? `RDATE;TZID=${tzid}:` : 'RDATE:';
      lines.push(`${rdatePrefix}${rdates.join(',')}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
    lines.push('END:VEVENT');
  };

  // 1. Weekly Timetable classes (exact HCMUT ISO weeks via RDATE when available, 15-week RRULE fallback)
  let ttIdx = 0;
  for (const item of timetable || []) {
    const slot = normalizeSlot(item, item);
    if (!slot) continue;
    ttIdx += 1;
    const startT = (PERIOD_TIMES[slot.startPeriod] || ['070000'])[0];
    const endT = (PERIOD_TIMES[slot.endPeriod] || ['075000', '075000'])[1];
    const byDay = ['', '', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][slot.day] || 'MO';
    const courseLabel = slot.courseName || item.name || '';
    const summary = `${slot.courseCode}${courseLabel ? ` ${courseLabel}` : ''}${slot.group ? ` (${slot.group})` : ''}`.trim();
    const sortedWeeks = [...new Set((slot.weeks || []).map(Number).filter((w) => Number.isInteger(w) && w >= 1 && w <= 53))].sort((a, b) => a - b);
    const roomSlug = String(slot.room || 'na').replace(/[^A-Za-z0-9]/g, '');
    const uid = `mybk-tt-${slot.courseCode}-${slot.group || 'g'}-${slot.day}-${slot.startPeriod}-${roomSlug}-${ttIdx}@mybk.desktop`;

    if (sortedWeeks.length > 0) {
      const semesterStr = item.semester || slot.semester || '';
      const dates = sortedWeeks.map((w) => isoWeekWeekdayDateStr(w, slot.day, inferAcademicWeekYear(w, semesterStr)));
      const firstDate = dates[0];
      const extraDates = dates.slice(1).map((d) => `${d}T${startT}`);
      pushEvent({
        uid,
        summary,
        description: `Tiết ${slot.startPeriod}–${slot.endPeriod}${slot.lecturer ? ` · GV: ${slot.lecturer}` : ''} · Tuần: ${sortedWeeks.join(',')}`,
        location: slot.room || slot.campus || 'HCMUT',
        dtStart: `${firstDate}T${startT}`,
        dtEnd: `${firstDate}T${endT}`,
        tzid: 'Asia/Ho_Chi_Minh',
        rdates: extraDates,
      });
    } else {
      const dateStr = nextWeekdayDate(slot.day);
      pushEvent({
        uid,
        summary,
        description: `Tiết ${slot.startPeriod}–${slot.endPeriod}${slot.lecturer ? ` · GV: ${slot.lecturer}` : ''}`,
        location: slot.room || slot.campus || 'HCMUT',
        dtStart: `${dateStr}T${startT}`,
        dtEnd: `${dateStr}T${endT}`,
        tzid: 'Asia/Ho_Chi_Minh',
        rrule: `FREQ=WEEKLY;BYDAY=${byDay};COUNT=15`,
      });
    }
  }

  // 2. LMS Deadlines
  for (const dl of deadlines || []) {
    if (!dl || !dl.dueAt) continue;
    const due = new Date(dl.dueAt);
    const dtEnd = formatIcsDateUtc(due);
    if (!dtEnd) continue;
    const dtStart = formatIcsDateUtc(new Date(due.getTime() - 30 * 60 * 1000)) || dtEnd;
    pushEvent({
      uid: `mybk-dl-${dl.id || seq++}@mybk.desktop`,
      summary: `[Deadline] ${dl.courseCode ? `${dl.courseCode} — ` : ''}${dl.title || 'Bài tập BK-LMS'}`,
      description: dl.url ? `BK-LMS: ${dl.url}` : 'Hạn nộp trên BK-LMS',
      dtStart,
      dtEnd,
    });
  }

  // 3. ĐKMH Registration Windows
  for (const win of dkmhWindows || []) {
    if (!win || !win.startAt) continue;
    const start = formatIcsDateUtc(win.startAt);
    if (!start) continue;
    const end = win.endAt ? formatIcsDateUtc(win.endAt) : formatIcsDateUtc(new Date(new Date(win.startAt).getTime() + 2 * 3600 * 1000));
    pushEvent({
      uid: `mybk-dkmh-${win.id || seq++}@mybk.desktop`,
      summary: `[ĐKMH] ${win.name || win.title || 'Đợt đăng ký môn học'}`,
      description: win.note || 'Cổng Đăng ký Môn học HCMUT',
      dtStart: start,
      dtEnd: end || start,
    });
  }

  // 4. Exam Schedule
  for (const ex of exams || []) {
    if (!ex) continue;
    let startDate = null;
    if (ex.dateTime || ex.startAt) {
      startDate = new Date(ex.dateTime || ex.startAt);
    } else if (ex.date) {
      const tStr = normalizeExamTime(ex.startTime || ex.time || '07:30');
      startDate = new Date(`${ex.date}T${tStr}+07:00`);
    }
    if (!startDate || Number.isNaN(startDate.getTime())) continue;
    const dtStart = formatIcsDateUtc(startDate);
    const dtEnd = formatIcsDateUtc(new Date(startDate.getTime() + 90 * 60 * 1000));
    pushEvent({
      uid: `mybk-exam-${ex.id || seq++}@mybk.desktop`,
      summary: `[Thi] ${ex.courseCode ? `${ex.courseCode} — ` : ''}${ex.title || ex.courseName || ex.name || 'Lịch thi'}`,
      description: ex.note || 'Lịch thi HCMUT',
      location: ex.room || 'HCMUT',
      dtStart,
      dtEnd,
    });
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

module.exports = {
  PERIOD_TIMES,
  hasTimeConflict,
  buildTimetableOptions,
  exportToIcs,
};
