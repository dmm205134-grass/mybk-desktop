/**
 * MyBK Desktop v4.0.0 — 3-Tier Portal Sync Engine & Read-Only ĐKMH Highlight
 *
 * Zero external dependencies. CommonJS module.
 * - 5 pure script builders returning self-contained IIFE strings (all pass `new vm.Script(script)`).
 * - 5 pure payload normalizers & manual text parsers matching `PROJECT.md` contracts.
 * - HCMUT-specific Vietnamese parsing helpers (course codes, days, period masks, weeks, dates, campuses).
 *
 * SAFETY INVARIANT for `buildDkmhHighlightScript`:
 * Strictly read-only visual overlay. NEVER triggers clicks, submits, synthetic events,
 * or mutates form/input state on the ĐKMH portal.
 */

const HCMUT_CODE_RE = /(?:^|[^A-Z0-9])([A-Z]{2}\d{4})(?=$|[^A-Z0-9])/i;

// ---------------------------------------------------------------------------
// Pure Vietnamese / HCMUT Parsing Helpers
// ---------------------------------------------------------------------------

function normalizeWhitespace(value) {
  return String(value == null ? '' : value)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripDiacritics(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function extractCourseCode(text) {
  if (text == null) return '';
  const match = String(text).match(HCMUT_CODE_RE);
  return match ? match[1].toUpperCase() : '';
}

function parseVietnameseDay(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') {
    const n = Math.trunc(raw);
    return n >= 2 && n <= 8 ? n : null;
  }

  const trimmed = normalizeWhitespace(raw);
  if (!trimmed) return null;

  // Reject period-range tokens like "T7-9" or "T2-4"
  if (/^t\s*\d{1,2}\s*[-–]\s*\d{1,2}$/i.test(trimmed)) {
    return null;
  }

  const folded = stripDiacritics(trimmed).toLowerCase();

  // Sunday / Chủ nhật (match bare "CN" only when whole cell or prefixed with Thứ/Ngày)
  if (
    /^(?:(?:thu|ngay)\s+)?cn$/.test(folded) ||
    /^(?:chu\s*nhat|sun(?:day)?|8)$/.test(folded) ||
    /\bchu\s*nhat\b/.test(folded) ||
    /\bsunday\b/i.test(trimmed)
  ) {
    return 8;
  }

  // Numeric day with optional prefix: Thứ 2, Thu 2, T2, Th2, 2..7
  const numMatch = folded.match(/^(?:thu\s*|th\s*|t\s*)?([2-7])$/);
  if (numMatch) {
    return Number(numMatch[1]);
  }
  const inlineNumMatch = folded.match(/\b(?:thu\s+|th\s*)([2-7])\b|\bt([2-7])\b(?!\s*[-–]\s*\d)/);
  if (inlineNumMatch) {
    return Number(inlineNumMatch[1] || inlineNumMatch[2]);
  }

  // Vietnamese word days
  const viWords = {
    hai: 2,
    ba: 3,
    tu: 4,
    nam: 5,
    sau: 6,
    bay: 7,
  };
  const viWordMatch = folded.match(/\bthu\s+(hai|ba|tu|nam|sau|bay)\b/);
  if (viWordMatch) {
    return viWords[viWordMatch[1]];
  }

  // English day names (checked on original trimmed text so Vietnamese "Thư"/"Thủ" never becomes "thu")
  const enShortMatch = trimmed.match(/^(mon|tue|wed|thu|fri|sat|sun)\.?$/i);
  if (enShortMatch) {
    const enShortMap = { mon: 2, tue: 3, wed: 4, thu: 5, fri: 6, sat: 7, sun: 8 };
    return enShortMap[enShortMatch[1].toLowerCase()];
  }
  const enFullWords = [
    [/\bmonday\b/i, 2],
    [/\btuesday\b/i, 3],
    [/\bwednesday\b/i, 4],
    [/\bthursday\b/i, 5],
    [/\bfriday\b/i, 6],
    [/\bsaturday\b/i, 7],
    [/\bsunday\b/i, 8],
  ];
  for (const [re, dayNum] of enFullWords) {
    if (re.test(trimmed)) return dayNum;
  }

  return null;
}

function cleanLmsCourseName(rawName) {
  let n = normalizeWhitespace(rawName || '').replace(/^Course\s*name\s*:?\s*/i, '').trim();
  if (!n) return '';
  // Deduplicate Moodle .multiline repeated title (e.g. "Title (EE1010)_GV ... Title (EE1010)_GV ...")
  const codeMatch = n.match(/\(([A-Z]{2}\d{4})\)/i);
  if (codeMatch) {
    const firstIdx = n.indexOf(codeMatch[0]);
    const secondIdx = n.indexOf(codeMatch[0], firstIdx + codeMatch[0].length);
    if (secondIdx > firstIdx + 6) {
      const prefixBeforeCode = n.slice(0, firstIdx).trim();
      if (prefixBeforeCode.length >= 4) {
        const dupStart = n.indexOf(prefixBeforeCode, firstIdx + 1);
        if (dupStart > firstIdx) {
          n = n.slice(0, dupStart).trim();
        }
      }
    }
  }
  if (n.length >= 40) {
    const probe = n.slice(0, 22).trim();
    if (probe.length >= 16) {
      const dupIdx = n.indexOf(probe, 22);
      if (dupIdx > 22) {
        n = n.slice(0, dupIdx).trim();
      }
    }
  }
  n = n.replace(/\s*(?:\.{3}|…)\s*$/, '').trim();
  return n;
}

function parsePeriods(raw) {
  if (raw == null) return null;

  if (Array.isArray(raw)) {
    const nums = [...new Set(raw.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 16))]
      .sort((a, b) => a - b);
    if (!nums.length) return null;
    return { startPeriod: nums[0], endPeriod: nums[nums.length - 1], periods: nums };
  }

  if (typeof raw === 'number') {
    const n = Math.trunc(raw);
    if (n >= 1 && n <= 16) {
      return { startPeriod: n, endPeriod: n, periods: [n] };
    }
    return null;
  }

  const trimmed = normalizeWhitespace(raw);
  if (!trimmed) return null;

  // Reject HCMUT room codes (e.g. "H6-302", "B1-204", "A4-101", "C5-202", "CS2-H6-302")
  if (
    /^(?:CS[12][-\s]*)?[A-Z]\d{1,2}[-.\s]\d{2,4}$/i.test(trimmed) &&
    !/^t\s*(?:1[0-6]|[1-9])\s*[-–]\s*(?:1[0-6]|[1-9])$/i.test(trimmed)
  ) {
    return null;
  }

  // 1. HCMUT fixed-width slot mask format, e.g. "123---", "--456-", "------789---", "---------012"
  const compactMask = trimmed.replace(/\s+/g, '');
  if (/^[-_0-9]+$/.test(compactMask) && /[-_]/.test(compactMask) && /\d/.test(compactMask)) {
    // Distinguish slot mask from simple range like "1-3" or "10-12"
    const isSimpleRange = /^\d{1,2}-\d{1,2}$/.test(compactMask);
    if (!isSimpleRange && compactMask.length >= 4) {
      const periods = [];
      let seenZero = false;
      for (let i = 0; i < compactMask.length; i += 1) {
        const ch = compactMask[i];
        if (ch === '-' || ch === '_') continue;
        const digit = Number(ch);
        let period;
        if (digit === 0) {
          seenZero = true;
          period = i >= 9 ? i + 1 : 10;
        } else if (seenZero || i >= 9) {
          period = i >= 9 ? i + 1 : 10 + digit;
        } else {
          period = digit;
        }
        if (period >= 1 && period <= 16) {
          periods.push(period);
        }
      }
      const unique = [...new Set(periods)].sort((a, b) => a - b);
      if (unique.length) {
        return {
          startPeriod: unique[0],
          endPeriod: unique[unique.length - 1],
          periods: unique,
        };
      }
    }
  }

  // Strip leading "Tiết" / "Tiet" / "T" / "P" label
  const cleaned = stripDiacritics(trimmed)
    .replace(/^(?:tiet|period|periods|t|p)\s*[:.]?\s*/i, '')
    .trim();

  if (!cleaned) return null;

  const set = new Set();

  // 2. Range tokens: "1-3", "1 - 3", "1..3", "1->3", "10-12", "1-3, 7-9"
  const parts = cleaned.split(/[,;/]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*(?:-|–|—|\.\.|->|to|đến|den)\s*(\d+)$/i);
    if (rangeMatch) {
      let a = Number(rangeMatch[1]);
      let b = Number(rangeMatch[2]);
      if (a < 1 || a > 16 || b < 1 || b > 16) continue;
      if (a > b) [a, b] = [b, a];
      for (let p = a; p <= b; p += 1) {
        set.add(p);
      }
      continue;
    }

    // Space-separated list of single numbers: "1 2 3"
    if (/^\d{1,2}(?:\s+\d{1,2})*$/.test(part)) {
      for (const tok of part.split(/\s+/)) {
        const n = Number(tok);
        if (n >= 1 && n <= 16) set.add(n);
      }
      continue;
    }

    // Fallback: extract embedded range like "Tiết 1-3 (CS2)" without matching room codes like "H6-302"
    const embeddedRange = part.match(
      /(?:^|\s|(?:tiet|period|periods|t)\s*[:.]?\s*)(\d+)\s*(?:-|–|\.\.|->)\s*(\d+)(?=$|\s|[,;.)\]])/i
    );
    if (embeddedRange) {
      let a = Number(embeddedRange[1]);
      let b = Number(embeddedRange[2]);
      if (a < 1 || a > 16 || b < 1 || b > 16) continue;
      if (a > b) [a, b] = [b, a];
      for (let p = a; p <= b; p += 1) {
        set.add(p);
      }
      continue;
    }

    const singleMatch = part.match(/^(\d{1,2})$/);
    if (singleMatch) {
      const n = Number(singleMatch[1]);
      if (n >= 1 && n <= 16) set.add(n);
    }
  }

  const periods = [...set].sort((a, b) => a - b);
  if (!periods.length) return null;

  return {
    startPeriod: periods[0],
    endPeriod: periods[periods.length - 1],
    periods,
  };
}

function parseWeeks(raw) {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 53))]
      .sort((a, b) => a - b);
  }

  const trimmed = normalizeWhitespace(raw);
  if (!trimmed) return [];

  // HCMUT week mask format: e.g. "123--67---"
  const compactMask = trimmed.replace(/\s+/g, '');
  if (/^[-_0-9]+$/.test(compactMask) && /[-_]/.test(compactMask) && /\d/.test(compactMask)) {
    const isSimpleRange = /^\d{1,2}-\d{1,2}$/.test(compactMask);
    if (!isSimpleRange && compactMask.length >= 4) {
      const weeks = [];
      for (let i = 0; i < compactMask.length; i += 1) {
        const ch = compactMask[i];
        if (ch !== '-' && ch !== '_') {
          const w = i + 1;
          if (w >= 1 && w <= 53) weeks.push(w);
        }
      }
      if (weeks.length) return weeks;
    }
  }

  const cleaned = stripDiacritics(trimmed)
    .replace(/^(?:tuan|week|weeks|w)\s*[:.]?\s*/i, '')
    .trim();

  const set = new Set();
  const parts = cleaned.split(/[,;|]+/).map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d{1,2})\s*(?:-|–|—|\.\.|->)\s*(\d{1,2})$/);
    if (rangeMatch) {
      let a = Number(rangeMatch[1]);
      let b = Number(rangeMatch[2]);
      if (a > b) [a, b] = [b, a];
      for (let w = a; w <= b; w += 1) {
        if (w >= 1 && w <= 53) set.add(w);
      }
      continue;
    }

    const tokens = part.split(/\s+/).filter(Boolean);
    for (const tok of tokens) {
      const m = tok.match(/^(\d{1,2})$/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 1 && n <= 53) set.add(n);
      }
    }
  }

  return [...set].sort((a, b) => a - b);
}

function buildVietnamIso(year, month, day, hour, minute, second = 0) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    !Number.isInteger(second)
  ) {
    return null;
  }
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return null;
  }

  // Validate real calendar date in UTC before subtracting +07:00 offset
  const check = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  // Vietnam time is UTC+07:00
  const utcMs = Date.UTC(year, month - 1, day, hour - 7, minute, second, 0);
  const d = new Date(utcMs);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseTimeComponents(timeStr, defaultTime = '23:59') {
  const defMatch = String(defaultTime || '23:59').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const defH = defMatch ? Number(defMatch[1]) : 23;
  const defM = defMatch ? Number(defMatch[2]) : 59;
  const defS = defMatch && defMatch[3] ? Number(defMatch[3]) : 0;

  if (!timeStr) {
    return { hour: defH, minute: defM, second: defS };
  }

  const m = String(timeStr).trim().match(/^(\d{1,2})[:h](\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) {
    return { hour: defH, minute: defM, second: defS };
  }

  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const second = m[3] ? Number(m[3]) : 0;
  const meridiem = m[4] ? m[4].toUpperCase() : '';

  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;

  return { hour, minute, second };
}

function parseVietnameseDateTime(raw, options = {}) {
  const defaultTime = options.defaultTime || '23:59';
  if (raw == null || raw === '') return null;

  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = Math.abs(raw) < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const str = normalizeWhitespace(raw);
  if (!str) return null;

  // 1. Numeric Unix timestamp string (10-digit seconds or 13-digit ms)
  if (/^\d{10}$/.test(str)) {
    const d = new Date(Number(str) * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (/^\d{13}$/.test(str)) {
    const d = new Date(Number(str));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // 2. ISO-8601 with explicit timezone (Z or +/-HH:MM) — validate real calendar date before parsing
  const isoTzMatch = str.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i
  );
  if (isoTzMatch) {
    const year = Number(isoTzMatch[1]);
    const month = Number(isoTzMatch[2]);
    const day = Number(isoTzMatch[3]);
    const hour = Number(isoTzMatch[4]);
    const minute = Number(isoTzMatch[5]);
    const second = isoTzMatch[6] ? Number(isoTzMatch[6]) : 0;
    if (
      year < 1970 || year > 2100 ||
      month < 1 || month > 12 ||
      day < 1 || day > 31 ||
      hour > 23 || minute > 59 || second > 59
    ) {
      return null;
    }
    const check = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // 3. ISO-8601 without timezone: "2026-10-15 23:59" or "2026-10-15T23:59:00" or "2026-10-15"
  const isoLocal = str.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?))?$/i
  );
  if (isoLocal) {
    const t = parseTimeComponents(isoLocal[4], defaultTime);
    return buildVietnamIso(
      Number(isoLocal[1]),
      Number(isoLocal[2]),
      Number(isoLocal[3]),
      t.hour,
      t.minute,
      t.second
    );
  }

  // 4. Vietnamese numeric: "dd/mm/yyyy HH:mm", "Thứ 5, 15/10/2026, 23:59", "15-10-2026 11:59 PM"
  const dmyAfterTime = str.match(
    /(\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[AP]M)?)\s*[, -]*\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/i
  );
  if (dmyAfterTime) {
    const t = parseTimeComponents(dmyAfterTime[1], defaultTime);
    return buildVietnamIso(
      Number(dmyAfterTime[4]),
      Number(dmyAfterTime[3]),
      Number(dmyAfterTime[2]),
      t.hour,
      t.minute,
      t.second
    );
  }

  const dmyMatch = str.match(
    /(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\s,]+(\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[AP]M)?))?/i
  );
  if (dmyMatch) {
    const t = parseTimeComponents(dmyMatch[4], defaultTime);
    return buildVietnamIso(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]),
      Number(dmyMatch[1]),
      t.hour,
      t.minute,
      t.second
    );
  }

  const folded = stripDiacritics(str);

  // 5. Vietnamese month name: "15 Thang 10 2026, 23:59" or "15 thg 10, 2026 11:59 PM"
  const viMonthMatch = folded.match(
    /(\d{1,2})\s+(?:thang|thg)\s*(\d{1,2})[\s,]+(\d{4})(?:[\s,]+(\d{1,2}[:h]\d{2}(?::\d{2})?(?:\s*[AP]M)?))?/i
  );
  if (viMonthMatch) {
    const t = parseTimeComponents(viMonthMatch[4], defaultTime);
    return buildVietnamIso(
      Number(viMonthMatch[3]),
      Number(viMonthMatch[2]),
      Number(viMonthMatch[1]),
      t.hour,
      t.minute,
      t.second
    );
  }

  // 6. English Moodle dates: "Thursday, 15 October 2026, 11:59 PM", "15 Oct 2026 23:59", "October 15, 2026, 11:59 PM"
  const MONTHS = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };

  const enDmy = folded.match(
    /(\d{1,2})\s+([A-Za-z]+)\.?\s*,?\s*(\d{4})(?:[\s,]+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?))?/i
  );
  if (enDmy && MONTHS[enDmy[2].toLowerCase()]) {
    const t = parseTimeComponents(enDmy[4], defaultTime);
    return buildVietnamIso(
      Number(enDmy[3]),
      MONTHS[enDmy[2].toLowerCase()],
      Number(enDmy[1]),
      t.hour,
      t.minute,
      t.second
    );
  }

  const enMdy = folded.match(
    /([A-Za-z]+)\.?\s+(\d{1,2})\s*,?\s*(\d{4})(?:[\s,]+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?))?/i
  );
  if (enMdy && MONTHS[enMdy[1].toLowerCase()]) {
    const t = parseTimeComponents(enMdy[4], defaultTime);
    return buildVietnamIso(
      Number(enMdy[3]),
      MONTHS[enMdy[1].toLowerCase()],
      Number(enMdy[2]),
      t.hour,
      t.minute,
      t.second
    );
  }

  return null;
}

