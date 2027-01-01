'use strict';

/**
 * Local Spaced Repetition (SM-2) Flashcards Store for MyBK Desktop v6.0.
 * - Persists to `flashcards.json` (with backward-compatible fallback read from `flashcards-db.json`)
 * - Implements canonical SuperMemo SM-2 scheduling (`computeSm2Next`)
 * - Deduplicates cards created from Exam Studio mistakes or Split Notes blocks
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FLASHCARDS_SCHEMA_VERSION = 1;
const DEFAULT_EASE_FACTOR = 2.5;
const MIN_EASE_FACTOR = 1.3;
const DAY_MS = 24 * 60 * 60 * 1000;

function toValidDate(now) {
  const d = now instanceof Date ? now : new Date(now ?? Date.now());
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function formatLocalDateKey(date) {
  const d = toValidDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Canonical SuperMemo SM-2 step:
 * @param {object} prevSm2 - { repetitions, intervalDays, easeFactor }
 * @param {number} quality - integer 0..5 (<3 resets repetitions; 3=Hard, 4=Good, 5=Easy)
 * @param {Date|number|string} now
 */
function computeSm2Next(prevSm2 = {}, quality = 4, now = new Date()) {
  const nowDate = toValidDate(now);
  const q = Math.max(0, Math.min(5, Math.round(Number(quality) || 0)));
  const prevReps = Math.max(0, Math.floor(Number(prevSm2 && prevSm2.repetitions) || 0));
  const prevInterval = Math.max(0, Number(prevSm2 && prevSm2.intervalDays) || 0);
  const prevEase = Math.max(
    MIN_EASE_FACTOR,
    Number.isFinite(Number(prevSm2 && prevSm2.easeFactor))
      ? Number(prevSm2.easeFactor)
      : DEFAULT_EASE_FACTOR
  );

  let repetitions;
  let intervalDays;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (prevReps === 0) {
      intervalDays = 1;
    } else if (prevReps === 1) {
      intervalDays = 6;
    } else {
      const base = prevInterval > 0 ? prevInterval : 6;
      intervalDays = Math.max(1, Math.round(base * prevEase));
    }
    repetitions = prevReps + 1;
  }

  const rawEase = prevEase + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const easeFactor = Math.max(MIN_EASE_FACTOR, Math.round(rawEase * 100) / 100);
  const dueAt = new Date(nowDate.getTime() + intervalDays * DAY_MS).toISOString();

  return {
    repetitions,
    intervalDays,
    easeFactor,
    dueAt,
    lastReviewedAt: nowDate.toISOString(),
    lastQuality: q,
  };
}

function normalizeSm2State(rawSm2, fallbackIso) {
  const sm2 = rawSm2 && typeof rawSm2 === 'object' ? rawSm2 : {};
  const repetitions = Math.max(0, Math.floor(Number(sm2.repetitions) || 0));
  const intervalDays = Math.max(0, Math.floor(Number(sm2.intervalDays) || 0));
  const easeFactor = Math.max(
    MIN_EASE_FACTOR,
    Number.isFinite(Number(sm2.easeFactor)) ? Math.round(Number(sm2.easeFactor) * 100) / 100 : DEFAULT_EASE_FACTOR
  );
  const dueDate = sm2.dueAt ? new Date(sm2.dueAt) : null;
  const dueAt = dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate.toISOString() : fallbackIso;
  const lastRev = sm2.lastReviewedAt ? new Date(sm2.lastReviewedAt) : null;
  const lastReviewedAt = lastRev && !Number.isNaN(lastRev.getTime()) ? lastRev.toISOString() : null;
  const lastQuality =
    sm2.lastQuality !== null && sm2.lastQuality !== undefined && Number.isFinite(Number(sm2.lastQuality))
      ? Math.max(0, Math.min(5, Math.round(Number(sm2.lastQuality))))
      : null;

  return {
    repetitions,
    intervalDays,
    easeFactor,
    dueAt,
    lastReviewedAt,
    lastQuality,
  };
}

