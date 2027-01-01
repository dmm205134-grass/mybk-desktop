/**
 * Multi-Channel Reminder & Mobile Push Engine for MyBK Desktop v4.0.0.
 * - Windows DPAPI-encrypted Telegram Bot vault (never stores plaintext botToken)
 * - Milestone evaluator:
 *   - LMS Deadlines: 3d, 24h, 3h (urgent)
 *   - ĐKMH Windows: 7d, 3d, 1d, 30m (urgent)
 *   - Exams: 3d, 1d
 *   - Today's classes summary (deduped per day)
 *   - Custom user reminders
 * - Quiet hours (default 23:00–06:30), automatically bypassed for urgent (<3h) alerts
 * - Dispatches to Desktop Notification, In-App Toast/Alert, ntfy.sh, and Telegram Bot
 */
const fs = require('fs');
const path = require('path');

const LMS_MILESTONES = [
  { key: '3d', label: 'còn 3 ngày', ms: 72 * 3600 * 1000, urgent: false },
  { key: '24h', label: 'còn 24 giờ', ms: 24 * 3600 * 1000, urgent: false },
  { key: '3h', label: 'còn 3 giờ', ms: 3 * 3600 * 1000, urgent: true },
];

const DKMH_MILESTONES = [
  { key: '7d', label: 'còn 7 ngày', ms: 7 * 24 * 3600 * 1000, urgent: false },
  { key: '3d', label: 'còn 3 ngày', ms: 3 * 24 * 3600 * 1000, urgent: false },
  { key: '1d', label: 'còn 1 ngày', ms: 24 * 3600 * 1000, urgent: false },
  { key: '30m', label: 'còn 30 phút', ms: 30 * 60 * 1000, urgent: true },
];

const EXAM_MILESTONES = [
  { key: '3d', label: 'còn 3 ngày', ms: 3 * 24 * 3600 * 1000, urgent: false },
  { key: '1d', label: 'còn 1 ngày', ms: 24 * 3600 * 1000, urgent: false },
  { key: '3h', label: 'còn 3 giờ', ms: 3 * 3600 * 1000, urgent: true },
];

function getIsoWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function createTelegramVault(filePath, safeStorage) {
  let cachedStatus = null;

  function isEncryptionAvailable() {
    return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
  }

  function saveConfig({ botToken, chatId }) {
    const cleanToken = String(botToken || '').trim();
    const cleanChat = String(chatId || '').trim();
    if (!cleanToken || !cleanChat) {
      throw new Error('Cần nhập đầy đủ Telegram Bot Token và Chat ID.');
    }
    if (!isEncryptionAvailable()) {
      throw new Error('Mã hóa hệ điều hành (DPAPI) không khả dụng.');
    }
    const encrypted = safeStorage.encryptString(JSON.stringify({ botToken: cleanToken, chatId: cleanChat }));
    const payload = {
      version: 1,
      chatId: cleanChat,
      cipher: encrypted.toString('base64'),
      updatedAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
    cachedStatus = null;
    return getStatus();
  }

  function loadConfig() {
    try {
      if (!fs.existsSync(filePath) || !isEncryptionAvailable()) return null;
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!raw || !raw.cipher) return null;
      const decrypted = safeStorage.decryptString(Buffer.from(raw.cipher, 'base64'));
      const parsed = JSON.parse(decrypted);
      if (!parsed || !parsed.botToken || !parsed.chatId) return null;
      return { botToken: parsed.botToken, chatId: parsed.chatId };
    } catch {
      return null;
    }
  }

  function clearConfig() {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore
    }
    cachedStatus = null;
    return getStatus();
  }

  function getStatus() {
    if (cachedStatus) return { ...cachedStatus };
    const cfg = loadConfig();
    const configured = Boolean(cfg && cfg.botToken && cfg.chatId);
    cachedStatus = {
      configured,
      hasConfig: configured,
      chatId: configured ? cfg.chatId : '',
      encryptionAvailable: isEncryptionAvailable(),
    };
    return { ...cachedStatus };
  }

  return {
    filePath,
    saveConfig,
    loadConfig,
    clearConfig,
    getStatus,
  };
}