function inferCampus(roomOrText) {
  if (roomOrText == null) return '';
  const text = normalizeWhitespace(roomOrText);
  if (!text) return '';
  const folded = stripDiacritics(text).toUpperCase();

  // CS2 indicators: H1, H2, H3, H6, CS2, Dĩ An, Làng ĐH
  if (
    /(?:^|[\s,(/-])(?:H[1236](?:[-.\s]?\d{2,4}|\b)|CS\s*2|CO\s*SO\s*2)\b/.test(folded) ||
    /\b(?:DI\s*AN|LANG\s*DH|LANG\s*DAI\s*HOC|THU\s*DUC)\b/.test(folded)
  ) {
    return 'CS2';
  }

  // CS1 indicators: A1..A5, B1..B11, C1..C6, CS1, Lý Thường Kiệt
  if (
    /(?:^|[\s,(/-])(?:(?:A[1-5]|B(?:1[01]|[1-9])|C[1-6])(?:[-.\s]?\d{2,4}|\b)|CS\s*1|CO\s*SO\s*1)\b/.test(folded) ||
    /\b(?:LY\s*THUONG\s*KIET|LTK)\b/.test(folded)
  ) {
    return 'CS1';
  }

  return '';
}

function parseNumberOrNull(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).trim().replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function convertGrade(rawGrade10, rawLetter) {
  const grade10 = parseNumberOrNull(rawGrade10);
  const rawLetterTrimmed = normalizeWhitespace(rawLetter);
  const upperLetter = rawLetterTrimmed.toUpperCase();

  // Pass / exempt codes (must check Vietnamese 'Đ' BEFORE stripping diacritics so 'Đ' != 'D')
  const PASS_EXEMPT = new Set(['Đ', 'P', 'DT', 'M', 'MT', 'R', 'DAT', 'ĐẠT', 'ĐÃ ĐẠT', 'DA DAT', 'PASS']);
  if (PASS_EXEMPT.has(upperLetter)) {
    return {
      grade10: null,
      grade4: null,
      letter: upperLetter === 'ĐẠT' || upperLetter === 'DAT' || upperLetter === 'ĐÃ ĐẠT' || upperLetter === 'DA DAT' ? 'Đ' : upperLetter,
      status: 'completed',
    };
  }

  // Explicitly incomplete / withdrawn
  if (upperLetter === 'I' || upperLetter === 'W') {
    return {
      grade10: null,
      grade4: null,
      letter: upperLetter,
      status: 'in_progress',
    };
  }

  // HCMUT special numeric grade codes on StInfo:
  // 12 = Miễn học (MT) -> completed, counts toward credits, excluded from GPA
  // 21 = Đạt (DT) -> completed, excluded from GPA
  // 11 = Rớt môn (F) -> failed, 0.0 in semester GPA
  // 13 = Vắng thi (VT) -> failed, 0.0 in semester GPA
  if (grade10 === 12 || grade10 === 21) {
    return {
      grade10: null,
      grade4: null,
      letter: upperLetter || (grade10 === 12 ? 'MT' : 'DT'),
      status: 'completed',
    };
  }
  if (grade10 === 11 || grade10 === 13 || upperLetter === 'VT') {
    return {
      grade10: 0,
      grade4: 0.0,
      letter: upperLetter || (grade10 === 13 ? 'VT' : 'F'),
      status: 'failed',
    };
  }

  // If numeric grade10 is present, use HCMUT 4.0 conversion scale
  if (grade10 !== null && grade10 >= 0 && grade10 <= 10) {
    if (grade10 >= 8.5) {
      return { grade10, grade4: 4.0, letter: upperLetter || (grade10 >= 9.5 ? 'A+' : 'A'), status: 'completed' };
    }
    if (grade10 >= 8.0) {
      return { grade10, grade4: 3.5, letter: upperLetter || 'B+', status: 'completed' };
    }
    if (grade10 >= 7.0) {
      return { grade10, grade4: 3.0, letter: upperLetter || 'B', status: 'completed' };
    }
    if (grade10 >= 6.5) {
      return { grade10, grade4: 2.5, letter: upperLetter || 'C+', status: 'completed' };
    }
    if (grade10 >= 5.5) {
      return { grade10, grade4: 2.0, letter: upperLetter || 'C', status: 'completed' };
    }
    if (grade10 >= 5.0) {
      return { grade10, grade4: 1.5, letter: upperLetter || 'D+', status: 'completed' };
    }
    if (grade10 >= 4.0) {
      return { grade10, grade4: 1.0, letter: upperLetter || 'D', status: 'completed' };
    }
    // A bare "0" with no explicit "F" letter usually comes from untaken/blank curriculum rows on StInfo
    if (grade10 === 0 && upperLetter !== 'F') {
      return { grade10: null, grade4: null, letter: '', status: 'not_started' };
    }
    return { grade10, grade4: 0.0, letter: upperLetter || 'F', status: 'failed' };
  }

  // Letter-only mapping
  const LETTER_MAP = {
    'A+': { grade4: 4.0, status: 'completed' },
    A: { grade4: 4.0, status: 'completed' },
    'B+': { grade4: 3.5, status: 'completed' },
    B: { grade4: 3.0, status: 'completed' },
    'C+': { grade4: 2.5, status: 'completed' },
    C: { grade4: 2.0, status: 'completed' },
    'D+': { grade4: 1.5, status: 'completed' },
    D: { grade4: 1.0, status: 'completed' },
    F: { grade4: 0.0, status: 'failed' },
  };
  if (LETTER_MAP[upperLetter]) {
    return {
      grade10: null,
      grade4: LETTER_MAP[upperLetter].grade4,
      letter: upperLetter,
      status: LETTER_MAP[upperLetter].status,
    };
  }

  return {
    grade10: null,
    grade4: null,
    letter: upperLetter || '',
    status: 'in_progress',
  };
}

function normalizeSemesterTag(raw) {
  const s = normalizeWhitespace(raw);
  if (!s) return '';

  // Strict HCMUT 3-digit semester tag: HK201..HK353 (years 2020-2035, term 1/2/3)
  const hk3 = s.match(/(?:^|[^A-Z0-9])HK\s*(2\d|3[0-5])([123])(?=$|[^0-9])/i);
  if (hk3) return `HK${hk3[1]}${hk3[2]}`;

  // 5-digit HCMUT StInfo code: 20241, 20252, 20261, 20263
  const code5 = s.match(/(?:^|[^0-9])(20[2-3]\d)([123])(?=$|[^0-9])/);
  if (code5) return `HK${code5[1].slice(-2)}${code5[2]}`;

  const folded = stripDiacritics(s);
  const fullMatch = folded.match(/(?:hoc\s*ky|hk|semester)\s*(?:\(\s*semester\s*\)\s*)?([123]|he|summer)\s*(?:nam\s*hoc\s*)?[-/(\s]*(20[2-3]\d)\s*[-–/]\s*(20[2-3]\d)\)?/i);
  if (fullMatch) {
    const tRaw = fullMatch[1].toLowerCase();
    const term = (tRaw === 'he' || tRaw === 'summer') ? '3' : tRaw;
    return `HK${fullMatch[2].slice(-2)}${term}`;
  }
  const yearFirst = folded.match(/(20[2-3]\d)\s*[-–/]\s*(20[2-3]\d)\s*[-/(\s]*(?:hk|hoc\s*ky)\s*([123]|he|summer)\b/i);
  if (yearFirst) {
    const tRaw = yearFirst[3].toLowerCase();
    const term = (tRaw === 'he' || tRaw === 'summer') ? '3' : tRaw;
    return `HK${yearFirst[1].slice(-2)}${term}`;
  }

  // Standalone 3-digit HCMUT code like "241", "252", "253"
  const bare3 = s.match(/^(2\d|3[0-5])([123])$/);
  if (bare3) return `HK${bare3[1]}${bare3[2]}`;

  // Curriculum relative semester HK1..HK8
  const relHk = s.match(/^HK\s*([1-8])$/i);
  if (relHk) return `HK${relHk[1]}`;

  return '';
}

// ---------------------------------------------------------------------------
// 5 Pure Script Builders (IIFE strings, all pass `new vm.Script(script)`)
// ---------------------------------------------------------------------------

function buildStInfoExtractScript() {
  return `(() => {
    try {
      const clean = (s) => String(s == null ? '' : s).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
      const fold = (s) => clean(s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
      const getText = (el) => clean(el ? (el.innerText || el.textContent || '') : '');

      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const title = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';

      const profile = {
        studentId: '',
        fullName: '',
        major: '',
        cohort: '',
        className: '',
        gpa10: null,
        gpa4: null,
        completedCredits: null,
      };

      const applyProfilePair = (labelRaw, valueRaw) => {
        const label = fold(labelRaw);
        const value = clean(valueRaw);
        if (!label || !value) return;
        if (!profile.studentId && /(mssv|ma\\s*sv|ma\\s*so\\s*sinh\\s*vien)/.test(label)) {
          const m = value.match(/\\b(\\d{6,10})\\b/);
          if (m) profile.studentId = m[1];
        } else if (!profile.fullName && /(ho\\s*va\\s*ten|ho\\s*ten|sinh\\s*vien)/.test(label) && !/(ma|mssv)/.test(label)) {
          profile.fullName = value;
        } else if (!profile.major && /(chuyen\\s*nganh|nganh)/.test(label)) {
          profile.major = value;
        } else if (!profile.cohort && /(khoa|nien\\s*khoa)/.test(label)) {
          profile.cohort = value;
        } else if (!profile.className && /(^lop$|lop\\s*sh|lop\\s*sinh\\s*hoat|ma\\s*lop)/.test(label)) {
          profile.className = value;
        } else if (profile.gpa4 == null && /(gpa\\s*4|he\\s*4|tich\\s*luy.*4|diem\\s*tb.*4)/.test(label)) {
          const m = value.replace(',', '.').match(/\\d+(?:\\.\\d+)?/);
          if (m) profile.gpa4 = Number(m[0]);
        } else if (profile.gpa10 == null && /(gpa\\s*10|he\\s*10|tich\\s*luy.*10|diem\\s*tb.*10|diem\\s*trung\\s*binh)/.test(label)) {
          const m = value.replace(',', '.').match(/\\d+(?:\\.\\d+)?/);
          if (m) profile.gpa10 = Number(m[0]);
        } else if (profile.completedCredits == null && /(tin\\s*chi\\s*tich\\s*luy|tc\\s*tich\\s*luy|so\\s*tc\\s*tich\\s*luy|completed\\s*credits)/.test(label)) {
          const m = value.match(/\\d+/);
          if (m) profile.completedCredits = Number(m[0]);
        }
      };

      const dts = Array.from(document.querySelectorAll('dt'));
      for (const dt of dts) {
        const dd = dt.nextElementSibling;
        if (dd && dd.tagName && dd.tagName.toUpperCase() === 'DD') {
          applyProfilePair(getText(dt), getText(dd));
        }
      }

      const infoBlocks = Array.from(document.querySelectorAll('[data-profile], .profile-item, .info-row, .student-info p, .student-info li, .student-info div'));
      for (const block of infoBlocks) {
        const txt = getText(block);
        const idx = txt.indexOf(':');
        if (idx > 0 && idx < 45) {
          applyProfilePair(txt.slice(0, idx), txt.slice(idx + 1));
        }
      }

      const bodyText = getText(document.body);
      if (bodyText) {
        const regexPairs = [
          [/MSSV\\s*[:\\-]\\s*(\\d{6,10})/i, (m) => { if (!profile.studentId) profile.studentId = m[1]; }],
          [/(?:Họ\\s*và\\s*tên|Họ\\s*tên)\\s*[:\\-]\\s*([^\\n|;]{3,60})/i, (m) => { if (!profile.fullName) profile.fullName = clean(m[1]); }],
          [/(?:Chuyên\\s*ngành|Ngành)\\s*[:\\-]\\s*([^\\n|;]{3,80})/i, (m) => { if (!profile.major) profile.major = clean(m[1]); }],
          [/(?:Khóa|Niên\\s*khóa)\\s*[:\\-]\\s*([^\\n|;]{2,20})/i, (m) => { if (!profile.cohort) profile.cohort = clean(m[1]); }],
          [/Lớp\\s*[:\\-]\\s*([A-Za-z0-9_\\-]{3,25})/i, (m) => { if (!profile.className) profile.className = clean(m[1]); }],
          [/(?:GPA\\s*(?:hệ\\s*)?4|ĐTB\\s*tích\\s*lũy\\s*(?:hệ\\s*)?4)\\s*[:\\-]\\s*(\\d+(?:[.,]\\d+)?)/i, (m) => { if (profile.gpa4 == null) profile.gpa4 = Number(m[1].replace(',', '.')); }],
          [/(?:GPA\\s*(?:hệ\\s*)?10|ĐTB\\s*tích\\s*lũy\\s*(?:hệ\\s*)?10)\\s*[:\\-]\\s*(\\d+(?:[.,]\\d+)?)/i, (m) => { if (profile.gpa10 == null) profile.gpa10 = Number(m[1].replace(',', '.')); }],
          [/(?:Tín\\s*chỉ\\s*tích\\s*lũy|TC\\s*tích\\s*lũy|Số\\s*TC\\s*tích\\s*lũy)\\s*[:\\-]\\s*(\\d+)/i, (m) => { if (profile.completedCredits == null) profile.completedCredits = Number(m[1]); }],
        ];
        for (const [re, apply] of regexPairs) {
          const m = bodyText.match(re);
          if (m) apply(m);
        }
      }

      const rawTranscriptRows = [];
      const rawTermSummaries = [];
      const rawTimetableRows = [];
      const rawExamRows = [];

      const docs = [document];
      try {
        for (const frame of Array.from(document.querySelectorAll('iframe'))) {
          try {
            if (frame.contentDocument && frame.contentDocument.body) {
              docs.push(frame.contentDocument);
            }
          } catch {}
        }
      } catch {}

      const getExpandedColCount = (row) => {
        const cells = Array.from(row.querySelectorAll('th, td'));
        let total = 0;
        for (const c of cells) {
          const rawSpan = (c && typeof c.getAttribute === 'function' && c.getAttribute('colspan')) || (c && c.colSpan) || 1;
          const spanAttr = parseInt(rawSpan, 10);
          total += Number.isFinite(spanAttr) && spanAttr > 1 && spanAttr <= 6 ? spanAttr : 1;
        }
        return total;
      };

      const collectTableGrid = (tableEl) => {
        if (tableEl.tagName === 'TABLE') {
          const allRows = Array.from(tableEl.querySelectorAll('tr'));
          const theadRows = Array.from(tableEl.querySelectorAll('thead tr'));
          let headerRow = null;
          if (theadRows.length > 0) {
            let bestCount = -1;
            for (const r of theadRows) {
              const cnt = getExpandedColCount(r);
              if (cnt >= bestCount) {
                bestCount = cnt;
                headerRow = r;
              }
            }
            const theadSet = new Set(theadRows);
            return {
              headerRow,
              dataRows: allRows.filter((r) => !theadSet.has(r)),
              getCells: (row) => Array.from(row.querySelectorAll('th, td')),
            };
          }
          return {
            headerRow: allRows[0] || null,
            dataRows: allRows.slice(1),
            getCells: (row) => Array.from(row.querySelectorAll('th, td')),
          };
        }
        const allRows = Array.from(tableEl.querySelectorAll('[role="row"], .p-datatable-tbody > tr, .ant-table-row'));
        const headerRow = tableEl.querySelector('[role="row"]:has([role="columnheader"]), thead tr') || allRows[0] || null;
        return {
          headerRow,
          dataRows: allRows.filter((r) => r !== headerRow),
          getCells: (row) => Array.from(row.querySelectorAll('[role="columnheader"], [role="cell"], [role="gridcell"], th, td')),
        };
      };

      const extractPureNumbers = (arr) =>
        arr
          .map((c) => clean(c).replace(',', '.'))
          .filter((s) => /^\\d+(?:\\.\\d+)?$/.test(s))
          .map(Number);

      const LETTER_TOKEN_RE = /^(A\\+|A|B\\+|B|C\\+|C|D\\+|D|F|DT|MT|M|P|R|W|I|VT|Đ|ĐẠT|ĐÃ ĐẠT|DA DAT|PASS)$/i;

      const findTableContextHeading = (tbl) => {
        const texts = [];
        let node = tbl;
        for (let depth = 0; depth < 4 && node; depth += 1) {
          let prev = node.previousElementSibling;
          let steps = 0;
          while (prev && steps < 4) {
            const txt = getText(prev);
            if (txt && txt.length <= 160) texts.push(txt);
            prev = prev.previousElementSibling;
            steps += 1;
          }
          const parent = node.parentElement;
          if (parent && typeof parent.querySelector === 'function') {
            const headEl = parent.querySelector(':scope > .card-header, :scope > .panel-heading, :scope > .p-accordion-header, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > .semester-title, .nav-link.active, [role="tab"][aria-selected="true"]');
            if (headEl && headEl !== node) {
              const txt = getText(headEl);
              if (txt && txt.length <= 160) texts.push(txt);
            }
          }
          node = parent;
        }
        return fold(texts.join(' | '));
      };

      const tables = [];
      for (const doc of docs) {
        tables.push(...Array.from(doc.querySelectorAll('table, [role="table"], [role="grid"]')));
      }

      for (const table of tables) {
        const grid = collectTableGrid(table);
        if (!grid.headerRow) continue;
        const allRowsCount = grid.dataRows.length + 1;

        // Check key-value profile table (2-column label/value rows)
        if (allRowsCount <= 12 && table.tagName === 'TABLE') {
          for (const tr of [grid.headerRow, ...grid.dataRows]) {
            const cells = grid.getCells(tr);
            if (cells.length === 2) {
              applyProfilePair(getText(cells[0]), getText(cells[1]));
            }
          }
        }

        const headerCells = grid.getCells(grid.headerRow);
        const headers = [];
        for (const c of headerCells) {
          const label = fold(getText(c));
          const rawSpan = (c && typeof c.getAttribute === 'function' && c.getAttribute('colspan')) || (c && c.colSpan) || 1;
          const spanAttr = parseInt(rawSpan, 10);
          const span = Number.isFinite(spanAttr) && spanAttr > 1 && spanAttr <= 6 ? spanAttr : 1;
          headers.push(label);
          for (let s = 1; s < span; s += 1) {
            headers.push(/tong\\s*ket|diem\\s*tk/.test(label) ? 'diem chu' : label + '_span' + s);
          }
        }
        const headerJoined = headers.join(' | ');
        const headerNoLocation = headerJoined.replace(/dia\\s*diem/g, ' ');

        const findCol = (patterns) => {
          for (let i = 0; i < headers.length; i += 1) {
            for (const re of patterns) {
              if (re.test(headers[i])) return i;
            }
          }
          return -1;
        };

        const isExamTable =
          /ngay\\s*thi|exam\\s*date/.test(headerJoined) ||
          (/gio\\s*thi/.test(headerJoined) && /phong\\s*thi/.test(headerJoined));
        const isTimetableTable =
          !isExamTable &&
          (/(thu|\\bday\\b)/.test(headerJoined)) &&
          (/(tiet|phong|tuan|period|room|week|gio\\s*hoc)/.test(headerJoined));
        let isTranscriptTable =
          !isExamTable &&
          !isTimetableTable &&
          (/(ma\\s*mh|ma\\s*mon|ma\\s*hp|ma\\s*hoc\\s*phan|course\\s*id|course\\s*code|subject\\s*code)/.test(headerJoined)) &&
          (/(diem\\s*tk|tong\\s*ket|diem\\s*so|diem\\s*10|he\\s*10|diem\\s*chu|diem\\s*4|he\\s*4|\\bdiem\\b|\\bscore\\b|\\bgrade\\b|\\bgpa\\b)/.test(headerNoLocation));

        // Reject Curriculum Checklist ("Chương trình đào tạo") tables from being misread as transcripts
        if (isTranscriptTable) {
          const ctxHeading = findTableContextHeading(table);
          if (/chuong\\s*trinh\\s*dao\\s*tao/.test(ctxHeading) && !/bang\\s*diem\\s*hoc\\s*ky/.test(ctxHeading)) {
            isTranscriptTable = false;
          } else {
            let yearSemBanners = 0;
            let genericSemBanners = 0;
            let courseRowCount = 0;
            let ungradedCourseRowCount = 0;
            for (const tr of grid.dataRows) {
              const rc = grid.getCells(tr).map((c) => getText(c));
              if (!rc.length) continue;
              const rt = rc.join(' ');
              const frt = fold(rt);
              const hasCode = /\\b[A-Z]{2}\\d{4}\\b/i.test(rt);
              if (!hasCode) {
                if (/(\\b20[2-3]\\d\\s*[-–/]\\s*20[2-3]\\d|\\bhk\\s*(?:2\\d|3[0-5])[123]\\b|\\b20[2-3]\\d[123]\\b|tich\\s*luy\\s*hoc\\s*ky|tich\\s*luy\\s*chung)/i.test(frt)) {
                  yearSemBanners += 1;
                } else if (/^\\s*(?:hoc\\s*ky|hk)\\s*[1-9]\\b/i.test(frt)) {
                  genericSemBanners += 1;
                }
              } else {
                courseRowCount += 1;
                const codeCellIdx = rc.findIndex((c) => /\\b[A-Z]{2}\\d{4}\\b/i.test(c));
                const afterCells = rc.slice(Math.max(0, codeCellIdx) + 2);
                const hasGrade = afterCells.some((cellVal) => {
                  const cv = clean(cellVal).replace(',', '.');
                  if (!cv) return false;
                  if (LETTER_TOKEN_RE.test(cv)) return true;
                  if (/^\\d+(?:\\.\\d+)?$/.test(cv)) {
                    const num = Number(cv);
                    return Number.isFinite(num) && num >= 0 && num <= 21;
                  }
                  return false;
                });
                if (!hasGrade) ungradedCourseRowCount += 1;
              }
            }
            if (
              (yearSemBanners === 0 && genericSemBanners >= 2) ||
              (courseRowCount >= 4 && ungradedCourseRowCount > courseRowCount * 0.45)
            ) {
              isTranscriptTable = false;
            }
          }
        }

        if (!isExamTable && !isTimetableTable && !isTranscriptTable) continue;

        const findTableContextSemester = (tbl) => {
          const semPattern = /(hoc\\s*ky\\s*(?:[123]|he)|\\bhk\\s*(?:2\\d|3[0-5])[123]\\b|\\b20[2-3]\\d[123]\\b|semester\\s*[123])/i;
          let node = tbl;
          for (let depth = 0; depth < 4 && node; depth += 1) {
            let prev = node.previousElementSibling;
            let steps = 0;
            while (prev && steps < 4) {
              const txt = getText(prev);
              if (txt && txt.length <= 140 && semPattern.test(fold(txt))) return txt;
              prev = prev.previousElementSibling;
              steps += 1;
            }
            const parent = node.parentElement;
            if (parent) {
              const headEl = parent.querySelector(':scope > .card-header, :scope > .panel-heading, :scope > .p-accordion-header, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > .semester-title');
              if (headEl && headEl !== node) {
                const txt = getText(headEl);
                if (txt && txt.length <= 140 && semPattern.test(fold(txt))) return txt;
              }
            }
            node = parent;
          }
          return '';
        };

        let currentSemester = findTableContextSemester(table);
        let carryCode = '';
        let carryName = '';
        let carryGroup = '';
        let carrySem = '';

        for (const tr of grid.dataRows) {
          const cells = grid.getCells(tr).map((c) => getText(c));
          if (!cells.length) continue;

          // Detect semester banner & official "Tích lũy chung" / "Tích lũy học kỳ" rows inside table
          const rowText = cells.join(' ');
          const foldedRow = fold(rowText);
          if (!/[A-Z]{2}\\d{4}/i.test(rowText)) {
            const isTermSummaryRow = /tich\\s*luy\\s*hoc\\s*ky/i.test(foldedRow);
            const isCumSummaryRow = /tich\\s*luy\\s*chung/i.test(foldedRow);
            if (/(nam\\s*hoc|hoc\\s*ky|hk\\s*\\d{3}|\\b20[2-3]\\d[123]\\b|semester)/i.test(foldedRow) && !/^tich\\s*luy\\s*hoc\\s*ky$/i.test(foldedRow)) {
              const semCell = cells.find((c) => /(nam\\s*hoc|hoc\\s*ky\\s*(?:[123]|he)|hk\\s*\\d{3}|\\b20[2-3]\\d[123]\\b|semester)/i.test(fold(c)) && !/tich\\s*luy/i.test(fold(c)));
              if (semCell) currentSemester = clean(semCell);
            }
            if (isCumSummaryRow) {
              const nums = extractPureNumbers(cells);
              const g4 = nums.find((n) => n >= 0 && n <= 4);
              const cr = nums.find((n, idx) => idx > 0 && Number.isInteger(n) && n >= 0 && n <= 300);
              rawTermSummaries.push({
                semester: currentSemester,
                kind: 'cumulative',
                gpa4: g4 != null ? g4 : null,
                credits: cr != null ? cr : null,
              });
              if (g4 != null && profile.gpa4 == null) profile.gpa4 = g4;
              if (cr != null && profile.completedCredits == null) profile.completedCredits = cr;
              continue;
            }
            if (isTermSummaryRow) {
              const nums = extractPureNumbers(cells);
              const g4 = nums.find((n) => n >= 0 && n <= 4);
              const cr = nums.find((n, idx) => idx > 0 && Number.isInteger(n) && n >= 0 && n <= 100);
              rawTermSummaries.push({
                semester: currentSemester,
                kind: 'term',
                gpa4: g4 != null ? g4 : null,
                credits: cr != null ? cr : null,
              });
              continue;
            }
            if (cells.length <= 3 && /(hoc\\s*ky|hk\\s*\\d{3}|\\b20[2-3]\\d[123]\\b|semester)/i.test(foldedRow)) {
              continue;
            }
          }

          const cellAt = (idx) => (idx >= 0 && idx < cells.length ? cells[idx] : '');

          if (isTranscriptTable) {
            const codeIdx = findCol([/ma\\s*mh/, /ma\\s*mon/, /ma\\s*hp/, /ma\\s*hoc\\s*phan/, /course\\s*id/, /course\\s*code/]);
            const nameIdx = findCol([/ten\\s*mh/, /ten\\s*mon/, /ten\\s*hoc\\s*phan/, /course\\s*name/, /subject/]);
            let credIdx = findCol([/tin\\s*chi/, /\\btc\\b/, /so\\s*tc/, /credit/]);
            const g10Idx = findCol([/diem\\s*tk/, /tong\\s*ket/, /diem\\s*10/, /he\\s*10/, /^diem$/, /score/, /grade/]);
            const g4Idx = findCol([/he\\s*4/, /diem\\s*4/, /gpa/]);
            let letterIdx = findCol([/diem\\s*chu/, /^chu$/, /ket\\s*qua/, /letter/]);
            const semIdx = findCol([/hoc\\s*ky/, /\\bhk\\b/, /nam\\s*hoc/, /semester/]);

            // Fix HCMUT StInfo colspan="2" fallback when headerCells wasn't expanded
            const nextAfterG10 = g10Idx >= 0 ? cellAt(g10Idx + 1) : '';
            const hasSplitGradeCol =
              g10Idx >= 0 &&
              letterIdx < 0 &&
              cells.length > headerCells.length &&
              LETTER_TOKEN_RE.test(nextAfterG10);
            if (hasSplitGradeCol) {
              letterIdx = g10Idx + 1;
              if (credIdx > g10Idx) credIdx += 1;
            }

            const rawCodeCell = cellAt(codeIdx);
            const actualCodeIdx = /\\b[A-Z]{2}\\d{4}\\b/i.test(rawCodeCell)
              ? codeIdx
              : cells.findIndex((c) => /\\b[A-Z]{2}\\d{4}\\b/i.test(c));
            const code = (actualCodeIdx >= 0 ? cells[actualCodeIdx] : '') || rawCodeCell || rowText;
            if (!/[A-Z]{2}\\d{4}/i.test(code)) continue;

            let rawG10 = cellAt(g10Idx);
            let rawG4 = cellAt(g4Idx);
            let rawLetter = cellAt(letterIdx);
            let rawCred = cellAt(credIdx);

            // Self-validating cell anchor around unmistakable letter-grade token (A+, B+, DT, MT, F, VT...)
            const scanStart = Math.max(0, (actualCodeIdx >= 0 ? actualCodeIdx : 0) + 2);
            const scanEnd = Math.min(cells.length - 1, scanStart + 5);
            let lIdx = -1;
            for (let i = scanStart; i <= scanEnd; i += 1) {
              if (LETTER_TOKEN_RE.test(clean(cells[i]))) {
                lIdx = i;
                break;
              }
            }
            if (lIdx >= scanStart) {
              if (!LETTER_TOKEN_RE.test(clean(rawLetter))) {
                rawLetter = cells[lIdx];
              }
              const credLooksInvalid = !/^\\d{1,2}$/.test(clean(rawCred)) || Number(clean(rawCred)) > 10;
              const g10LooksInvalid = rawG10 !== '' && !/^\\d+(?:[.,]\\d+)?$/.test(clean(rawG10));
              if (credLooksInvalid || g10LooksInvalid || (lIdx !== letterIdx && letterIdx >= 0)) {
                const isValidCredAt = (idx) =>
                  idx >= 0 &&
                  idx < cells.length &&
                  /^\\d{1,2}$/.test(clean(cells[idx])) &&
                  Number(clean(cells[idx])) <= 10;
                if (lIdx - 1 >= scanStart && /^\\d+(?:[.,]\\d+)?$/.test(clean(cells[lIdx - 1]))) {
                  rawG10 = cells[lIdx - 1];
                }
                const rightCredOk = isValidCredAt(lIdx + 1);
                const leftCredOk = lIdx - 2 >= scanStart && isValidCredAt(lIdx - 2);
                if (credIdx >= 0 && g10Idx >= 0 && credIdx < g10Idx && leftCredOk) {
                  rawCred = cells[lIdx - 2];
                } else if (rightCredOk) {
                  rawCred = cells[lIdx + 1];
                } else if (leftCredOk) {
                  rawCred = cells[lIdx - 2];
                }
              }
            }

            // Swap guard: decimal number can never be credits!
            if (/^\\d+[.,]\\d+$/.test(clean(rawCred)) && /^\\d{1,2}$/.test(clean(rawG10))) {
              const tmp = rawCred;
              rawCred = rawG10;
              rawG10 = tmp;
            }

            // Skip completely ungraded curriculum rows
            if (!clean(rawG10) && !clean(rawG4) && !clean(rawLetter)) continue;

            const rowSem = cellAt(semIdx);
            if (rowSem) carrySem = rowSem;

            rawTranscriptRows.push({
              code: (actualCodeIdx >= 0 ? cells[actualCodeIdx] : cellAt(codeIdx)) || (code.match(/[A-Z]{2}\\d{4}/i) || [''])[0],
              name: cellAt(nameIdx) || (actualCodeIdx >= 0 ? cellAt(actualCodeIdx + 1) : ''),
              credits: rawCred,
              grade10: rawG10,
              grade4: rawG4,
              letter: rawLetter,
              semesterTaken: rowSem || currentSemester || carrySem,
            });
          } else if (isTimetableTable) {
            const semIdx = findCol([/hoc\\s*ky/, /\\bhk\\b/, /semester/]);
            const codeIdx = findCol([/ma\\s*mh/, /ma\\s*mon/, /ma\\s*hp/, /course\\s*id/, /course\\s*code/]);
            const nameIdx = findCol([/ten\\s*mh/, /ten\\s*mon/, /ten\\s*hoc\\s*phan/, /course\\s*name/, /subject/]);
            const groupIdx = findCol([/nhom/, /to/, /lop/, /group/]);
            const dayIdx = findCol([/thu/, /\\bday\\b/]);
            const periodIdx = findCol([/tiet/, /period/, /gio\\s*hoc/]);
            const roomIdx = findCol([/phong/, /room/]);
            const campusIdx = findCol([/co\\s*so/, /\\bcs\\b/, /campus/]);
            const weeksIdx = findCol([/tuan/, /week/]);
            const lecturerIdx = findCol([/giang\\s*vien/, /\\bgv\\b/, /can\\s*bo/, /lecturer/]);

            // Handle rowspan rows where courseCode is on the previous row
            const codeMatch = (cellAt(codeIdx) || rowText).match(/\\b([A-Z]{2}\\d{4})\\b/i);
            const rowOffset = headerCells.length - cells.length;
            const shiftedCell = (idx) => {
              if (idx < 0) return '';
              const adj = rowOffset > 0 ? idx - rowOffset : idx;
              return adj >= 0 && adj < cells.length ? cells[adj] : '';
            };

            if (codeMatch) {
              carryCode = codeMatch[1].toUpperCase();
              if (cellAt(nameIdx)) carryName = cellAt(nameIdx);
              if (cellAt(groupIdx)) carryGroup = cellAt(groupIdx);
              if (cellAt(semIdx)) carrySem = cellAt(semIdx);
            }
            const effectiveCode = codeMatch ? codeMatch[1].toUpperCase() : carryCode;
            if (!effectiveCode) continue;

            const dayVal = cellAt(dayIdx) || shiftedCell(dayIdx);
            const periodVal = cellAt(periodIdx) || shiftedCell(periodIdx);
            if (!dayVal && !periodVal) continue;

            rawTimetableRows.push({
              code: effectiveCode,
              name: cellAt(nameIdx) || carryName,
              group: cellAt(groupIdx) || shiftedCell(groupIdx) || carryGroup,
              day: dayVal,
              periods: periodVal,
              room: cellAt(roomIdx) || shiftedCell(roomIdx),
              campus: cellAt(campusIdx) || shiftedCell(campusIdx),
              weeks: cellAt(weeksIdx) || shiftedCell(weeksIdx),
              lecturer: cellAt(lecturerIdx) || shiftedCell(lecturerIdx),
              semester: cellAt(semIdx) || currentSemester || carrySem,
            });
          } else if (isExamTable) {
            const codeIdx = findCol([/ma\\s*mh/, /ma\\s*mon/, /ma\\s*hp/, /course\\s*id/]);
            const nameIdx = findCol([/ten\\s*mh/, /ten\\s*mon/, /course\\s*name/]);
            const typeIdx = findCol([/loai\\s*thi/, /ky\\s*thi/, /hinh\\s*thuc/, /dot\\s*thi/]);
            const dateIdx = findCol([/ngay\\s*thi/, /ngay/, /date/]);
            const timeIdx = findCol([/gio\\s*thi/, /gio/, /ca\\s*thi/, /time/]);
            const roomIdx = findCol([/phong\\s*thi/, /phong/, /room/]);
            const campusIdx = findCol([/co\\s*so/, /\\bcs\\b/, /campus/]);
            const seatIdx = findCol([/stt/, /so\\s*bao\\s*danh/, /sbd/, /ghe/]);
            const groupIdx = findCol([/nhom/, /to/, /group/]);

            if (!/[A-Z]{2}\\d{4}/i.test(rowText)) continue;

            rawExamRows.push({
              code: cellAt(codeIdx) || rowText,
              name: cellAt(nameIdx),
              examType: cellAt(typeIdx),
              date: cellAt(dateIdx),
              time: cellAt(timeIdx),
              room: cellAt(roomIdx),
              campus: cellAt(campusIdx),
              seat: cellAt(seatIdx),
              group: cellAt(groupIdx),
            });
          }
        }
      }

      return {
        ok: true,
        portal: 'stinfo',
        pageUrl,
        title,
        profile,
        rawTranscriptRows,
        rawTermSummaries,
        rawTimetableRows,
        rawExamRows,
        extractedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildLmsExtractScript(selectors = null) {
  const s = selectors && typeof selectors === 'object' ? selectors : {};
  const cp = s.lmsCoursePage && typeof s.lmsCoursePage === 'object' ? s.lmsCoursePage : {};
  const safeCourseCards = JSON.stringify(
    s.lmsCourseCards || '.course-info-container, .dashboard-card, .coursebox, [data-region="course-content"]'
  );
  const safeCourseLink = JSON.stringify(s.lmsCourseLink || 'a[href*="/course/view.php"]');
  const safeCourseTitle = JSON.stringify(s.lmsCourseTitle || '.multiline, .coursename, h3, h4, .card-title');
  const safeCourseShortname = JSON.stringify(s.lmsCourseShortname || '.text-muted, .categoryname, .shortname');
  const safeEventItem = JSON.stringify(
    s.lmsEventItem ||
      '.block_timeline [data-region="event-list-item"], [data-region="event-list-item"], .block_calendar_upcoming .event, .event, [data-type="event"], .calendar_event_course'
  );
  const safeSectionContainer = JSON.stringify(
    cp.sectionContainer || '.section.main, li.section, [data-for="section"]'
  );
  const safeSectionTitle = JSON.stringify(
    cp.sectionTitle || '.sectionname, h3.sectionname, .course-section-header, h3, h2'
  );
  const safeSectionSummary = JSON.stringify(cp.sectionSummary || '.summary, .course-description-item');
  const safeAnnouncementItem = JSON.stringify(
    s.lmsAnnouncementItem ||
      '.forumpost, .announcement, [data-region="announcements"] li, .block_news_items .post, .news-item'
  );

  return `(() => {
    try {
      const clean = (s) => String(s == null ? '' : s).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
      const getText = (el) => clean(el ? (el.innerText || el.textContent || '') : '');
      const getCleanTitle = (el) => {
        if (!el) return '';
        const ariaHidden = el.querySelector && el.querySelector('.multiline [aria-hidden="true"], [aria-hidden="true"]');
        if (ariaHidden) {
          const t = getText(ariaHidden);
          if (t) return t;
        }
        return getText(el).replace(/^Course\\s*name\\s*:?\\s*/i, '');
      };
      const getAttr = (el, name) => (el && typeof el.getAttribute === 'function' ? el.getAttribute(name) : null);

      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const title = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';

      let detectedPageSemester = '';
      try {
        const semMatches = new Set();
        for (const el of Array.from(document.querySelectorAll('h1, h2, h3, h4, .categoryname, a[href*="categoryid="], .page-header-headings'))) {
          const txt = getText(el);
          const sm = txt.match(/Học\\s*kỳ\\s*(?:\\(Semester\\))?\\s*([123])\\s*\\/\\s*(20\\d{2})\\s*[-–]\\s*(20\\d{2})/i);
          if (sm) semMatches.add('HK' + sm[2].slice(-2) + sm[1]);
        }
        if (semMatches.size === 1) detectedPageSemester = Array.from(semMatches)[0];
      } catch {}

      const rawCourses = [];
      const seenCourseKeys = new Set();

      const extractCourseId = (url) => {
        const m = String(url || '').match(/[?&]id=(\\d+)/i);
        return m ? m[1] : '';
      };

      const addCourse = (item) => {
        const name = clean(item.name).replace(/^Course\\s*name\\s*:?\\s*/i, '');
        const url = clean(item.url);
        const id = clean(item.id || extractCourseId(url));
        if (!name && !url) return;
        const key = url || id || name.toLowerCase();
        if (seenCourseKeys.has(key)) return;
        seenCourseKeys.add(key);
        rawCourses.push({
          id,
          name,
          shortName: clean(item.shortName || ''),
          url,
          semester: clean(item.semester || detectedPageSemester || ''),
          progress: item.progress == null ? null : item.progress,
        });
      };

      const courseCards = Array.from(document.querySelectorAll(${safeCourseCards}));
      for (const card of courseCards) {
        const link = card.querySelector(${safeCourseLink}) || card.querySelector('a.aalink, a.coursename, a');
        const url = link ? clean(getAttr(link, 'href') || link.href || '') : '';
        const nameEl = card.querySelector(${safeCourseTitle}) || link;
        const shortEl = card.querySelector(${safeCourseShortname});
        const progEl = card.querySelector('.progress-bar, [aria-valuenow], .progress-text');

        let progress = null;
        if (progEl) {
          const aria = getAttr(progEl, 'aria-valuenow');
          if (aria != null && aria !== '') {
            const n = Number(aria);
            if (Number.isFinite(n)) progress = n;
          } else {
            const pm = getText(progEl).match(/(\\d{1,3})\\s*%/);
            if (pm) progress = Number(pm[1]);
          }
        }

        addCourse({
          id: getAttr(card, 'data-course-id') || extractCourseId(url),
          name: getCleanTitle(nameEl),
          shortName: getText(shortEl),
          url,
          progress,
        });
      }

      // Fallback: standalone links to /course/view.php?id=
      const fallbackLinks = Array.from(document.querySelectorAll('a[href*="/course/view.php?id="]'));
      for (const link of fallbackLinks) {
        const url = clean(getAttr(link, 'href') || link.href || '');
        const name = getText(link);
        if (name) {
          addCourse({ id: extractCourseId(url), name, url, progress: null });
        }
      }

      // Deadlines / Timeline / Calendar events (Moodle 3 & Moodle 4 grouped Timeline)
      const rawDeadlines = [];

      const findGroupDateContext = (node) => {
        // Moodle 4 Timeline puts date heading in a preceding sibling [data-region="event-list-content-date"]
        let cur = node;
        for (let depth = 0; depth < 4 && cur; depth += 1) {
          let prev = cur.previousElementSibling;
          let steps = 0;
          while (prev && steps < 10) {
            const region = getAttr(prev, 'data-region') || '';
            if (region === 'event-list-content-date' || /^H[2-6]$/.test(prev.tagName)) {
              const ts = getAttr(prev, 'data-timestamp') || '';
              const txt = getText(prev);
              if (ts || txt) return { ts: clean(ts), text: txt };
            }
            const innerDate = prev.querySelector && prev.querySelector('[data-region="event-list-content-date"], [data-timestamp]');
            if (innerDate) {
              const ts = getAttr(innerDate, 'data-timestamp') || '';
              const txt = getText(innerDate);
              if (ts || txt) return { ts: clean(ts), text: txt };
            }
            prev = prev.previousElementSibling;
            steps += 1;
          }
          cur = cur.parentElement;
        }
        return { ts: '', text: '' };
      };

      const eventNodes = Array.from(document.querySelectorAll(${safeEventItem}));

      for (const node of eventNodes) {
        const link = node.querySelector('a[href*="/mod/"], a[href*="calendar/"], a[href]');
        const titleEl = node.querySelector('.event-name, .event-name-container a, .name, h3, h4, h6, a[href]');
        const courseEl = node.querySelector('.course-name, [data-region="course-name"], .event-name-container small, .text-muted, small');
        const timeEl = node.querySelector('time[datetime], [data-timestamp], .date, .event-date, .due-date, small.text-right, .timeline-name + small');

        const evTitle = getText(titleEl);
        if (!evTitle) continue;

        let tsAttr =
          getAttr(node, 'data-timestamp') ||
          (timeEl ? getAttr(timeEl, 'data-timestamp') : null) ||
          (timeEl ? getAttr(timeEl, 'datetime') : null) ||
          '';

        // Check Moodle calendar link ?time=<10-digit unix>
        const calLink = node.querySelector('a[href*="calendar/view.php"][href*="time="]');
        if (!tsAttr && calLink) {
          const cm = String(getAttr(calLink, 'href') || calLink.href || '').match(/[?&]time=(\\d{10})/);
          if (cm) tsAttr = cm[1];
        }

        let dueText = getText(timeEl);
        const groupCtx = findGroupDateContext(node);
        // Combine grouped Moodle date header + HH:MM time when item only has time
        if (groupCtx.text && (!dueText || /^\\d{1,2}:\\d{2}(\\s*[AP]M)?$/i.test(dueText))) {
          dueText = dueText ? (groupCtx.text + ' ' + dueText) : groupCtx.text;
        }
        if (!tsAttr && !dueText && groupCtx.ts) {
          tsAttr = groupCtx.ts;
        }

        const url = link ? clean(getAttr(link, 'href') || link.href || '') : '';
        const typeAttr = getAttr(node, 'data-event-component') || getAttr(node, 'data-eventtype') || '';
        const completed =
          node.classList && (node.classList.contains('completed') || node.classList.contains('done'))
            ? true
            : Boolean(node.querySelector('.badge-success, [data-completed="true"]'));

        rawDeadlines.push({
          title: evTitle,
          courseName: getText(courseEl),
          dueTimestamp: clean(tsAttr),
          dueText: clean(dueText) || clean(tsAttr),
          url,
          type: clean(typeAttr),
          completed,
        });
      }

      // Course sections / weekly outline (when viewing a course page)
      const rawSections = [];
      const sectionNodes = Array.from(document.querySelectorAll(${safeSectionContainer}));
      for (const sec of sectionNodes) {
        const headingEl = sec.querySelector(${safeSectionTitle});
        const summaryEl = sec.querySelector(${safeSectionSummary});
        const actNodes = Array.from(sec.querySelectorAll('.activity a[href], li.activity a[href]'));
        const items = [];
        for (const a of actNodes) {
          const actTitle = getText(a);
          if (!actTitle) continue;
          const actUrl = clean(getAttr(a, 'href') || a.href || '');
          let actType = 'resource';
          if (/\\/mod\\/assign\\//i.test(actUrl)) actType = 'assign';
          else if (/\\/mod\\/quiz\\//i.test(actUrl)) actType = 'quiz';
          else if (/\\/mod\\/forum\\//i.test(actUrl)) actType = 'forum';
          else if (/\\/mod\\/resource\\//i.test(actUrl)) actType = 'file';
          items.push({ title: actTitle, url: actUrl, type: actType });
        }
        const sectionTitle = getText(headingEl);
        if (sectionTitle || items.length) {
          rawSections.push({
            title: sectionTitle,
            summary: getText(summaryEl),
            items,
          });
        }
      }

      // Announcements / Forum notices
      const rawAnnouncements = [];
      const annNodes = Array.from(document.querySelectorAll(${safeAnnouncementItem}));
      for (const ann of annNodes) {
        const subjectEl = ann.querySelector('.subject, h3, h4, .title, a[href]');
        const authorEl = ann.querySelector('.author, .byline, .name');
        const dateEl = ann.querySelector('time[datetime], .date, .created, small');
        const bodyEl = ann.querySelector('.post-content-container, .content, .body, p');
        const link = ann.querySelector('a[href]');

        const annTitle = getText(subjectEl);
        const annContent = getText(bodyEl);
        if (!annTitle && !annContent) continue;

        rawAnnouncements.push({
          title: annTitle,
          author: getText(authorEl),
          dateText: (dateEl && getAttr(dateEl, 'datetime')) || getText(dateEl),
          content: annContent,
          url: link ? clean(getAttr(link, 'href') || link.href || '') : '',
          courseName: title,
        });
      }

      return {
        ok: true,
        portal: 'lms',
        pageUrl,
        title,
        rawCourses,
        rawDeadlines,
        rawSections,
        rawAnnouncements,
        extractedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildDkmhExtractScript(selectors = null) {
  const s = selectors && typeof selectors === 'object' ? selectors : {};
  const safeWindowNotice = JSON.stringify(s.dkmhWindowNotice || '.alert, .panel, .card, .notice, .banner, p, li, tr');
  const safeDkmhTable = JSON.stringify(s.dkmhTable || 'table');
  return `(() => {
    try {
      const clean = (s) => String(s == null ? '' : s).replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
      const fold = (s) => clean(s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
      const getText = (el) => clean(el ? (el.innerText || el.textContent || '') : '');

      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const title = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';

      const rawWindows = [];
      const seenWindowTexts = new Set();
      const dateRe = /(\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}(?:\\s+\\d{1,2}:\\d{2})?|\\d{4}-\\d{2}-\\d{2}(?:[T\\s]\\d{1,2}:\\d{2})?)/g;
      const windowKwRe = /(dot\\s*dang\\s*ky|dot\\s*dkmh|\\bdkmh\\b|hieu\\s*chinh|ke\\s*hoach\\s*hoc\\s*tap|thoi\\s*gian\\s*dang\\s*ky|mo\\s*dang\\s*ky)/;

      const windowNodes = Array.from(document.querySelectorAll(${safeWindowNotice}));
      for (const node of windowNodes) {
        const txt = getText(node);
        if (!txt || txt.length > 500) continue;
        const folded = fold(txt);
        if (!windowKwRe.test(folded)) continue;
        const dates = txt.match(dateRe);
        if (!dates || !dates.length) continue;

        const key = folded.slice(0, 180);
        if (seenWindowTexts.has(key)) continue;
        seenWindowTexts.add(key);

        let status = 'upcoming';
        if (/(dang\\s*mo|open|active)/.test(folded)) status = 'open';
        else if (/(da\\s*dong|ket\\s*thuc|closed)/.test(folded)) status = 'closed';

        const colonIdx = txt.indexOf(':');
        const winTitle = colonIdx > 0 && colonIdx < 90 ? clean(txt.slice(0, colonIdx)) : clean(txt.slice(0, 90));

        rawWindows.push({
          title: winTitle,
          startText: dates[0] || '',
          endText: dates[1] || '',
          status,
          rawText: txt,
        });
      }

      const rawSections = [];
      const tables = Array.from(document.querySelectorAll(${safeDkmhTable}));

      for (const table of tables) {
        const allRows = Array.from(table.querySelectorAll('tr'));
        if (!allRows.length) continue;

        const theadRow = table.querySelector('thead tr');
        const headerRow = theadRow || allRows[0];
        const headerCells = Array.from(headerRow.querySelectorAll('th, td'));
        const headers = headerCells.map((c) => fold(getText(c)));
        const headerJoined = headers.join(' | ');

        const tableText = getText(table);
        const hasCourseCode = /\\b[A-Z]{2}\\d{4}\\b/i.test(tableText);
        const hasDkmhCols = /(nhom|to|thu|tiet|phong|si\\s*so|con\\s*lai|giang\\s*vien|ma\\s*mh|ma\\s*mon)/.test(headerJoined);
        if (!hasCourseCode && !hasDkmhCols) continue;

        const findCol = (patterns) => {
          for (let i = 0; i < headers.length; i += 1) {
            for (const re of patterns) {
              if (re.test(headers[i])) return i;
            }
          }
          return -1;
        };

        const codeIdx = findCol([/ma\\s*mh/, /ma\\s*mon/, /ma\\s*hp/]);
        const nameIdx = findCol([/ten\\s*mh/, /ten\\s*mon/, /ten\\s*hoc\\s*phan/]);
        const credIdx = findCol([/tin\\s*chi/, /\\btc\\b/, /so\\s*tc/]);
        const groupIdx = findCol([/nhom/, /to/, /ma\\s*lop/]);
        const dayIdx = findCol([/^thu$/, /thu/]);
        const periodIdx = findCol([/tiet/]);
        const roomIdx = findCol([/phong/]);
        const campusIdx = findCol([/co\\s*so/, /\\bcs\\b/]);
        const lecturerIdx = findCol([/giang\\s*vien/, /\\bgv\\b/, /can\\s*bo/]);
        const capIdx = findCol([/si\\s*so/, /da\\s*dk/, /dk\\/ss/, /so\\s*luong/]);
        const remIdx = findCol([/con\\s*lai/]);
        const weeksIdx = findCol([/tuan/]);

        const dataRows = theadRow ? allRows.filter((r) => r !== theadRow) : allRows.slice(1);

        let currentCode = '';
        let currentName = '';
        let currentCredits = '';

        for (const tr of dataRows) {
          const cells = Array.from(tr.querySelectorAll('td, th')).map((c) => getText(c));
          if (!cells.length) continue;
          const rowText = cells.join(' ');
          const codeMatch = rowText.match(/\\b([A-Z]{2}\\d{4})\\b/i);

          // Banner row grouping sections under a single course heading
          if (cells.length <= 3 && codeMatch) {
            currentCode = codeMatch[1].toUpperCase();
            currentName = clean(rowText.replace(codeMatch[0], '').replace(/^[-:\\s]+/, ''));
            const tcMatch = rowText.match(/(\\d+)\\s*(?:tc|tín\\s*chỉ)/i);
            currentCredits = tcMatch ? tcMatch[1] : '';
            continue;
          }

          const cellAt = (idx) => (idx >= 0 && idx < cells.length ? cells[idx] : '');
          const cellCodeMatch = cellAt(codeIdx).match(/\\b([A-Z]{2}\\d{4})\\b/i);
          const code = (cellCodeMatch ? cellCodeMatch[1].toUpperCase() : (codeMatch ? codeMatch[1].toUpperCase() : currentCode));
          if (!code) continue;

          if (cellCodeMatch) {
            currentCode = code;
            if (cellAt(nameIdx)) currentName = cellAt(nameIdx);
            if (cellAt(credIdx)) currentCredits = cellAt(credIdx);
          }

          let group = cellAt(groupIdx);
          if (!group) {
            const gm = rowText.match(/\\b([LC][CT]?\\d{2}|DT\\d{2}|TN\\d{2}|CC\\d{2})\\b/i);
            if (gm) group = gm[1].toUpperCase();
          }

          let enrolled = null;
          let capacity = null;
          const capText = cellAt(capIdx);
          const slashMatch = (capText || rowText).match(/(\\d+)\\s*\\/\\s*(\\d+)/);
          if (slashMatch) {
            enrolled = Number(slashMatch[1]);
            capacity = Number(slashMatch[2]);
          } else if (capText && /^\\d+$/.test(capText)) {
            capacity = Number(capText);
          }

          const remText = cellAt(remIdx);
          const remaining = remText && /^\\d+$/.test(remText) ? Number(remText) : null;

          rawSections.push({
            code,
            name: cellAt(nameIdx) || currentName,
            credits: cellAt(credIdx) || currentCredits,
            group,
            day: cellAt(dayIdx),
            periods: cellAt(periodIdx),
            room: cellAt(roomIdx),
            campus: cellAt(campusIdx),
            lecturer: cellAt(lecturerIdx),
            enrolled,
            capacity,
            remaining,
            weeks: cellAt(weeksIdx),
          });
        }
      }

      return {
        ok: true,
        portal: 'dkmh',
        pageUrl,
        title,
        rawWindows,
        rawSections,
        extractedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildPageTextExtractScript(maxChars = 24000) {
  const numericLimit = Number(maxChars);
  const safeLimit = Number.isFinite(numericLimit)
    ? Math.max(500, Math.min(100000, Math.trunc(numericLimit)))
    : 24000;

  return `(() => {
    try {
      const MAX_CHARS = ${safeLimit};
      const cleanLine = (s) => String(s == null ? '' : s).replace(/\\u00a0/g, ' ').replace(/[ \\t]+/g, ' ').trim();
      const pageUrl = (typeof location !== 'undefined' && location && location.href) ? String(location.href) : '';
      const title = (typeof document !== 'undefined' && document && document.title) ? String(document.title) : '';

      const tableBlocks = [];
      const tables = Array.from(document.querySelectorAll('table'));
      for (const table of tables) {
        const rows = Array.from(table.querySelectorAll('tr'));
        const tsvLines = [];
        for (const tr of rows) {
          const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => cleanLine(c.innerText || c.textContent || ''));
          if (cells.some(Boolean)) {
            tsvLines.push(cells.join('\\t'));
          }
        }
        if (tsvLines.length) {
          tableBlocks.push(tsvLines.join('\\n'));
        }
      }
      let tablesText = tableBlocks.join('\\n---\\n');
      if (tablesText.length > MAX_CHARS) {
        tablesText = tablesText.slice(0, MAX_CHARS);
      }

      const rawBody = document.body ? (document.body.innerText || document.body.textContent || '') : '';
      const cleanedBody = String(rawBody)
        .replace(/\\u00a0/g, ' ')
        .replace(/\\r\\n?/g, '\\n')
        .split('\\n')
        .map((line) => line.replace(/[ \\t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\\n');

      const truncated = cleanedBody.length > MAX_CHARS;
      const text = truncated ? cleanedBody.slice(0, MAX_CHARS) : cleanedBody;

      return {
        ok: true,
        pageUrl,
        title,
        text,
        tablesText,
        charCount: text.length,
        truncated,
        extractedAt: new Date().toISOString(),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildDkmhHighlightScript(recommendedItems) {
  const list = Array.isArray(recommendedItems) ? recommendedItems : [];
  const normalizedItems = [];

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const code = extractCourseCode(item.code || item.courseCode || '');
    if (!code) continue;
    const group = normalizeWhitespace(item.group || item.groupId || '').toUpperCase();
    const rank = Number.isFinite(Number(item.rank)) ? Number(item.rank) : i + 1;
    const label = normalizeWhitespace(item.label || '') || `Gợi ý #${rank}`;
    const reason = normalizeWhitespace(item.reason || '');
    normalizedItems.push({ code, group, rank, label, reason });
  }

  const serializedItems = JSON.stringify(normalizedItems);

  // STRICT READ-ONLY OVERLAY: never triggers clicks, form submissions, synthetic events, or input mutations.
  return `(() => {
    try {
      const ITEMS = ${serializedItems};
      const STYLE_ID = 'mybk-dkmh-highlight-style';
      const LEGEND_ID = 'mybk-dkmh-legend';
      const ROW_CLASS = 'mybk-dkmh-rec-row';
      const BADGE_CLASS = 'mybk-dkmh-badge';

      // 1. Idempotent cleanup of any previous highlight artifacts
      const oldBadges = Array.from(document.querySelectorAll('.' + BADGE_CLASS));
      for (const b of oldBadges) {
        if (typeof b.remove === 'function') b.remove();
        else if (b.parentNode) b.parentNode.removeChild(b);
      }

      const oldLegend = document.getElementById(LEGEND_ID);
      if (oldLegend) {
        if (typeof oldLegend.remove === 'function') oldLegend.remove();
        else if (oldLegend.parentNode) oldLegend.parentNode.removeChild(oldLegend);
      }

      const oldRows = Array.from(document.querySelectorAll('.' + ROW_CLASS + ', [data-mybk-rec]'));
      for (const r of oldRows) {
        if (r.classList && typeof r.classList.remove === 'function') {
          r.classList.remove(ROW_CLASS);
        }
        if (typeof r.removeAttribute === 'function') {
          r.removeAttribute('data-mybk-rec');
        }
      }

      if (!ITEMS.length) {
        const oldStyle = document.getElementById(STYLE_ID);
        if (oldStyle) {
          if (typeof oldStyle.remove === 'function') oldStyle.remove();
          else if (oldStyle.parentNode) oldStyle.parentNode.removeChild(oldStyle);
        }
        return { ok: true, cleared: true, matchedCount: 0, matchedCodes: [] };
      }

      // 2. Ensure read-only highlight CSS style element exists
      let styleEl = document.getElementById(STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        const container = document.head || document.documentElement || document.body;
        if (container) container.appendChild(styleEl);
      }
      styleEl.textContent = [
        '.mybk-dkmh-rec-row { background: rgba(16, 185, 129, 0.16) !important; outline: 2px solid rgba(16, 185, 129, 0.72) !important; }',
        '.mybk-dkmh-badge { display: inline-block; margin-left: 6px; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #064e3b; background: #6ee7b7; border: 1px solid #10b981; vertical-align: middle; pointer-events: none; }',
        '#mybk-dkmh-legend { position: fixed; right: 16px; bottom: 16px; z-index: 2147483640; padding: 10px 14px; border-radius: 12px; font-family: system-ui, sans-serif; font-size: 12px; color: #ecfdf5; background: rgba(6, 78, 59, 0.92); border: 1px solid rgba(110, 231, 183, 0.6); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28); pointer-events: none; }',
      ].join('\\n');

      const escapeRe = (s) => String(s).replace(/[.*+?^$(){}|[\\]\\\\]/g, '\\\\$&');
      const compiled = ITEMS.map((it) => ({
        ...it,
        codeRe: new RegExp('(?:^|[^A-Z0-9])' + escapeRe(it.code) + '(?=$|[^A-Z0-9])', 'i'),
        groupRe: it.group
          ? new RegExp('(?:^|[^A-Z0-9_-])' + escapeRe(it.group) + '(?=$|[^A-Z0-9_-])', 'i')
          : null,
      }));

      const matchedCodesSet = new Set();
      let matchedCount = 0;

      const visitedRows = new Set();
      const tables = Array.from(document.querySelectorAll('table'));
      for (const table of tables) {
        const rows = Array.from(table.querySelectorAll('tr'));
        let activeCourseCode = '';

        for (const tr of rows) {
          if (visitedRows.has(tr)) continue;
          if (typeof tr.querySelector === 'function' && tr.querySelector('table')) continue;
          visitedRows.add(tr);

          const text = String(tr.innerText || tr.textContent || '').replace(/\\u00a0/g, ' ').replace(/\\s+/g, ' ').trim();
          if (!text) continue;

          const cells = Array.from(tr.querySelectorAll('td'));
          const rowCodeMatch = text.match(/(?:^|[^A-Z0-9])([A-Z]{2}\\d{4})(?=$|[^A-Z0-9])/i);
          const anyCodeLikeMatch = text.match(/(?:^|[^A-Z0-9])([A-Z]{2}\\d{4,}[A-Z0-9]*)(?=$|[^A-Z0-9])/i);
          if (rowCodeMatch) {
            activeCourseCode = rowCodeMatch[1].toUpperCase();
          } else if (anyCodeLikeMatch) {
            activeCourseCode = '';
          }
          if (!cells.length) continue;

          const effectiveText = rowCodeMatch
            ? text
            : (anyCodeLikeMatch ? text : (activeCourseCode ? activeCourseCode + ' ' + text : text));

          let matchedItem = null;
          for (const item of compiled) {
            if (!item.codeRe.test(effectiveText)) continue;
            if (item.groupRe && !item.groupRe.test(text)) continue;
            matchedItem = item;
            break;
          }

          if (!matchedItem) continue;

          if (tr.classList && typeof tr.classList.add === 'function') {
            tr.classList.add(ROW_CLASS);
          }
          if (typeof tr.setAttribute === 'function') {
            tr.setAttribute('data-mybk-rec', matchedItem.code);
          }

          let targetCell = cells.find((td) => !td.querySelector('input, button, select')) || cells[0];
          const badge = document.createElement('span');
          badge.className = BADGE_CLASS;
          badge.textContent = matchedItem.group
            ? '★ ' + matchedItem.label + ' (' + matchedItem.group + ')'
            : '★ ' + matchedItem.label;
          if (matchedItem.reason && typeof badge.setAttribute === 'function') {
            badge.setAttribute('title', matchedItem.reason);
          }
          targetCell.appendChild(badge);

          matchedCount += 1;
          matchedCodesSet.add(matchedItem.code);
        }
      }

      // 3. Optional read-only floating legend
      if (document.body) {
        const legend = document.createElement('div');
        legend.id = LEGEND_ID;
        legend.textContent =
          'MyBK Gợi ý ĐKMH: đã đánh dấu ' +
          matchedCount +
          ' dòng (' +
          matchedCodesSet.size +
          ' môn). Vui lòng tự kiểm tra và bấm Đăng ký thủ công.';
        document.body.appendChild(legend);
      }

      return {
        ok: true,
        cleared: false,
        matchedCount,
        matchedCodes: Array.from(matchedCodesSet),
      };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  })();`;
}

// ---------------------------------------------------------------------------
// 5 Pure Normalizers & Manual Text Parsers
// ---------------------------------------------------------------------------

const STATUS_RANK = { completed: 3, in_progress: 2, failed: 1 };

function shouldReplaceCourseRecord(existing, candidate) {
  const existingRank = STATUS_RANK[existing.status] || 0;
  const candidateRank = STATUS_RANK[candidate.status] || 0;
  if (candidateRank !== existingRank) return candidateRank > existingRank;

  const existingG10 = existing.grade10 == null ? -1 : existing.grade10;
  const candidateG10 = candidate.grade10 == null ? -1 : candidate.grade10;
  if (candidateG10 !== existingG10) return candidateG10 > existingG10;

  const existingG4 = existing.grade4 == null ? -1 : existing.grade4;
  const candidateG4 = candidate.grade4 == null ? -1 : candidate.grade4;
  if (candidateG4 !== existingG4) return candidateG4 > existingG4;

  return String(candidate.semesterTaken || '') > String(existing.semesterTaken || '');
}

function normalizeStInfoPayload(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const extractedAt = parseVietnameseDateTime(input.extractedAt) || new Date().toISOString();
  const pageUrl = normalizeWhitespace(input.pageUrl || '');

  const rawProfile = input.profile && typeof input.profile === 'object' ? input.profile : {};
  const profile = {
    studentId: normalizeWhitespace(rawProfile.studentId || ''),
    fullName: normalizeWhitespace(rawProfile.fullName || ''),
    major: normalizeWhitespace(rawProfile.major || ''),
    cohort: normalizeWhitespace(rawProfile.cohort || ''),
    className: normalizeWhitespace(rawProfile.className || ''),
    gpa10: parseNumberOrNull(rawProfile.gpa10),
    gpa4: parseNumberOrNull(rawProfile.gpa4),
    completedCredits: parseNumberOrNull(rawProfile.completedCredits),
  };

  // Transcript courses
  const courseMap = new Map();
  const rawTranscript = Array.isArray(input.rawTranscriptRows)
    ? input.rawTranscriptRows
    : (Array.isArray(input.transcript)
      ? input.transcript
      : (Array.isArray(input.courses) ? input.courses : []));

  for (const row of rawTranscript) {
    if (!row || typeof row !== 'object') continue;
    const code = extractCourseCode(row.code || row.courseCode || row.name || '');
    if (!code) continue;

    const converted = convertGrade(row.grade10, row.letter);
    const rawCred = parseNumberOrNull(row.credits);
    const credits = rawCred != null && Number.isInteger(rawCred) && rawCred >= 0 && rawCred <= 10 ? rawCred : null;

    const candidate = {
      code,
      name: normalizeWhitespace(row.name || ''),
      credits: credits == null ? null : Math.max(0, credits),
      grade10: converted.grade10,
      grade4: converted.grade4 != null ? converted.grade4 : parseNumberOrNull(row.grade4),
      letter: converted.letter,
      status: converted.status,
      semesterTaken: normalizeSemesterTag(row.semesterTaken || row.semester || ''),
    };

    const existing = courseMap.get(code);
    if (!existing) {
      courseMap.set(code, candidate);
    } else if (shouldReplaceCourseRecord(existing, candidate)) {
      courseMap.set(code, {
        ...candidate,
        name: candidate.name || existing.name,
        credits: candidate.credits != null ? candidate.credits : existing.credits,
      });
    } else {
      // Fill missing metadata on existing winner
      if (!existing.name && candidate.name) existing.name = candidate.name;
      if (existing.credits == null && candidate.credits != null) existing.credits = candidate.credits;
    }
  }

  // Timetable rows
  const timetableMap = new Map();
  const rawTimetable = Array.isArray(input.rawTimetableRows)
    ? input.rawTimetableRows
    : (Array.isArray(input.timetable) ? input.timetable : []);

  for (const row of rawTimetable) {
    if (!row || typeof row !== 'object') continue;
    const code = extractCourseCode(row.code || row.courseCode || '');
    if (!code) continue;

    const day = parseVietnameseDay(row.day);
    const parsedPeriods = parsePeriods(row.periods != null ? row.periods : (row.startPeriod && row.endPeriod ? `${row.startPeriod}-${row.endPeriod}` : null));
    if (!day || !parsedPeriods) continue;

    const group = normalizeWhitespace(row.group || row.groupId || '').toUpperCase();
    const room = normalizeWhitespace(row.room || '');
    const campus = inferCampus(row.campus) || inferCampus(room) || normalizeWhitespace(row.campus || '');
    const weeks = parseWeeks(row.weeks);
    const id = `${code}|${group}|${day}|${parsedPeriods.startPeriod}|${parsedPeriods.endPeriod}|${room}`;

    if (!timetableMap.has(id)) {
      timetableMap.set(id, {
        id,
        code,
        courseCode: code,
        name: normalizeWhitespace(row.name || ''),
        group,
        day,
        startPeriod: parsedPeriods.startPeriod,
        endPeriod: parsedPeriods.endPeriod,
        periods: parsedPeriods.periods,
        room,
        campus,
        weeks,
        lecturer: normalizeWhitespace(row.lecturer || ''),
        semester: normalizeSemesterTag(row.semester || ''),
      });
    }
  }

  // Exam schedule rows
  const examMap = new Map();
  const rawExams = Array.isArray(input.rawExamRows)
    ? input.rawExamRows
    : (Array.isArray(input.exams) ? input.exams : []);

  for (const row of rawExams) {
    if (!row || typeof row !== 'object') continue;
    const code = extractCourseCode(row.code || row.courseCode || '');
    if (!code) continue;

    const dateText = normalizeWhitespace(row.date || '');
    const timeText = normalizeWhitespace(row.time || row.startTime || '');
    const combinedDateTime = [dateText, timeText].filter(Boolean).join(' ');
    const startAt =
      parseVietnameseDateTime(row.startAt) ||
      parseVietnameseDateTime(combinedDateTime, { defaultTime: '07:00' });

    const examType = normalizeWhitespace(row.examType || '') || 'Cuối kỳ';
    const room = normalizeWhitespace(row.room || '');
    const campus = inferCampus(row.campus) || inferCampus(room) || normalizeWhitespace(row.campus || '');
    const id = `${code}|${examType}|${dateText}|${timeText}`;

    if (!examMap.has(id)) {
      examMap.set(id, {
        id,
        code,
        courseCode: code,
        name: normalizeWhitespace(row.name || ''),
        examType,
        date: dateText,
        time: timeText,
        startTime: timeText,
        startAt,
        room,
        campus,
        seat: normalizeWhitespace(row.seat || ''),
        group: normalizeWhitespace(row.group || '').toUpperCase(),
      });
    }
  }

  // Official term summaries ("Tích lũy học kỳ" & "Tích lũy chung")
  const termSummaries = {};
  const upsertTermSummary = (rawSem, kind, g4Val, crVal) => {
    const semId = normalizeSemesterTag(rawSem);
    if (!semId) return;
    if (!termSummaries[semId]) {
      termSummaries[semId] = {
        semester: semId,
        termGpa4: null,
        termCredits: null,
        cumulativeGpa4: null,
        cumulativeCredits: null,
      };
    }
    const g4 = parseNumberOrNull(g4Val);
    const cr = parseNumberOrNull(crVal);
    if (kind === 'cumulative') {
      if (g4 != null && g4 >= 0 && g4 <= 4) termSummaries[semId].cumulativeGpa4 = Math.round(g4 * 100) / 100;
      if (cr != null && cr >= 0 && cr <= 300) termSummaries[semId].cumulativeCredits = Math.round(cr);
    } else if (kind === 'term') {
      if (g4 != null && g4 >= 0 && g4 <= 4) termSummaries[semId].termGpa4 = Math.round(g4 * 100) / 100;
      if (cr != null && cr >= 0 && cr <= 100) termSummaries[semId].termCredits = Math.round(cr);
    }
  };

  if (Array.isArray(input.rawTermSummaries)) {
    for (const s of input.rawTermSummaries) {
      if (!s || typeof s !== 'object') continue;
      upsertTermSummary(s.semester, s.kind, s.gpa4, s.credits);
    }
  }
  if (input.termSummaries && typeof input.termSummaries === 'object' && !Array.isArray(input.termSummaries)) {
    for (const [semKey, s] of Object.entries(input.termSummaries)) {
      if (!s || typeof s !== 'object') continue;
      const semId = normalizeSemesterTag(s.semester || semKey);
      if (!semId) continue;
      if (s.termGpa4 != null || s.termCredits != null) upsertTermSummary(semId, 'term', s.termGpa4, s.termCredits);
      if (s.cumulativeGpa4 != null || s.cumulativeCredits != null) upsertTermSummary(semId, 'cumulative', s.cumulativeGpa4, s.cumulativeCredits);
    }
  }

  // Chronologically latest termSummary with cumulativeGpa4 sets official profile.gpa4 / completedCredits
  const latestCum = Object.values(termSummaries)
    .filter((s) => s.cumulativeGpa4 != null)
    .sort((a, b) => a.semester.localeCompare(b.semester))
    .pop();
  if (latestCum) {
    profile.gpa4 = latestCum.cumulativeGpa4;
    if (latestCum.cumulativeCredits != null) {
      profile.completedCredits = latestCum.cumulativeCredits;
    }
  }

  const coursesList = Array.from(courseMap.values());
  return {
    source: 'stinfo',
    extractedAt,
    pageUrl,
    profile,
    courses: coursesList,
    termSummaries,
    replaceStaleTranscript: coursesList.some((c) => Boolean(c.semesterTaken)) || Object.keys(termSummaries).length > 0,
    timetable: Array.from(timetableMap.values()),
    exams: Array.from(examMap.values()),
  };
}

function normalizeLmsPayload(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const extractedAt = parseVietnameseDateTime(input.extractedAt) || new Date().toISOString();
  const pageUrl = normalizeWhitespace(input.pageUrl || '');

  const rawSections = Array.isArray(input.rawSections)
    ? input.rawSections
        .filter((s) => s && typeof s === 'object')
        .map((s) => ({
          title: normalizeWhitespace(s.title || ''),
          summary: normalizeWhitespace(s.summary || ''),
          items: Array.isArray(s.items)
            ? s.items
                .filter((it) => it && typeof it === 'object' && normalizeWhitespace(it.title))
                .map((it) => ({
                  title: normalizeWhitespace(it.title),
                  url: normalizeWhitespace(it.url || ''),
                  type: normalizeWhitespace(it.type || 'resource'),
                }))
            : [],
        }))
        .filter((s) => s.title || s.items.length)
    : [];

  // Courses
  const courseMap = new Map();
  const rawCourses = Array.isArray(input.rawCourses)
    ? input.rawCourses
    : (Array.isArray(input.lmsCourses)
        ? input.lmsCourses
        : (Array.isArray(input.courses) ? input.courses : []));

  const isNonCreditLmsCard = (shortN, fullN) => {
    const combined = `${shortN} ${fullN}`;
    if (/(?:^|[_\s(])LCN(?:[_\s)]|$)/i.test(combined)) return true;
    if (/lớp\s*chủ\s*nhiệm/i.test(combined)) return true;
    return false;
  };

  // Detect if rawCourses has explicit semesterGroup headers (e.g. "Học kỳ (Semester) 1/2026-2027")
  const firstSemGroup = rawCourses.find((x) => x && x.semesterGroup)?.semesterGroup || '';

  const candidateLmsItems = [];
  for (const item of rawCourses) {
    if (!item || typeof item !== 'object') continue;
    if (firstSemGroup && item.semesterGroup && item.semesterGroup !== firstSemGroup) continue;

    const name = cleanLmsCourseName(item.name || '');
    const shortName = normalizeWhitespace(item.shortName || '');
    if (isNonCreditLmsCard(shortName, name)) continue;

    const url = normalizeWhitespace(item.url || '');
    const id = normalizeWhitespace(item.lmsId || item.id || '');
    const code =
      extractCourseCode(item.code || item.courseCode) ||
      extractCourseCode(shortName) ||
      extractCourseCode(name);
    if (!name && !code && !url) continue;
    // Skip semester folder/category links without a 6-char course code
    if (!code && /học\s*kỳ\s*\(semester\)/i.test(`${shortName} ${name}`)) continue;

    const semester =
      normalizeSemesterTag(item.semester) ||
      normalizeSemesterTag(item.semesterGroup) ||
      normalizeSemesterTag(shortName) ||
      normalizeSemesterTag(name);
    candidateLmsItems.push({ item, name, shortName, url, id, code, semester });
  }

  // Smart latest-semester filter: if any courses carry explicit HKxxx tags, drop strictly older semesters
  let maxSemNum = 0;
  for (const c of candidateLmsItems) {
    const m = /^HK(\d{3})$/.exec(c.semester || '');
    if (m) {
      const n = Number(m[1]);
      if (n > maxSemNum) maxSemNum = n;
    }
  }

  for (const c of candidateLmsItems) {
    if (maxSemNum > 0) {
      const m = /^HK(\d{3})$/.exec(c.semester || '');
      if (m && Number(m[1]) < maxSemNum) continue;
    }

    const key = c.url || c.id || c.code || c.name.toLowerCase();
    const progressNum = parseNumberOrNull(c.item.progress);

    if (!courseMap.has(key)) {
      courseMap.set(key, {
        id: c.id || c.code || key,
        lmsId: c.id || '',
        code: c.code,
        courseCode: c.code,
        name: c.name || c.shortName || c.code,
        shortName: c.shortName,
        url: c.url,
        semester: c.semester,
        lecturer: normalizeWhitespace(c.item.lecturer || ''),
        progress: progressNum == null ? null : Math.max(0, Math.min(100, progressNum)),
        sections: Array.isArray(c.item.sections) ? c.item.sections : [],
      });
    }
  }

  // If on a single course view page with extracted sections, attach sections to matching course
  if (rawSections.length) {
    const pageCourseIdMatch = pageUrl.match(/[?&]id=(\d+)/i);
    const pageCourseId = pageCourseIdMatch ? pageCourseIdMatch[1] : '';
    const pageCourseCode = extractCourseCode(input.title || '');
    let attached = false;
    for (const c of courseMap.values()) {
      if ((pageCourseId && c.id === pageCourseId) || (pageCourseCode && c.code === pageCourseCode)) {
        if (!c.sections.length) c.sections = rawSections;
        attached = true;
        break;
      }
    }
    if (!attached && (pageCourseId || pageCourseCode || input.title)) {
      const fallbackId = pageCourseId || pageCourseCode || 'current-course';
      courseMap.set(fallbackId, {
        id: fallbackId,
        lmsId: pageCourseId || '',
        code: pageCourseCode,
        courseCode: pageCourseCode,
        name: normalizeWhitespace(input.title || pageCourseCode || 'LMS Course'),
        shortName: pageCourseCode,
        url: pageUrl,
        semester: normalizeSemesterTag(input.title || ''),
        lecturer: '',
        progress: null,
        sections: rawSections,
      });
    }
  }

  // Deadlines
  const deadlineMap = new Map();
  const rawDeadlines = Array.isArray(input.rawDeadlines)
    ? input.rawDeadlines
    : (Array.isArray(input.deadlines) ? input.deadlines : []);

  for (const item of rawDeadlines) {
    if (!item || typeof item !== 'object') continue;
    const title = normalizeWhitespace(item.title || '');
    if (!title) continue;

    const courseName = normalizeWhitespace(item.courseName || '');
    const courseCode = extractCourseCode(item.courseCode) || extractCourseCode(courseName) || extractCourseCode(title);
    const dueText = normalizeWhitespace(item.dueText || '');
    const dueAt =
      parseVietnameseDateTime(item.dueAt) ||
      parseVietnameseDateTime(item.dueTimestamp) ||
      parseVietnameseDateTime(dueText);

    const key = `${courseCode}|${title.toLowerCase()}|${dueAt || dueText}`;
    if (!deadlineMap.has(key)) {
      deadlineMap.set(key, {
        id: key,
        courseCode,
        courseName,
        title,
        type: normalizeWhitespace(item.type || 'assignment'),
        dueAt,
        dueText,
        url: normalizeWhitespace(item.url || ''),
        completed: Boolean(item.completed),
        source: 'lms',
      });
    }
  }

  const deadlines = Array.from(deadlineMap.values()).sort((a, b) => {
    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
    if (a.dueAt) return -1;
    if (b.dueAt) return 1;
    return a.title.localeCompare(b.title);
  });

  // Announcements
  const annMap = new Map();
  const rawAnnouncements = Array.isArray(input.rawAnnouncements)
    ? input.rawAnnouncements
    : (Array.isArray(input.announcements) ? input.announcements : []);

  for (const ann of rawAnnouncements) {
    if (!ann || typeof ann !== 'object') continue;
    const title = normalizeWhitespace(ann.title || '');
    const content = normalizeWhitespace(ann.content || '');
    if (!title && !content) continue;
    const courseName = normalizeWhitespace(ann.courseName || '');
    const courseCode = extractCourseCode(ann.courseCode) || extractCourseCode(courseName) || extractCourseCode(title);
    const dateText = normalizeWhitespace(ann.dateText || '');
    const publishedAt = parseVietnameseDateTime(ann.publishedAt || dateText);
    const key = `${courseCode}|${title.toLowerCase()}|${publishedAt || dateText}`;
    if (!annMap.has(key)) {
      annMap.set(key, {
        id: key,
        courseCode,
        courseName,
        title,
        author: normalizeWhitespace(ann.author || ''),
        dateText,
        publishedAt,
        content,
        url: normalizeWhitespace(ann.url || ''),
      });
    }
  }

  const lmsCoursesList = Array.from(courseMap.values());
  return {
    source: 'lms',
    extractedAt,
    pageUrl,
    lmsCourses: lmsCoursesList,
    replaceStaleInProgress: lmsCoursesList.length > 0 && !rawSections.length,
    deadlines,
    announcements: Array.from(annMap.values()),
  };
}

function normalizeDkmhPayload(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const extractedAt = parseVietnameseDateTime(input.extractedAt) || new Date().toISOString();
  const pageUrl = normalizeWhitespace(input.pageUrl || '');

  // Registration windows
  const windowMap = new Map();
  const rawWindows = Array.isArray(input.rawWindows)
    ? input.rawWindows
    : (Array.isArray(input.dkmhWindows)
        ? input.dkmhWindows
        : (Array.isArray(input.windows) ? input.windows : []));

  for (const w of rawWindows) {
    if (!w || typeof w !== 'object') continue;
    const title = normalizeWhitespace(w.title || w.name || '');
    if (!title) continue;
    const startText = normalizeWhitespace(w.startText || '');
    const endText = normalizeWhitespace(w.endText || '');
    const startAt = parseVietnameseDateTime(w.startAt || startText, { defaultTime: '00:00' });
    const endAt = parseVietnameseDateTime(w.endAt || endText, { defaultTime: '23:59' });

    const foldedTitle = stripDiacritics(title).toLowerCase();
    let phase = normalizeWhitespace(w.phase || '');
    if (!phase) {
      if (/hieu\s*chinh/.test(foldedTitle)) phase = 'adjustment';
      else if (/ke\s*hoach/.test(foldedTitle)) phase = 'planning';
      else phase = 'registration';
    }

    const key = `${title.toLowerCase()}|${startAt || startText}|${endAt || endText}`;
    if (!windowMap.has(key)) {
      windowMap.set(key, {
        id: key,
        title,
        semester: normalizeSemesterTag(w.semester || title),
        phase,
        startAt,
        endAt,
        startText,
        endText,
        status: normalizeWhitespace(w.status || 'upcoming'),
      });
    }
  }

  // Open sections (grouped & slot-merged by code|group)
  const sectionMap = new Map();
  const rawSections = Array.isArray(input.rawSections)
    ? input.rawSections
    : (Array.isArray(input.dkmhSections)
        ? input.dkmhSections
        : (Array.isArray(input.sections) ? input.sections : []));

  const buildSlot = (slotLike) => {
    const day = parseVietnameseDay(slotLike.day);
    const periodsObj = parsePeriods(
      slotLike.periods != null
        ? slotLike.periods
        : (slotLike.startPeriod != null && slotLike.endPeriod != null
            ? `${slotLike.startPeriod}-${slotLike.endPeriod}`
            : null)
    );
    if (!day || !periodsObj) return null;
    const room = normalizeWhitespace(slotLike.room || '');
    const campus = inferCampus(slotLike.campus) || inferCampus(room) || normalizeWhitespace(slotLike.campus || '');
    const weeks = parseWeeks(slotLike.weeks);
    return {
      day,
      startPeriod: periodsObj.startPeriod,
      endPeriod: periodsObj.endPeriod,
      periods: periodsObj.periods,
      room,
      campus,
      weeks,
    };
  };

  for (const row of rawSections) {
    if (!row || typeof row !== 'object') continue;
    const code = extractCourseCode(row.code || row.courseCode || '');
    if (!code) continue;

    const group = normalizeWhitespace(row.group || row.groupId || 'L01').toUpperCase();
    const key = `${code}|${group}`;

    const enrolled = parseNumberOrNull(row.enrolled);
    const capacity = parseNumberOrNull(row.capacity);
    let remaining = parseNumberOrNull(row.remaining);
    if (remaining == null && capacity != null && enrolled != null) {
      remaining = Math.max(0, capacity - enrolled);
    }

    const credits = parseNumberOrNull(row.credits);
    const incomingSlots = [];
    if (Array.isArray(row.slots)) {
      for (const s of row.slots) {
        if (s && typeof s === 'object') {
          const built = buildSlot(s);
          if (built) incomingSlots.push(built);
        }
      }
    } else {
      const built = buildSlot(row);
      if (built) incomingSlots.push(built);
    }

    const rowCampus =
      inferCampus(row.campus) ||
      inferCampus(row.room) ||
      (incomingSlots[0] ? incomingSlots[0].campus : '') ||
      normalizeWhitespace(row.campus || '');

    let section = sectionMap.get(key);
    if (!section) {
      section = {
        id: key,
        code,
        courseCode: code,
        name: normalizeWhitespace(row.name || ''),
        credits: credits == null ? null : Math.max(0, credits),
        group,
        classGroup: normalizeWhitespace(row.classGroup || group),
        lecturer: normalizeWhitespace(row.lecturer || ''),
        capacity,
        enrolled,
        remaining,
        campus: rowCampus,
        language: normalizeWhitespace(row.language || ''),
        note: normalizeWhitespace(row.note || ''),
        slots: [],
      };
      sectionMap.set(key, section);
    } else {
      if (!section.name && row.name) section.name = normalizeWhitespace(row.name);
      if (section.credits == null && credits != null) section.credits = Math.max(0, credits);
      if (!section.lecturer && row.lecturer) section.lecturer = normalizeWhitespace(row.lecturer);
      if (section.capacity == null && capacity != null) section.capacity = capacity;
      if (section.enrolled == null && enrolled != null) section.enrolled = enrolled;
      if (section.remaining == null && remaining != null) section.remaining = remaining;
      if (!section.campus && rowCampus) section.campus = rowCampus;
    }

    // Merge & deduplicate slots
    for (const slot of incomingSlots) {
      const slotKey = `${slot.day}|${slot.startPeriod}|${slot.endPeriod}|${slot.room}`;
      const exists = section.slots.some(
        (s) => `${s.day}|${s.startPeriod}|${s.endPeriod}|${s.room}` === slotKey
      );
      if (!exists) {
        section.slots.push(slot);
      }
    }
  }

  return {
    source: 'dkmh',
    extractedAt,
    pageUrl,
    dkmhWindows: Array.from(windowMap.values()),
    dkmhSections: Array.from(sectionMap.values()),
  };
}

function parseManualDkmhText(text) {
  const extractedAt = new Date().toISOString();
  const warnings = [];
  if (typeof text !== 'string' || !text.trim()) {
    return { source: 'manual', extractedAt, dkmhWindows: [], dkmhSections: [], warnings };
  }

  const rawWindows = [];
  const rawSections = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  const dateRe = /(\d{1,2}[/-]\d{1,2}[/-]\d{4}(?:\s+\d{1,2}:\d{2})?|\d{4}-\d{2}-\d{2}(?:[T\s]\d{1,2}:\d{2})?)/g;
  const windowKwRe = /(dot\s*dang\s*ky|dot\s*dkmh|\bdkmh\b|hieu\s*chinh|ke\s*hoach\s*hoc\s*tap|thoi\s*gian\s*dang\s*ky)/;

  for (let i = 0; i < lines.length; i += 1) {
    const line = normalizeWhitespace(lines[i]);
    if (!line) continue;

    const folded = stripDiacritics(line).toLowerCase();

    // Skip obvious table header lines
    if (/^(?:stt|ma\s*mh|ma\s*mon|code)\b/.test(folded) && /(nhom|thu|tiet|phong|tin\s*chi)/.test(folded)) {
      continue;
    }

    // Check registration window line
    const dates = line.match(dateRe);
    if (windowKwRe.test(folded) && dates && dates.length >= 1 && !HCMUT_CODE_RE.test(line)) {
      const colonIdx = line.indexOf(':');
      const winTitle = colonIdx > 0 ? normalizeWhitespace(line.slice(0, colonIdx)) : line;
      rawWindows.push({
        title: winTitle,
        startText: dates[0] || '',
        endText: dates[1] || '',
        status: 'upcoming',
      });
      continue;
    }

    const code = extractCourseCode(line);
    if (!code) {
      warnings.push(`Dòng ${i + 1}: không tìm thấy mã môn học hợp lệ ("${line.slice(0, 60)}")`);
      continue;
    }

    // Split by tab or pipe if structured; otherwise parse compact tokens
    const isTsv = lines[i].includes('\t');
    const isPipe = !isTsv && line.includes('|');

    if (isTsv || isPipe) {
      const parts = (isTsv ? lines[i].split('\t') : line.split('|')).map((p) => normalizeWhitespace(p));
      let group = '';
      let day = null;
      let periods = null;
      let room = '';
      let campus = '';
      let lecturer = '';
      let credits = null;
      let enrolled = null;
      let capacity = null;
      let weeks = '';
      let name = '';

      const usedIndices = new Set();

      for (let idx = 0; idx < parts.length; idx += 1) {
        const part = parts[idx];
        if (!part) continue;
        if (extractCourseCode(part) === code && part.length <= 10) {
          usedIndices.add(idx);
          continue;
        }

        if (!group && /^(?:[LC][CT]?\d{2}|DT\d{2}|TN\d{2}|CC\d{2}|N\d{2})$/i.test(part)) {
          group = part.toUpperCase();
          usedIndices.add(idx);
          continue;
        }
        if (enrolled == null && /^\d+\s*\/\s*\d+$/.test(part)) {
          const [e, c] = part.split('/').map((x) => Number(x.trim()));
          enrolled = e;
          capacity = c;
          usedIndices.add(idx);
          continue;
        }
        if (!room && /^(?:[ABCH]\d{1,2}[-.\s]?\d{2,4}|CS[12]-[A-Z0-9-]+)$/i.test(part)) {
          room = part.toUpperCase();
          usedIndices.add(idx);
          continue;
        }
        if (day == null && parseVietnameseDay(part) != null && !/^\d{1,2}$/.test(part)) {
          day = part;
          usedIndices.add(idx);
          continue;
        }
        if (periods == null && (parsePeriods(part) != null) && (/[-–]|tiet|tiết|,/i.test(part) || /^[-_0-9]{4,}$/.test(part))) {
          periods = part;
          usedIndices.add(idx);
          continue;
        }
        if (!campus && /^(?:CS[12]|Cơ sở [12]|Co so [12]|Dĩ An|Lý Thường Kiệt)$/i.test(part)) {
          campus = part;
          usedIndices.add(idx);
          continue;
        }
        if (credits == null && /^\d(?:\.\d)?(?:\s*TC)?$/i.test(part)) {
          credits = Number(part.replace(/[^0-9.]/g, ''));
          usedIndices.add(idx);
          continue;
        }
        if (!weeks && /^(?:tuần|tuan|w)?\s*\d{1,2}(?:\s*[-,]\s*\d{1,2})+$/i.test(part) && periods != null) {
          weeks = part;
          usedIndices.add(idx);
          continue;
        }
        if (!name && part.length >= 4 && !/^\d+$/.test(part)) {
          name = part;
          usedIndices.add(idx);
        } else if (!lecturer && part.length >= 3 && !/^\d+$/.test(part)) {
          lecturer = part;
          usedIndices.add(idx);
        }
      }

      // Secondary pass: allow bare digit day (2..8) if day still null
      if (day == null) {
        for (let idx = 0; idx < parts.length; idx += 1) {
          const part = parts[idx];
          if (!usedIndices.has(idx) && /^[2-8]$/.test(part)) {
            day = part;
            usedIndices.add(idx);
            break;
          }
        }
      }

      // Secondary pass: allow single-period numeric cell (1..16) if periods still null
      if (periods == null) {
        for (let idx = 0; idx < parts.length; idx += 1) {
          const part = parts[idx];
          if (!usedIndices.has(idx) && /^\d{1,2}$/.test(part)) {
            const n = Number(part);
            if (n >= 1 && n <= 16) {
              periods = part;
              usedIndices.add(idx);
              break;
            }
          }
        }
      }

      if (!day || !periods) {
        warnings.push(`Dòng ${i + 1}: thiếu thông tin thứ/tiết cho môn ${code}`);
        continue;
      }

      rawSections.push({
        code,
        name,
        credits,
        group: group || 'L01',
        day,
        periods,
        room,
        campus,
        lecturer,
        enrolled,
        capacity,
        weeks,
      });
      continue;
    }

    // Compact single-line format: e.g. "EE3201 L01 Thứ 2 123--- H6-302 45/60" or "EE3209 L01 Thứ 3 Tiết 16 B1-101 10/20"
    const groupMatch = line.match(/\b([LC][CT]?\d{2}|DT\d{2}|TN\d{2}|CC\d{2})\b/i);
    const dayMatch = line.match(/(?:^|\s)(Thứ\s*[2-7]|Thu\s*[2-7]|T[2-7](?!\s*[-–]\s*\d)|CN|Chủ\s*nhật)(?=\s|$)/i);
    const periodMaskMatch = line.match(/(?:^|\s)([-_0-9]{4,16})(?=\s|$)/);
    const periodRangeMatch = line.match(/(?:^|\s)(?:Tiết|Tiet|T)?\s*(\d{1,2}\s*[-–]\s*\d{1,2})(?=\s|$)/i);
    const periodSingleMatch = line.match(/(?:^|\s)(?:Tiết|Tiet)\s*(\d{1,2})(?=\s|$)/i);
    const roomMatch = line.match(/\b([ABCH]\d{1,2}[-.\s]?\d{2,4})\b/i);
    const capMatch = line.match(/\b(\d+)\s*\/\s*(\d+)\b/);

    let periodsRaw = null;
    if (periodMaskMatch && parsePeriods(periodMaskMatch[1])) {
      periodsRaw = periodMaskMatch[1];
    } else if (periodRangeMatch && parsePeriods(periodRangeMatch[1])) {
      periodsRaw = periodRangeMatch[1];
    } else if (periodSingleMatch && parsePeriods(periodSingleMatch[1])) {
      periodsRaw = periodSingleMatch[1];
    }

    if (!dayMatch || !periodsRaw) {
      warnings.push(`Dòng ${i + 1}: không thể phân tích thứ/tiết cho môn ${code}`);
      continue;
    }

    rawSections.push({
      code,
      name: '',
      credits: null,
      group: groupMatch ? groupMatch[1].toUpperCase() : 'L01',
      day: dayMatch[1],
      periods: periodsRaw,
      room: roomMatch ? roomMatch[1].toUpperCase() : '',
      campus: '',
      lecturer: '',
      enrolled: capMatch ? Number(capMatch[1]) : null,
      capacity: capMatch ? Number(capMatch[2]) : null,
      weeks: '',
    });
  }

  const normalized = normalizeDkmhPayload({
    extractedAt,
    rawWindows,
    rawSections,
  });

  return {
    source: 'manual',
    extractedAt,
    dkmhWindows: normalized.dkmhWindows,
    dkmhSections: normalized.dkmhSections,
    warnings,
  };
}

function parseManualTranscriptText(text) {
  const extractedAt = new Date().toISOString();
  const warnings = [];
  if (typeof text !== 'string' || !text.trim()) {
    return { source: 'manual', extractedAt, courses: [], warnings };
  }

  const rawTranscriptRows = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let currentSemester = '';

  const LETTER_TOKEN_RE = /^(?:A\+|A|B\+|B|C\+|C|D\+|D|F|Đ|P|DT|M|MT|R|I|W|ĐẠT|DAT)$/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = normalizeWhitespace(lines[i]);
    if (!line) continue;

    const folded = stripDiacritics(line).toLowerCase();

    // Detect semester header line (no course code)
    if (!HCMUT_CODE_RE.test(line) && /(?:^hk\s*\d{3}\b|hoc\s*ky\s*\d|\d{4}\s*[-–]\s*\d{4})/.test(folded)) {
      currentSemester = normalizeSemesterTag(line);
      continue;
    }

    // Skip obvious header row
    if (/^(?:stt|ma\s*mh|ma\s*mon|code)\b/.test(folded) && /(diem|tin\s*chi|ten\s*mh|ket\s*qua)/.test(folded)) {
      continue;
    }

    const code = extractCourseCode(line);
    if (!code) {
      warnings.push(`Dòng ${i + 1}: không tìm thấy mã môn học hợp lệ ("${line.slice(0, 60)}")`);
      continue;
    }

    const isTsv = lines[i].includes('\t');
    const isPipe = !isTsv && line.includes('|');
    const lineForCsvCheck = line.replace(/(^|\s)(\d{1,2}),(\d{1,2})(?=\s|$)/g, '$1$2.$3');
    const isCsv = !isTsv && !isPipe && lineForCsvCheck.includes(',');

    if (isTsv || isPipe || isCsv) {
      const sep = isTsv ? '\t' : (isPipe ? '|' : ',');
      const parts = (isTsv ? lines[i].split('\t') : (isCsv ? lineForCsvCheck.split(',') : line.split(sep)))
        .map((p) => normalizeWhitespace(p));

      let name = '';
      let credits = null;
      let grade10 = null;
      let letter = '';
      let semesterTaken = currentSemester;

      const numericTokens = [];
      for (const part of parts) {
        if (!part) continue;
        if (extractCourseCode(part) === code && part.length <= 10) continue;

        if (/^HK\s*\d{3}$/i.test(part) || /hoc\s*ky\s*\d/i.test(stripDiacritics(part))) {
          semesterTaken = normalizeSemesterTag(part);
          continue;
        }
        if (!letter && LETTER_TOKEN_RE.test(part)) {
          letter = part.toUpperCase();
          continue;
        }
        const num = parseNumberOrNull(part);
        if (num != null) {
          numericTokens.push({ raw: part, num });
          continue;
        }
        if (!name && part.length >= 2) {
          name = part;
        }
      }

      // Disambiguate credits vs grade10 among numeric tokens
      if (numericTokens.length === 1) {
        const tok = numericTokens[0];
        if (tok.raw.includes('.') || tok.raw.includes(',') || tok.num > 6 || !letter) {
          grade10 = tok.num;
        } else {
          credits = tok.num;
        }
      } else if (numericTokens.length >= 2) {
        // First small integer (0..6) is usually credits, second (0..10) is grade10
        if (Number.isInteger(numericTokens[0].num) && numericTokens[0].num >= 0 && numericTokens[0].num <= 6) {
          credits = numericTokens[0].num;
          grade10 = numericTokens[1].num;
        } else {
          grade10 = numericTokens[0].num;
          credits = numericTokens[1].num;
        }
      }

      rawTranscriptRows.push({
        code,
        name,
        credits,
        grade10,
        letter,
        semesterTaken,
      });
      continue;
    }

    // Space-delimited shorthand: "MT1003 8.5", "MT1003 8,5", "EE1009 B+", "MI1003 Đ", "EE2001 3.5 F",
    // "MT1003 Giải tích 1 4 8.5 A HK241", "MI1003 Giáo dục Quốc phòng 0 Đ HK241"
    const rest = normalizeWhitespace(line.replace(HCMUT_CODE_RE, ' '));
    const tokens = rest ? rest.split(/\s+/) : [];
    let semesterTaken = currentSemester;
    let letter = '';
    let grade10 = null;
    let credits = null;
    const trailingNums = [];

    const PASS_EXEMPT_LETTER_RE = /^(?:Đ|P|DT|M|MT|R|I|W|ĐẠT|DAT)$/i;
    let endIdx = tokens.length - 1;
    let seenExplicitSemester = false;

    while (endIdx >= 0) {
      const tok = tokens[endIdx];
      if (!seenExplicitSemester && /^HK\d{3}$/i.test(tok)) {
        semesterTaken = tok.toUpperCase();
        seenExplicitSemester = true;
        endIdx -= 1;
        continue;
      }
      if (!letter && LETTER_TOKEN_RE.test(tok)) {
        letter = tok.toUpperCase();
        endIdx -= 1;
        continue;
      }
      const maxNums = PASS_EXEMPT_LETTER_RE.test(letter) ? 1 : 2;
      const num = parseNumberOrNull(tok);
      if (num != null && trailingNums.length < maxNums) {
        trailingNums.unshift({ raw: tok, num });
        endIdx -= 1;
        continue;
      }
      break;
    }

    const nameTokens = tokens.slice(0, endIdx + 1);

    if (trailingNums.length === 1) {
      const tok = trailingNums[0];
      const isIntCredits =
        Number.isInteger(tok.num) &&
        tok.num >= 0 &&
        tok.num <= 6 &&
        !tok.raw.includes('.') &&
        !tok.raw.includes(',');
      if (letter && isIntCredits && (PASS_EXEMPT_LETTER_RE.test(letter) || nameTokens.length > 0)) {
        credits = tok.num;
      } else {
        grade10 = tok.num;
      }
    } else if (trailingNums.length >= 2) {
      const first = trailingNums[0];
      const second = trailingNums[1];
      if (
        Number.isInteger(first.num) &&
        first.num >= 0 &&
        first.num <= 6 &&
        !first.raw.includes('.') &&
        !first.raw.includes(',')
      ) {
        credits = first.num;
        grade10 = second.num;
      } else {
        grade10 = first.num;
        credits = second.num;
      }
    }

    if (grade10 == null && !letter && !nameTokens.length) {
      warnings.push(`Dòng ${i + 1}: thiếu điểm cho môn ${code}`);
      continue;
    }

    rawTranscriptRows.push({
      code,
      name: nameTokens.join(' '),
      credits,
      grade10,
      letter,
      semesterTaken,
    });
  }

  const normalized = normalizeStInfoPayload({
    extractedAt,
    rawTranscriptRows,
  });

  return {
    source: 'manual',
    extractedAt,
    courses: normalized.courses,
    warnings,
  };
}

module.exports = {
  // Pure script builders
  buildStInfoExtractScript,
  buildLmsExtractScript,
  buildDkmhExtractScript,
  buildPageTextExtractScript,
  buildDkmhHighlightScript,
  // Pure normalizers & manual parsers
  normalizeStInfoPayload,
  normalizeLmsPayload,
  normalizeDkmhPayload,
  parseManualDkmhText,
  parseManualTranscriptText,
  // Pure parsing helpers
  extractCourseCode,
  cleanLmsCourseName,
  parseVietnameseDay,
  parsePeriods,
  parseWeeks,
  parseVietnameseDateTime,
  inferCampus,
};