function normalizeCard(raw, nowIso) {
  if (!raw || typeof raw !== 'object') return null;
  const front = String(raw.front || '').trim().slice(0, 4000);
  const back = String(raw.back || '').trim().slice(0, 8000);
  if (!front || !back) return null;

  const rawCode = String(raw.courseCode || 'GENERAL').trim().toUpperCase();
  const courseCode = rawCode.replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'GENERAL';
  const courseName = String(raw.courseName || (courseCode === 'GENERAL' ? 'Ghi chú chung' : courseCode))
    .trim()
    .slice(0, 140);
  const allowedSources = new Set(['exam', 'notes', 'manual']);
  const source = allowedSources.has(raw.source) ? raw.source : 'manual';
  const sourceRef = String(raw.sourceRef || '').trim().slice(0, 200);
  const createdAt = raw.createdAt && !Number.isNaN(new Date(raw.createdAt).getTime())
    ? new Date(raw.createdAt).toISOString()
    : nowIso;
  const updatedAt = raw.updatedAt && !Number.isNaN(new Date(raw.updatedAt).getTime())
    ? new Date(raw.updatedAt).toISOString()
    : createdAt;

  return {
    id: String(raw.id || '').trim() || `fc_${crypto.randomBytes(6).toString('hex')}`,
    courseCode,
    courseName,
    front,
    back,
    source,
    sourceRef,
    sm2: normalizeSm2State(raw.sm2, createdAt),
    createdAt,
    updatedAt,
  };
}