function parseHhMm(str, fallbackMins) {
  const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMins;
  const hh = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return hh * 60 + mm;
}

function isInQuietHours(date, quietHoursConfig, msUntilDue) {
  if (!quietHoursConfig || quietHoursConfig.enabled === false) return false;
  if (typeof msUntilDue === 'number' && Number.isFinite(msUntilDue) && msUntilDue < 3 * 3600 * 1000) {
    return false;
  }
  const d = date instanceof Date ? date : new Date(date || Date.now());
  if (Number.isNaN(d.getTime())) return false;
  const nowMins = d.getHours() * 60 + d.getMinutes();
  const startMins = parseHhMm(quietHoursConfig.start, 23 * 60);
  const endMins = parseHhMm(quietHoursConfig.end, 6 * 60 + 30);

  if (startMins <= endMins) {
    return nowMins >= startMins && nowMins < endMins;
  }
  // Overnight span (e.g. 23:00 -> 06:30)
  return nowMins >= startMins || nowMins < endMins;
}

function pickTriggeredMilestone(msUntilDue, milestones) {
  if (msUntilDue <= 0) return null;
  // Pick the tightest milestone that we are currently within
  for (let i = milestones.length - 1; i >= 0; i--) {
    if (msUntilDue <= milestones[i].ms) {
      return milestones[i];
    }
  }
  return null;
}

function normalizeTimeIso(raw) {
  const m = String(raw || '07:30').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return '07:30:00';
  return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
}

