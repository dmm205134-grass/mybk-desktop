'use strict';

/**
 * Per-Course Pomodoro Focus Session & Weekly Statistics Store for MyBK Desktop v6.0.
 * - Persists to `pomodoro-stats.json` (whitelisted in encrypted Backup/Restore)
 * - Aggregates 7-day daily bar series, streak days, today's focus total, and per-course breakdown
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const POMODORO_SCHEMA_VERSION = 1;
const MAX_STORED_SESSIONS = 2000;
const DAY_LABELS_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function toValidDate(d) {
  const parsed = d instanceof Date ? d : new Date(d ?? Date.now());
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function toLocalDateKey(date) {
  const d = toValidDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeSession(raw, fallbackIso) {
  if (!raw || typeof raw !== 'object') return null;
  const durationMin = Math.min(180, Math.max(1, Math.round(Number(raw.durationMin) || 0)));
  if (!Number.isFinite(durationMin) || durationMin <= 0) return null;

  const rawCode = String(raw.courseCode || 'GENERAL').trim().toUpperCase();
  const courseCode = rawCode.replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'GENERAL';
  const courseName = String(raw.courseName || (courseCode === 'GENERAL' ? 'Tự học chung' : courseCode))
    .trim()
    .slice(0, 140);
  const completedDate = raw.completedAt ? new Date(raw.completedAt) : null;
  const completedAt =
    completedDate && !Number.isNaN(completedDate.getTime())
      ? completedDate.toISOString()
      : fallbackIso;

  return {
    id: String(raw.id || '').trim() || `pomo_${crypto.randomBytes(6).toString('hex')}`,
    courseCode,
    courseName,
    durationMin,
    completedAt,
    dateKey: toLocalDateKey(new Date(completedAt)),
  };
}

function summarizePomodoroWeek(sessions = [], now = new Date()) {
  const nowDate = toValidDate(now);
  const list = Array.isArray(sessions) ? sessions : [];
  const todayKey = toLocalDateKey(nowDate);

  // Build 7-day window (oldest -> today)
  const dayBuckets = new Map();
  const dailySeries = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - offset, 12, 0, 0, 0);
    const dateKey = toLocalDateKey(d);
    const entry = {
      dateKey,
      dayLabel: DAY_LABELS_VI[d.getDay()],
      shortDate: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      isToday: offset === 0,
      minutes: 0,
      sessions: 0,
    };
    dayBuckets.set(dateKey, entry);
    dailySeries.push(entry);
  }

  const activeDaySet = new Set();
  const courseMap = new Map();
  let todayMinutes = 0;
  let todaySessions = 0;
  let weekMinutes = 0;
  let weekSessions = 0;
  let totalMinutesAllTime = 0;

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const mins = Math.max(1, Math.round(Number(raw.durationMin) || 0));
    const dateKey = raw.dateKey || toLocalDateKey(new Date(raw.completedAt || nowDate));
    totalMinutesAllTime += mins;
    activeDaySet.add(dateKey);

    if (dateKey === todayKey) {
      todayMinutes += mins;
      todaySessions += 1;
    }

    const bucket = dayBuckets.get(dateKey);
    if (bucket) {
      bucket.minutes += mins;
      bucket.sessions += 1;
      weekMinutes += mins;
      weekSessions += 1;

      const code = String(raw.courseCode || 'GENERAL').toUpperCase();
      const prev = courseMap.get(code) || {
        courseCode: code,
        courseName: raw.courseName || (code === 'GENERAL' ? 'Tự học chung' : code),
        minutes: 0,
        sessions: 0,
      };
      prev.minutes += mins;
      prev.sessions += 1;
      if (raw.courseName && prev.courseName === code) prev.courseName = raw.courseName;
      courseMap.set(code, prev);
    }
  }

  // Consecutive focus streak ending today (or yesterday if today hasn't started yet)
  let streakDays = 0;
  let cursorOffset = activeDaySet.has(todayKey) ? 0 : 1;
  while (cursorOffset < 365) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - cursorOffset, 12, 0, 0, 0);
    if (activeDaySet.has(toLocalDateKey(d))) {
      streakDays += 1;
      cursorOffset += 1;
    } else {
      break;
    }
  }

  const byCourse = Array.from(courseMap.values())
    .sort((a, b) => b.minutes - a.minutes)
    .map((item) => ({
      ...item,
      percent: weekMinutes > 0 ? Math.min(100, Math.round((item.minutes / weekMinutes) * 100)) : 0,
    }));

  const maxDailyMinutes = Math.max(25, ...dailySeries.map((d) => d.minutes));

  return {
    todayKey,
    todayMinutes,
    todaySessions,
    weekMinutes,
    weekSessions,
    totalSessionsAllTime: list.length,
    totalMinutesAllTime,
    streakDays,
    maxDailyMinutes,
    dailySeries,
    byCourse,
  };
}

function createPomodoroStore(userDataDir) {
  const filePath = path.join(userDataDir, 'pomodoro-stats.json');

  function readDb(now = new Date()) {
    const nowIso = toValidDate(now).toISOString();
    if (!fs.existsSync(filePath)) {
      return { version: POMODORO_SCHEMA_VERSION, updatedAt: nowIso, sessions: [] };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.sessions)
          ? parsed.sessions
          : [];
      const sessions = [];
      const seen = new Set();
      for (const item of rawList) {
        const s = normalizeSession(item, nowIso);
        if (!s || seen.has(s.id)) continue;
        seen.add(s.id);
        sessions.push(s);
      }
      return {
        version: POMODORO_SCHEMA_VERSION,
        updatedAt: (parsed && parsed.updatedAt) || nowIso,
        sessions: sessions.slice(-MAX_STORED_SESSIONS),
      };
    } catch {
      return { version: POMODORO_SCHEMA_VERSION, updatedAt: nowIso, sessions: [] };
    }
  }

  function writeDb(sessions, now = new Date()) {
    const nowIso = toValidDate(now).toISOString();
    const trimmed = sessions.slice(-MAX_STORED_SESSIONS);
    const payload = {
      version: POMODORO_SCHEMA_VERSION,
      updatedAt: nowIso,
      sessions: trimmed,
    };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
    return payload;
  }

  function getWeeklyStats(now = new Date()) {
    const db = readDb(now);
    const summary = summarizePomodoroWeek(db.sessions, now);
    const recentSessions = db.sessions.slice(-15).reverse();
    return {
      ...summary,
      recentSessions,
    };
  }

  function recordSession(payload = {}, now = new Date()) {
    const nowDate = toValidDate(now);
    const nowIso = nowDate.toISOString();
    const session = normalizeSession(
      {
        ...payload,
        completedAt: payload.completedAt || nowIso,
      },
      nowIso
    );
    if (!session) {
      throw new Error('Thời lượng phiên Pomodoro không hợp lệ.');
    }
    const db = readDb(nowDate);
    db.sessions.push(session);
    writeDb(db.sessions, nowDate);
    return {
      session,
      stats: {
        ...summarizePomodoroWeek(db.sessions, nowDate),
        recentSessions: db.sessions.slice(-15).reverse(),
      },
    };
  }

  return {
    filePath,
    getWeeklyStats,
    recordSession,
  };
}

module.exports = {
  POMODORO_SCHEMA_VERSION,
  toLocalDateKey,
  summarizePomodoroWeek,
  createPomodoroStore,
};