function createFlashcardsStore(userDataDir) {
  const primaryFile = path.join(userDataDir, 'flashcards.json');
  const legacyFile = path.join(userDataDir, 'flashcards-db.json');

  function readDb(now = new Date()) {
    const nowIso = toValidDate(now).toISOString();
    const target = fs.existsSync(primaryFile)
      ? primaryFile
      : fs.existsSync(legacyFile)
        ? legacyFile
        : null;
    if (!target) {
      return { version: FLASHCARDS_SCHEMA_VERSION, updatedAt: nowIso, cards: [] };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.cards)
          ? parsed.cards
          : [];
      const cards = [];
      const seenIds = new Set();
      for (const item of rawList) {
        const card = normalizeCard(item, nowIso);
        if (!card || seenIds.has(card.id)) continue;
        seenIds.add(card.id);
        cards.push(card);
      }
      return {
        version: FLASHCARDS_SCHEMA_VERSION,
        updatedAt: (parsed && parsed.updatedAt) || nowIso,
        cards,
      };
    } catch {
      return { version: FLASHCARDS_SCHEMA_VERSION, updatedAt: nowIso, cards: [] };
    }
  }

  function writeDb(cards, now = new Date()) {
    const nowIso = toValidDate(now).toISOString();
    const payload = {
      version: FLASHCARDS_SCHEMA_VERSION,
      updatedAt: nowIso,
      cards,
    };
    fs.mkdirSync(path.dirname(primaryFile), { recursive: true });
    const tmp = `${primaryFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, primaryFile);
    return payload;
  }

  function buildSummary(cards, now = new Date()) {
    const nowDate = toValidDate(now);
    const nowMs = nowDate.getTime();
    const dueByCourse = {};
    const courseNames = {};
    const dueCards = [];

    for (const card of cards) {
      courseNames[card.courseCode] = card.courseName || card.courseCode;
      const dueMs = new Date(card.sm2.dueAt).getTime();
      if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
        dueCards.push(card);
        dueByCourse[card.courseCode] = (dueByCourse[card.courseCode] || 0) + 1;
      }
    }

    dueCards.sort((a, b) => new Date(a.sm2.dueAt).getTime() - new Date(b.sm2.dueAt).getTime());

    const courses = Object.keys(courseNames)
      .sort()
      .map((code) => ({
        courseCode: code,
        courseName: courseNames[code],
        totalCount: cards.filter((c) => c.courseCode === code).length,
        dueCount: dueByCourse[code] || 0,
      }));

    return {
      dateKey: formatLocalDateKey(nowDate),
      totalCards: cards.length,
      dueCount: dueCards.length,
      dueByCourse,
      dueCards,
      courses,
    };
  }

  function getAll(now = new Date()) {
    const db = readDb(now);
    return {
      cards: db.cards,
      summary: buildSummary(db.cards, now),
    };
  }

  function getSummary(now = new Date()) {
    const db = readDb(now);
    return buildSummary(db.cards, now);
  }

  function upsertInList(cards, rawInput, nowIso) {
    const candidate = normalizeCard(rawInput, nowIso);
    if (!candidate) {
      throw new Error('Thẻ Flashcard cần có đầy đủ Mặt trước (Câu hỏi) và Mặt sau (Đáp án).');
    }

    const existingIdx = cards.findIndex((c) => {
      if (rawInput && rawInput.id && c.id === String(rawInput.id).trim()) return true;
      if (candidate.sourceRef && c.sourceRef && c.sourceRef === candidate.sourceRef) return true;
      return (
        c.courseCode === candidate.courseCode &&
        c.front.toLowerCase() === candidate.front.toLowerCase()
      );
    });

    if (existingIdx >= 0) {
      const prev = cards[existingIdx];
      const updated = {
        ...prev,
        courseCode: candidate.courseCode,
        courseName: candidate.courseName || prev.courseName,
        front: candidate.front,
        back: candidate.back,
        source: candidate.source || prev.source,
        sourceRef: candidate.sourceRef || prev.sourceRef,
        updatedAt: nowIso,
      };
      cards[existingIdx] = updated;
      return { card: updated, isNew: false };
    }

    cards.unshift(candidate);
    return { card: candidate, isNew: true };
  }

  function upsertCard(rawInput, now = new Date()) {
    const nowDate = toValidDate(now);
    const nowIso = nowDate.toISOString();
    const db = readDb(nowDate);
    const { card, isNew } = upsertInList(db.cards, rawInput, nowIso);
    writeDb(db.cards, nowDate);
    return {
      card,
      isNew,
      cards: db.cards,
      summary: buildSummary(db.cards, nowDate),
    };
  }

  function upsertBatch(items = [], now = new Date()) {
    const list = Array.isArray(items) ? items : [];
    const nowDate = toValidDate(now);
    const nowIso = nowDate.toISOString();
    const db = readDb(nowDate);
    let addedCount = 0;
    let updatedCount = 0;

    for (const raw of list) {
      if (!raw || !String(raw.front || '').trim() || !String(raw.back || '').trim()) continue;
      const { isNew } = upsertInList(db.cards, raw, nowIso);
      if (isNew) addedCount += 1;
      else updatedCount += 1;
    }

    if (addedCount > 0 || updatedCount > 0) {
      writeDb(db.cards, nowDate);
    }

    return {
      addedCount,
      updatedCount,
      cards: db.cards,
      summary: buildSummary(db.cards, nowDate),
    };
  }

  function reviewCard(cardId, quality, now = new Date()) {
    const id = String(cardId || '').trim();
    if (!id) throw new Error('Thiếu mã thẻ Flashcard.');
    const nowDate = toValidDate(now);
    const nowIso = nowDate.toISOString();
    const db = readDb(nowDate);
    const idx = db.cards.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Không tìm thấy thẻ Flashcard.');

    const prev = db.cards[idx];
    const nextSm2 = computeSm2Next(prev.sm2, quality, nowDate);
    const updated = {
      ...prev,
      sm2: nextSm2,
      updatedAt: nowIso,
    };
    db.cards[idx] = updated;
    writeDb(db.cards, nowDate);

    return {
      card: updated,
      cards: db.cards,
      summary: buildSummary(db.cards, nowDate),
    };
  }

  function deleteCard(cardId, now = new Date()) {
    const id = String(cardId || '').trim();
    const nowDate = toValidDate(now);
    const db = readDb(nowDate);
    const nextCards = db.cards.filter((c) => c.id !== id);
    const deleted = nextCards.length !== db.cards.length;
    if (deleted) {
      writeDb(nextCards, nowDate);
    }
    return {
      deleted,
      cards: nextCards,
      summary: buildSummary(nextCards, nowDate),
    };
  }

  return {
    filePath: primaryFile,
    getAll,
    getSummary,
    upsertCard,
    upsertBatch,
    reviewCard,
    deleteCard,
  };
}

module.exports = {
  FLASHCARDS_SCHEMA_VERSION,
  DEFAULT_EASE_FACTOR,
  MIN_EASE_FACTOR,
  computeSm2Next,
  createFlashcardsStore,
};