function parseExamDateTime(ex) {
  if (!ex) return null;
  if (ex.dateTime || ex.startAt) {
    const d = new Date(ex.dateTime || ex.startAt);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (ex.date) {
    const tStr = normalizeTimeIso(ex.startTime || ex.time || '07:30');
    const d = new Date(`${ex.date}T${tStr}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function evaluateDueReminders({ state, flashcardsSummary = null, now = new Date() } = {}) {
  const safeState = state && typeof state === 'object' ? state : {};
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (Number.isNaN(nowMs)) return [];

  const settings = safeState.reminderSettings || {};
  if (settings.enabled === false) return [];

  const alerts = [];

  // 1. LMS Deadlines (3d / 24h / 3h)
  for (const dl of safeState.deadlines || []) {
    if (!dl || dl.completed || !dl.dueAt) continue;
    const dueDate = new Date(dl.dueAt);
    if (Number.isNaN(dueDate.getTime())) continue;
    const msUntil = dueDate.getTime() - nowMs;
    const ms = pickTriggeredMilestone(msUntil, LMS_MILESTONES);
    if (!ms) continue;
    const id = dl.id || `${dl.courseCode || 'lms'}-${dl.title || 'dl'}`;
    alerts.push({
      alertKey: `lms:${id}:${ms.key}`,
      category: 'lms_deadline',
      title: `⏰ Deadline BK-LMS (${ms.label})`,
      body: `${dl.courseCode ? `[${dl.courseCode}] ` : ''}${dl.title || 'Bài tập'} — Hạn nộp: ${dueDate.toLocaleString('vi-VN')}`,
      urgent: ms.urgent || msUntil < 3 * 3600 * 1000,
      dueAt: dueDate.toISOString(),
      msUntilDue: msUntil,
      milestoneLabel: ms.label,
    });
  }

  // 2. ĐKMH Registration Windows (7d / 3d / 1d / 30m)
  for (const win of safeState.dkmhWindows || []) {
    if (!win || !win.startAt) continue;
    const startDate = new Date(win.startAt);
    if (Number.isNaN(startDate.getTime())) continue;
    const msUntil = startDate.getTime() - nowMs;
    const ms = pickTriggeredMilestone(msUntil, DKMH_MILESTONES);
    if (!ms) continue;
    const id = win.id || win.name || 'dkmh';
    alerts.push({
      alertKey: `dkmh:${id}:${ms.key}`,
      category: 'dkmh_window',
      title: `🗓️ Đợt ĐKMH (${ms.label})`,
      body: `${win.name || 'Đăng ký môn học'} mở lúc ${startDate.toLocaleString('vi-VN')}`,
      urgent: ms.urgent || msUntil < 3 * 3600 * 1000,
      dueAt: startDate.toISOString(),
      msUntilDue: msUntil,
      milestoneLabel: ms.label,
    });
  }

  // 3. Exam Schedule (3d / 1d / 3h)
  for (const ex of safeState.exams || []) {
    const exDate = parseExamDateTime(ex);
    if (!exDate) continue;
    const msUntil = exDate.getTime() - nowMs;
    const ms = pickTriggeredMilestone(msUntil, EXAM_MILESTONES);
    if (!ms) continue;
    const id = ex.id || `${ex.courseCode || 'exam'}-${ex.date || ''}`;
    alerts.push({
      alertKey: `exam:${id}:${ms.key}`,
      category: 'exam',
      title: `📝 Lịch thi (${ms.label})`,
      body: `${ex.courseCode ? `[${ex.courseCode}] ` : ''}${ex.title || ex.courseName || ex.name || 'Thi'} — ${exDate.toLocaleString('vi-VN')}${ex.room ? ` · Phòng ${ex.room}` : ''}`,
      urgent: ms.urgent || msUntil < 3 * 3600 * 1000,
      dueAt: exDate.toISOString(),
      msUntilDue: msUntil,
      milestoneLabel: ms.label,
    });
  }

  // 4. Today's Classes Summary (Mon=2..Sat=7, respecting HCMUT ISO weeks[] when present)
  const todayHcmutDay = nowDate.getDay() + 1;
  const currentIsoWeek = getIsoWeekNumber(nowDate);
  const todaysClasses = (safeState.timetable || []).filter((c) => {
    if (!c || Number(c.day) !== todayHcmutDay) return false;
    if (Array.isArray(c.weeks) && c.weeks.length > 0) {
      return c.weeks.map(Number).includes(currentIsoWeek);
    }
    return true;
  });
  if (todaysClasses.length > 0 && settings.todayClassesEnabled !== false) {
    const dateKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
    const summaryLines = todaysClasses
      .sort((a, b) => Number(a.startPeriod || 0) - Number(b.startPeriod || 0))
      .map((c) => `${c.courseCode || 'Môn'} (Tiết ${c.startPeriod || '?'}-${c.endPeriod || c.startPeriod || '?'}${c.room ? `, ${c.room}` : ''})`)
      .join(' · ');
    alerts.push({
      alertKey: `today_classes:${dateKey}`,
      category: 'today_classes',
      title: `📅 Lịch học hôm nay (${todaysClasses.length} lớp)`,
      body: summaryLines,
      urgent: false,
      dueAt: nowDate.toISOString(),
      msUntilDue: 4 * 3600 * 1000,
      milestoneLabel: 'hôm nay',
    });
  }

  // 5. Custom User Reminders
  for (const rem of safeState.reminders || []) {
    if (!rem || rem.completed || !rem.remindAt) continue;
    const remDate = new Date(rem.remindAt);
    if (Number.isNaN(remDate.getTime())) continue;
    if (remDate.getTime() <= nowMs) {
      const isUrgent = Boolean(rem.urgent);
      alerts.push({
        alertKey: `custom:${rem.id || rem.title}`,
        category: 'custom',
        title: `🔔 ${rem.title || 'Nhắc nhở'}`,
        body: rem.note || rem.body || 'Đã đến giờ nhắc nhở của bạn.',
        urgent: isUrgent,
        dueAt: remDate.toISOString(),
        msUntilDue: isUrgent ? 0 : 4 * 3600 * 1000,
        milestoneLabel: 'đến hạn',
      });
    }
  }

  // 6. Spaced Repetition (SM-2) Due Flashcards Daily Reminder (strictly respects Quiet Hours)
  const fcSummary = flashcardsSummary || safeState.flashcardsSummary || null;
  const dueCount = fcSummary && Number(fcSummary.dueCount) > 0
    ? Math.floor(Number(fcSummary.dueCount))
    : 0;
  if (dueCount > 0 && settings.flashcardsEnabled !== false) {
    const dateKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
    const byCourseObj = (fcSummary && fcSummary.dueByCourse && typeof fcSummary.dueByCourse === 'object')
      ? fcSummary.dueByCourse
      : {};
    const breakdown = Object.entries(byCourseObj)
      .filter(([, cnt]) => Number(cnt) > 0)
      .slice(0, 5)
      .map(([code, cnt]) => `${code} (${cnt})`)
      .join(', ');
    alerts.push({
      alertKey: `flashcards_due:${dateKey}`,
      category: 'flashcards_due',
      title: `🃏 Ôn tập Flashcards SM-2 (${dueCount} thẻ đến hạn)`,
      body: breakdown
        ? `Cần ôn hôm nay: ${breakdown} — Mở Hộp Flashcards (Alt+S) để giữ chuỗi ghi nhớ!`
        : `Bạn có ${dueCount} thẻ Flashcard cần ôn tập hôm nay — Mở Hộp Flashcards (Alt+S) nhé!`,
      urgent: false,
      dueAt: nowDate.toISOString(),
      msUntilDue: 6 * 3600 * 1000,
      milestoneLabel: 'hôm nay',
    });
  }

  return alerts;
}

const NTFY_PRIORITY_MAP = { min: 1, low: 2, default: 3, high: 4, max: 5, urgent: 5 };

async function sendNtfyNotification({
  serverUrl = 'https://ntfy.sh',
  topic,
  title = 'MyBK Desktop',
  body = '',
  priority = 'default',
  timeoutMs = 10000,
  fetchImpl = global.fetch,
} = {}) {
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) {
    return { ok: false, error: 'Chưa cấu hình ntfy topic.' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Fetch API không khả dụng.' };
  }
  const base = String(serverUrl || 'https://ntfy.sh').replace(/\/+$/, '');
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const priNum = typeof priority === 'number' ? priority : (NTFY_PRIORITY_MAP[String(priority || 'default').toLowerCase()] || 3);

  try {
    // Use ntfy JSON publishing API so UTF-8 Vietnamese & emoji titles never fail Node fetch ByteString header validation
    const res = await fetchImpl(base, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        topic: cleanTopic,
        title: String(title || 'MyBK Desktop').replace(/[\r\n]+/g, ' '),
        message: String(body || title || 'Thông báo từ MyBK Desktop'),
        priority: priNum,
        tags: ['mortar_board'],
      }),
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `ntfy lỗi HTTP ${res.status}` };
    }
    return { ok: true, channel: 'ntfy' };
  } catch (err) {
    return { ok: false, error: err && err.name === 'AbortError' ? 'ntfy quá thời gian chờ.' : (err && err.message ? err.message : 'Gửi ntfy thất bại.') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function sendTelegramNotification({
  botToken,
  chatId,
  title = 'MyBK Desktop',
  body = '',
  timeoutMs = 10000,
  fetchImpl = global.fetch,
} = {}) {
  const token = String(botToken || '').trim();
  const chat = String(chatId || '').trim();
  if (!token || !chat) {
    return { ok: false, error: 'Chưa cấu hình Telegram Bot Token hoặc Chat ID.' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'Fetch API không khả dụng.' };
  }
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  const text = `${title}\n${body}`.trim();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text }),
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Telegram lỗi HTTP ${res.status}` };
    }
    return { ok: true, channel: 'telegram' };
  } catch (err) {
    return { ok: false, error: err && err.name === 'AbortError' ? 'Telegram quá thời gian chờ.' : (err && err.message ? err.message : 'Gửi Telegram thất bại.') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function createReminderEngine({
  store,
  flashcardsStore = null,
  telegramVault,
  onDesktopNotify,
  onInAppNotify,
  fetchImpl = global.fetch,
} = {}) {
  let intervalId = null;

  async function dispatchAlert(alert, settings, now = new Date()) {
    const quiet = settings.quietHours || { enabled: true, start: '23:00', end: '06:30' };
    if (!alert.urgent && isInQuietHours(now, quiet, alert.msUntilDue)) {
      return { skippedQuietHours: true };
    }

    if (typeof onDesktopNotify === 'function' && settings.desktopEnabled !== false) {
      try { onDesktopNotify(alert); } catch {}
    }
    if (typeof onInAppNotify === 'function') {
      try { onInAppNotify(alert); } catch {}
    }

    const mobileResults = {};
    if (settings.ntfy && settings.ntfy.enabled && settings.ntfy.topic) {
      mobileResults.ntfy = await sendNtfyNotification({
        serverUrl: settings.ntfy.serverUrl || 'https://ntfy.sh',
        topic: settings.ntfy.topic,
        title: alert.title,
        body: alert.body,
        priority: alert.urgent ? 'high' : 'default',
        fetchImpl,
      });
    }
    if (settings.telegram && settings.telegram.enabled && telegramVault) {
      const tgCfg = telegramVault.loadConfig();
      if (tgCfg && tgCfg.botToken && tgCfg.chatId) {
        mobileResults.telegram = await sendTelegramNotification({
          botToken: tgCfg.botToken,
          chatId: tgCfg.chatId,
          title: alert.title,
          body: alert.body,
          fetchImpl,
        });
      }
    }
    return { dispatched: true, mobileResults };
  }

  async function checkNow(now = new Date()) {
    if (!store) return [];
    const state = store.getState();
    const settings = state.reminderSettings || {};
    if (settings.enabled === false) return [];

    const flashcardsSummary =
      flashcardsStore && typeof flashcardsStore.getSummary === 'function'
        ? flashcardsStore.getSummary(now)
        : null;
    const due = evaluateDueReminders({ state, flashcardsSummary, now });
    const quiet = settings.quietHours || { enabled: true, start: '23:00', end: '06:30' };
    const fired = [];

    for (const alert of due) {
      if (store.hasAlertFired(alert.alertKey)) continue;
      if (!alert.urgent && isInQuietHours(now, quiet, alert.msUntilDue)) {
        continue;
      }
      store.markAlertFired(alert.alertKey, (now instanceof Date ? now : new Date(now)).toISOString());
      await dispatchAlert(alert, settings, now);
      fired.push(alert);
    }
    return fired;
  }

  async function sendTestMobile(channel = 'both') {
    const state = store ? store.getState() : {};
    const settings = state.reminderSettings || {};
    const results = { ok: false, channels: {} };

    if (channel === 'ntfy' || channel === 'both') {
      const ntfyCfg = settings.ntfy || {};
      results.channels.ntfy = await sendNtfyNotification({
        serverUrl: ntfyCfg.serverUrl || 'https://ntfy.sh',
        topic: ntfyCfg.topic,
        title: '🎓 MyBK Desktop — Thông báo thử',
        body: 'Kết nối ntfy.sh thành công! Bạn sẽ nhận nhắc nhở deadline BK-LMS & ĐKMH trên điện thoại.',
        priority: 'default',
        fetchImpl,
      });
    }
    if (channel === 'telegram' || channel === 'both') {
      const tgCfg = telegramVault ? telegramVault.loadConfig() : null;
      results.channels.telegram = await sendTelegramNotification({
        botToken: tgCfg ? tgCfg.botToken : '',
        chatId: tgCfg ? tgCfg.chatId : '',
        title: '🎓 MyBK Desktop — Thông báo thử',
        body: 'Kết nối Telegram Bot thành công! Bạn sẽ nhận nhắc nhở deadline BK-LMS & ĐKMH trên điện thoại.',
        fetchImpl,
      });
    }

    results.ok = Object.values(results.channels).some((r) => r && r.ok);
    return results;
  }

  function start(intervalMs = 60000) {
    stop();
    const ms = Math.max(5000, Number(intervalMs) || 60000);
    intervalId = setInterval(() => {
      checkNow().catch(() => {});
    }, ms);
  }

  function stop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  return {
    checkNow,
    sendTestMobile,
    start,
    stop,
  };
}

module.exports = {
  LMS_MILESTONES,
  DKMH_MILESTONES,
  EXAM_MILESTONES,
  createTelegramVault,
  isInQuietHours,
  evaluateDueReminders,
  sendNtfyNotification,
  sendTelegramNotification,
  createReminderEngine,
};
