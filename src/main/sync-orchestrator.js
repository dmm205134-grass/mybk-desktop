'use strict';

/**
 * One-Click Background Multi-Portal Sync Orchestrator (v4.2.0)
 *
 * Visits HCMUT portals sequentially in a hidden (or live-watched) BrowserWindow sharing
 * the authenticated Electron session partition (`persist:mybk-session`):
 *   - quick mode: StInfo (/app + SPA tabs + direct TKB/transcript routes + /stinfo fallback)
 *                 -> BK-LMS (/my/) -> ĐKMH (/dkmh/home.action)
 *   - deep  mode: quick + up to 8 active BK-LMS course pages + Tier-2 AI fallback on sparse pages
 *                 + personalized learning-style analysis + AI roadmap & missing course summaries
 *
 * Interactive Live Watch & Capture controls:
 *   - toggleWindowVisibility(): show/hide the sync window live (or open standalone inspector)
 *   - setPaused(paused): pause/resume auto-navigation so user can manually click to TKB/transcript
 *   - captureCurrentPage(): immediately extract & merge the currently displayed page in the sync window
 */

const { isSsoUrl, isLmsLoginUrl, matchPortalIdForUrl } = require('./portals');
const { getCourseByCode } = require('./curriculum-data');
const { analyzeLearningStyle, buildPersonalizedRoadmap } = require('./learning-profile');
const { loadBundledSelectors } = require('./selector-config');

const BUNDLED_SELECTORS = loadBundledSelectors();
const STINFO_URL = BUNDLED_SELECTORS.portals.stinfoUrl;
const STINFO_FALLBACK_ROUTES = BUNDLED_SELECTORS.portals.stinfoFallbackRoutes;
const LMS_URL = BUNDLED_SELECTORS.portals.lmsUrl;
const DKMH_URL = BUNDLED_SELECTORS.portals.dkmhUrl;
const MAX_DEEP_LMS_COURSES = 8;
const MAX_DEEP_AI_SUMMARIES = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildStInfoSpaNavScript(keywords = [], selectors = BUNDLED_SELECTORS.selectors) {
  const safeKw = JSON.stringify(keywords);
  const s = selectors || BUNDLED_SELECTORS.selectors;
  const safeToggle = JSON.stringify(s.sidebarToggle || BUNDLED_SELECTORS.selectors.sidebarToggle);
  const safeNavVis = JSON.stringify(s.navVisible || BUNDLED_SELECTORS.selectors.navVisible);
  const safeCand = JSON.stringify(s.spaNavCandidates || BUNDLED_SELECTORS.selectors.spaNavCandidates);
  return `(() => {
    try {
      const kws = ${safeKw};
      const norm = (s) => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim().toLowerCase();
      const docs = [document];
      try {
        for (const frame of Array.from(document.querySelectorAll('iframe'))) {
          try {
            if (frame.contentDocument && frame.contentDocument.body) docs.push(frame.contentDocument);
          } catch {}
        }
      } catch {}
      // Try expanding sidebar toggle if menu is collapsed
      const toggle = document.querySelector(${safeToggle});
      if (toggle && typeof toggle.click === 'function') {
        const navVisible = document.querySelector(${safeNavVis});
        if (!navVisible || navVisible.offsetWidth === 0) {
          toggle.click();
        }
      }
      const candidates = [];
      for (const doc of docs) {
        for (const el of Array.from(doc.querySelectorAll(${safeCand}))) {
          const txt = norm(el.innerText || el.textContent || '');
          if (!txt || txt.length > 75) continue;
          if (typeof el.click === 'function') {
            candidates.push({ el, txt });
          }
        }
      }
      for (const kw of kws) {
        const kwNorm = norm(kw);
        const matches = candidates
          .filter((c) => c.txt.includes(kwNorm))
          .sort((a, b) => a.txt.length - b.txt.length);
        if (matches.length > 0) {
          const best = matches[0];
          best.el.click();
          return { clicked: true, label: (best.el.innerText || '').trim().slice(0, 60) };
        }
      }
      return { clicked: false };
    } catch (e) {
      return { clicked: false, error: String(e && e.message || e) };
    }
  })();`;
}

function buildDomReadyCheckScript(selectors = BUNDLED_SELECTORS.selectors, expectKind = '') {
  const s = selectors || BUNDLED_SELECTORS.selectors;
  const safeDomReady = JSON.stringify(s.domReady || BUNDLED_SELECTORS.selectors.domReady);
  const safeLmsCards = JSON.stringify(
    `${s.lmsCourseCards || BUNDLED_SELECTORS.selectors.lmsCourseCards || '.course-info-container, .dashboard-card, .coursebox'}, a[href*="/course/view.php?id="]`
  );
  const safeStInfoRows = JSON.stringify(s.stinfoTableRow || 'table tr, [role="row"]');
  const safeExpect = JSON.stringify(expectKind || '');
  return `(() => {
    try {
      const expectKind = ${safeExpect};
      const docs = [document];
      try {
        for (const frame of Array.from(document.querySelectorAll('iframe'))) {
          try {
            if (frame.contentDocument && frame.contentDocument.body) docs.push(frame.contentDocument);
          } catch {}
        }
      } catch {}
      if (expectKind === 'lms') {
        const courseCount = docs.reduce((sum, d) => sum + d.querySelectorAll(${safeLmsCards}).length, 0);
        return { ready: courseCount >= 1, courseCount };
      }
      if (expectKind === 'transcript') {
        let rows = 0;
        let hasText = false;
        for (const d of docs) {
          rows += d.querySelectorAll(${safeStInfoRows}).length;
          const bt = d.body ? (d.body.innerText || '') : '';
          if (/tích\\s*lũy|tich\\s*luy|điểm\\s*tổng\\s*kết|diem\\s*tk|[A-Z]{2}\\d{4}/i.test(bt)) hasText = true;
        }
        return { ready: rows >= 3 && hasText, rows, hasText };
      }
      if (expectKind === 'timetable') {
        let rows = 0;
        let hasCode = false;
        for (const d of docs) {
          rows += d.querySelectorAll(${safeStInfoRows}).length;
          const bt = d.body ? (d.body.innerText || '') : '';
          if (/[A-Z]{2}\\d{4}/i.test(bt)) hasCode = true;
        }
        return { ready: rows >= 2 && hasCode, rows, hasCode };
      }
      const hasTable = docs.some((d) => d.querySelectorAll(${safeDomReady}).length >= 2);
      const textLen = document.body ? (document.body.innerText || '').trim().length : 0;
      return { ready: hasTable || textLen > 400, hasTable, textLen };
    } catch {
      return { ready: true };
    }
  })();`;
}

function createSyncOrchestrator({
  createHiddenWindow,
  loadSsoCredentials,
  buildAutoLoginScript,
  buildLmsRedirectScript,
  buildMyBkLoginScript,
  academicStore,
  portalSync,
  plannerAi,
  aiKeyVault,
  selectorConfigManager = null,
  onProgress = () => {},
  settleDelayMs = 1500,
  ssoWaitTimeoutMs = 90000,
} = {}) {
  const getCfg = () => (selectorConfigManager ? selectorConfigManager.getConfig() : BUNDLED_SELECTORS);
  let activeRun = null;
  let inspectorWin = null;
  let windowVisible = false;

  function isRunning() {
    return Boolean(activeRun);
  }

  function getActiveWindow() {
    if (activeRun && activeRun.win && !activeRun.win.isDestroyed()) return activeRun.win;
    if (inspectorWin && !inspectorWin.isDestroyed()) return inspectorWin;
    return null;
  }

  function emitCurrentProgress(extra = {}) {
    if (!activeRun) {
      try {
        onProgress({
          running: false,
          windowVisible,
          paused: false,
          canCancel: false,
          ...extra,
        });
      } catch {}
      return;
    }
    try {
      onProgress({
        ...activeRun.lastProgress,
        windowVisible,
        paused: Boolean(activeRun.paused),
        ...extra,
      });
    } catch {}
  }

  function toggleWindowVisibility(forceShow) {
    let win = getActiveWindow();
    if (!win) {
      // Open standalone live inspector window on StInfo so user can navigate & capture TKB directly
      if (forceShow === false) {
        windowVisible = false;
        emitCurrentProgress();
        return { ok: true, visible: false };
      }
      inspectorWin = createHiddenWindow();
      win = inspectorWin;
      if (win && typeof win.on === 'function') {
        win.on('closed', () => {
          inspectorWin = null;
          windowVisible = false;
          emitCurrentProgress();
        });
      }
      if (win && typeof win.loadURL === 'function') {
        win.loadURL(getCfg().portals.stinfoUrl).catch(() => {});
      }
    }

    const nextVisible = typeof forceShow === 'boolean' ? forceShow : !windowVisible;
    windowVisible = nextVisible;
    try {
      if (nextVisible) {
        if (typeof win.show === 'function') win.show();
        if (typeof win.focus === 'function') win.focus();
      } else if (typeof win.hide === 'function') {
        win.hide();
      }
    } catch {
      // ignore
    }
    emitCurrentProgress();
    return { ok: true, visible: windowVisible };
  }

  function setPaused(paused) {
    if (!activeRun) return { ok: false, paused: false };
    activeRun.paused = Boolean(paused);
    emitCurrentProgress({
      stepLabel: activeRun.paused
        ? '⏸ Đang tạm dừng — bạn có thể bấm tới đúng trang TKB/Bảng điểm rồi nhấn "📥 Đọc trang đang mở"'
        : (activeRun.lastProgress && activeRun.lastProgress.stepLabel) || 'Đang tiếp tục đồng bộ...',
    });
    return { ok: true, paused: activeRun.paused };
  }

  async function waitWhilePaused(runState) {
    while (runState && runState.paused && !runState.cancelled) {
      await sleep(250);
    }
  }

  async function waitForPageReady(win, runState, expectKind = '') {
    if (settleDelayMs <= 50) {
      await sleep(settleDelayMs);
      return;
    }
    const maxWait = Math.max(settleDelayMs, 200);
    const deadline = Date.now() + Math.min(maxWait * 4, 7000);
    await sleep(Math.min(settleDelayMs, 900));
    while (Date.now() < deadline) {
      if (!win || win.isDestroyed() || (runState && runState.cancelled)) return;
      try {
        const st = await win.webContents.executeJavaScript(buildDomReadyCheckScript(getCfg().selectors, expectKind), true);
        if (st && (st.ready || (!expectKind && st.hasTable))) return;
      } catch {
        return;
      }
      await sleep(400);
    }
  }

  async function captureCurrentPage() {
    const win = getActiveWindow();
    if (!win || win.isDestroyed()) {
      return { ok: false, error: 'Chưa có cửa sổ đồng bộ đang mở. Hãy bấm "👁️ Xem cửa sổ đồng bộ" trước.' };
    }

    const url = String(win.webContents.getURL() || '');
    const portalId = matchPortalIdForUrl(url) || (url.includes('lms') ? 'lms' : (url.includes('dkmh') ? 'dkmh' : 'stinfo'));
    const source = portalId === 'lms' ? 'lms' : (portalId === 'dkmh' ? 'dkmh' : 'stinfo');

    let extractedCount = 0;
    try {
      if (source === 'stinfo') {
        const raw = await win.webContents.executeJavaScript(portalSync.buildStInfoExtractScript(), true);
        const norm = portalSync.normalizeStInfoPayload(raw);
        extractedCount = (norm.courses || []).length + (norm.timetable || []).length + (norm.exams || []).length;
        if (extractedCount > 0 || (norm.profile && norm.profile.studentId)) {
          academicStore.mergeSyncedData('stinfo', norm);
        }
      } else if (source === 'lms') {
        const raw = await win.webContents.executeJavaScript(portalSync.buildLmsExtractScript(getCfg().selectors), true);
        const norm = portalSync.normalizeLmsPayload(raw);
        extractedCount = (norm.lmsCourses || []).length + (norm.deadlines || []).length;
        if (extractedCount > 0) {
          academicStore.mergeSyncedData('lms', norm);
        }
      } else if (source === 'dkmh') {
        const raw = await win.webContents.executeJavaScript(portalSync.buildDkmhExtractScript(getCfg().selectors), true);
        const norm = portalSync.normalizeDkmhPayload(raw);
        extractedCount = (norm.dkmhSections || []).length + (norm.dkmhWindows || []).length;
        if (extractedCount > 0) {
          academicStore.mergeSyncedData('dkmh', norm);
        }
      }

      // Automatic Tier-2 AI fallback when DOM table extraction found 0 records on a non-empty page
      if (extractedCount === 0) {
        const apiKey = aiKeyVault && typeof aiKeyVault.loadApiKey === 'function' ? aiKeyVault.loadApiKey() : null;
        if (apiKey && plannerAi && typeof plannerAi.extractPortalPageWithAi === 'function') {
          const textPayload = await win.webContents.executeJavaScript(portalSync.buildPageTextExtractScript(), true);
          if (textPayload && String(textPayload.bodyText || '').length >= 120) {
            const aiRaw = await plannerAi.extractPortalPageWithAi({
              apiKey,
              portalId: source,
              pageUrl: url,
              pageText: `${textPayload.title || ''}\n${textPayload.tablesText || ''}\n${textPayload.bodyText || ''}`,
            });
            const normalizedAi = source === 'lms'
              ? portalSync.normalizeLmsPayload(aiRaw)
              : source === 'dkmh'
                ? portalSync.normalizeDkmhPayload(aiRaw)
                : portalSync.normalizeStInfoPayload(aiRaw);
            academicStore.mergeSyncedData(source, normalizedAi);
            extractedCount =
              (normalizedAi.courses || []).length +
              (normalizedAi.timetable || []).length +
              (normalizedAi.exams || []).length +
              (normalizedAi.lmsCourses || []).length +
              (normalizedAi.deadlines || []).length +
              (normalizedAi.dkmhSections || []).length;
          }
        }
      }

      return {
        ok: true,
        source,
        url,
        extractedCount,
        message: extractedCount > 0
          ? `Đã đọc thành công ${extractedCount} mục từ trang ${source.toUpperCase()}!`
          : `Chưa thấy bảng điểm/TKB trên trang này (${url}). Hãy bấm sang mục Thời khóa biểu hoặc Bảng điểm rồi thử lại.`,
      };
    } catch (err) {
      return { ok: false, error: err.message || 'Không thể đọc trang đang mở.' };
    }
  }

  function cancel() {
    if (!activeRun) return { ok: false, message: 'Không có tiến trình đồng bộ nào đang chạy.' };
    activeRun.cancelled = true;
    activeRun.paused = false;
    try {
      if (activeRun.win && !activeRun.win.isDestroyed()) {
        activeRun.win.destroy();
      }
    } catch {
      // ignore destroy errors
    }
    return { ok: true };
  }

  async function ensureAuthenticated(win, runState, targetUrl) {
    const checkAuth = () => {
      if (!win || win.isDestroyed()) return false;
      const cur = String(win.webContents.getURL() || '');
      return isSsoUrl(cur) || isLmsLoginUrl(cur);
    };

    // If on MyBK portal landing page with a "Đăng nhập" button, trigger it first
    if (!checkAuth() && typeof buildMyBkLoginScript === 'function') {
      try {
        const cur = String(win.webContents.getURL() || '');
        if (cur.includes('mybk.hcmut.edu.vn')) {
          const clicked = await win.webContents.executeJavaScript(buildMyBkLoginScript(), true);
          if (clicked && (clicked.clicked || clicked.status === 'clicked_login')) {
            await sleep(Math.min(settleDelayMs, 2000));
          }
        }
      } catch {
        // ignore
      }
    }

    if (!checkAuth()) return true;

    // 1. Try DPAPI auto-login silently first
    let creds = null;
    try {
      creds = typeof loadSsoCredentials === 'function' ? loadSsoCredentials() : null;
    } catch {
      creds = null;
    }

    if (creds && creds.username && creds.password && typeof buildAutoLoginScript === 'function') {
      try {
        const curUrl = String(win.webContents.getURL() || '');
        if (isLmsLoginUrl(curUrl)) {
          const lmsScript = typeof buildLmsRedirectScript === 'function'
            ? buildLmsRedirectScript()
            : `(() => {
                const btn = document.querySelector('a[href*="authCAS" i], a[href*="sso.hcmut.edu.vn" i], a[href*="/auth/cas/" i], .login-identityprovider-btn');
                if (btn) btn.click();
              })();`;
          await win.webContents.executeJavaScript(lmsScript, true);
          await sleep(Math.min(settleDelayMs, 2000));
        }
        if (isSsoUrl(String(win.webContents.getURL() || ''))) {
          await win.webContents.executeJavaScript(buildAutoLoginScript(creds.username, creds.password), true);
          await sleep(Math.min(settleDelayMs * 2, 3000));
        }
      } catch {
        // Fall through to manual popup if needed
      }
    }

    if (!checkAuth()) return true;

    // 2. Reveal window briefly so user can finish SSO / 2FA manually
    runState.warnings.push('Phiên đăng nhập HCMUT hết hạn — vui lòng đăng nhập SSO trong cửa sổ vừa mở.');
    windowVisible = true;
    if (typeof win.show === 'function') win.show();
    if (typeof win.focus === 'function') win.focus();
    emitCurrentProgress();

    const deadline = Date.now() + ssoWaitTimeoutMs;
    while (Date.now() < deadline) {
      if (runState.cancelled || win.isDestroyed()) return false;
      if (!checkAuth()) {
        if (!runState.userRequestedVisible && typeof win.hide === 'function') {
          win.hide();
          windowVisible = false;
        }
        await sleep(Math.min(settleDelayMs, 800));
        if (targetUrl && !String(win.webContents.getURL() || '').startsWith(targetUrl.split('?')[0])) {
          try {
            await win.loadURL(targetUrl);
          } catch {}
          await waitForPageReady(win, runState);
        }
        return true;
      }
      await sleep(500);
    }

    if (typeof win.hide === 'function') win.hide();
    windowVisible = false;
    runState.warnings.push('Quá thời gian chờ đăng nhập SSO.');
    return false;
  }

  async function navigateAndExtract(win, runState, url, extractScript, { spaTabs = [], expectKind = '' } = {}) {
    await waitWhilePaused(runState);
    if (runState.cancelled || win.isDestroyed()) {
      runState.cancelled = true;
      return { cancelled: true, payloads: [] };
    }

    try {
      await win.loadURL(url);
    } catch (err) {
      if (!String(err && err.message || '').includes('ERR_ABORTED')) {
        return { error: err.message || 'Không thể tải trang', payloads: [] };
      }
    }

    await waitForPageReady(win, runState, expectKind);
    const authed = await ensureAuthenticated(win, runState, url);
    if (!authed) {
      return { error: 'Chưa đăng nhập SSO HCMUT.', payloads: [] };
    }

    const payloads = [];
    try {
      const firstRaw = await win.webContents.executeJavaScript(extractScript, true);
      if (firstRaw) payloads.push(firstRaw);
    } catch (err) {
      return { error: err.message || 'Lỗi đọc dữ liệu trang.', payloads };
    }

    // Optional SPA sub-tab traversal (for MyBK /app/ Bảng điểm học kỳ, TKB, Lịch thi)
    for (const tabKeywords of spaTabs) {
      await waitWhilePaused(runState);
      if (runState.cancelled || win.isDestroyed()) break;
      try {
        const navRes = await win.webContents.executeJavaScript(buildStInfoSpaNavScript(tabKeywords, getCfg().selectors), true);
        if (navRes && navRes.clicked) {
          const tabExpect = tabKeywords.some((k) => String(k).includes('bang diem') || String(k).includes('diem hoc ky'))
            ? 'transcript'
            : tabKeywords.some((k) => String(k).includes('thoi khoa bieu') || String(k).includes('lich hoc'))
              ? 'timetable'
              : '';
          await waitForPageReady(win, runState, tabExpect);
          const subRaw = await win.webContents.executeJavaScript(extractScript, true);
          if (subRaw) payloads.push(subRaw);
        }
      } catch {
        // Ignore non-fatal SPA tab click errors
      }
    }

    let pageTextPayload = null;
    try {
      pageTextPayload = await win.webContents.executeJavaScript(portalSync.buildPageTextExtractScript(), true);
    } catch {}

    return {
      payloads,
      pageUrl: !win.isDestroyed() ? String(win.webContents.getURL() || url) : url,
      pageTextPayload,
    };
  }

  async function syncAll({ mode = 'quick', showWindow = false } = {}) {
    if (activeRun) {
      return { ok: false, error: 'Đang có một tiến trình đồng bộ chạy ngầm.' };
    }

    const normalizedMode = mode === 'deep' ? 'deep' : 'quick';
    const totalSteps = normalizedMode === 'deep' ? 5 : 4;
    const runState = {
      mode: normalizedMode,
      cancelled: false,
      paused: false,
      userRequestedVisible: Boolean(showWindow),
      win: null,
      lastProgress: null,
      portalStatus: {
        stinfo: 'pending',
        lms: 'pending',
        dkmh: 'pending',
        analysis: 'pending',
      },
      warnings: [],
      stats: {
        coursesSynced: 0,
        timetableSynced: 0,
        deadlinesSynced: 0,
        dkmhSectionsSynced: 0,
        lmsPagesScanned: 0,
        aiExtractedPages: 0,
        aiSummariesGenerated: 0,
      },
    };
    activeRun = runState;

    const emit = (stepIndex, stepLabel, running = true) => {
      const percent = running
        ? Math.min(98, Math.round((stepIndex / totalSteps) * 100))
        : 100;
      const payload = {
        running,
        mode: normalizedMode,
        stepIndex,
        totalSteps,
        percent,
        stepLabel,
        portalStatus: { ...runState.portalStatus },
        warnings: [...runState.warnings],
        stats: { ...runState.stats },
        canCancel: running,
        windowVisible,
        paused: Boolean(runState.paused),
      };
      runState.lastProgress = payload;
      try {
        onProgress(payload);
      } catch {}
    };

    try {
      // Close standalone inspector if open so we reuse one clean sync window
      if (inspectorWin && !inspectorWin.isDestroyed()) {
        try { inspectorWin.destroy(); } catch {}
        inspectorWin = null;
      }

      runState.win = createHiddenWindow();
      const win = runState.win;
      if (win && typeof win.on === 'function') {
        win.on('closed', () => {
          runState.cancelled = true;
          runState.paused = false;
          windowVisible = false;
        });
      }
      windowVisible = Boolean(showWindow);
      if (windowVisible && typeof win.show === 'function') {
        win.show();
      }

      // STEP 1: StInfo (/app/ + SPA tabs + direct TKB/transcript routes if needed)
      emit(0, 'Bước 1: Đang đọc Thông tin SV (Bảng điểm, TKB, Lịch thi)...');
      runState.portalStatus.stinfo = 'running';
      const stRes = await navigateAndExtract(win, runState, getCfg().portals.stinfoUrl, portalSync.buildStInfoExtractScript(), {
        spaTabs: [
          ['thoi khoa bieu', 'lich hoc'],
          ['ket qua hoc tap'],
          ['bang diem hoc ky', 'diem hoc ky', 'bang diem'],
          ['lich thi'],
        ],
      });

      if (runState.cancelled) throw new Error('Đã hủy đồng bộ theo yêu cầu.');

      let stCoursesFound = 0;
      let stTranscriptFound = 0;
      let stTimetableFound = 0;
      let stExamsFound = 0;

      const absorbStInfoPayloads = (payloads = []) => {
        for (const raw of payloads) {
          const norm = portalSync.normalizeStInfoPayload(raw);
          const coursesCount = (norm.courses || []).length;
          const termsCount = Object.keys(norm.termSummaries || {}).length;
          stCoursesFound += coursesCount;
          stTranscriptFound += coursesCount + termsCount;
          stTimetableFound += (norm.timetable || []).length;
          stExamsFound += (norm.exams || []).length;
          if (
            coursesCount > 0 ||
            termsCount > 0 ||
            (norm.timetable || []).length > 0 ||
            (norm.exams || []).length > 0 ||
            (norm.profile && norm.profile.studentId)
          ) {
            academicStore.mergeSyncedData('stinfo', norm);
          }
        }
      };

      if (!stRes.error) {
        absorbStInfoPayloads(stRes.payloads);
      }

      // If timetable or transcript still missing, visit direct known HCMUT StInfo sub-routes
      if (!runState.cancelled && (stTimetableFound === 0 || stTranscriptFound === 0)) {
        for (const route of getCfg().portals.stinfoFallbackRoutes) {
          if (runState.cancelled || win.isDestroyed()) break;
          if (route.includes('thoi-khoa-bieu') && stTimetableFound > 0) continue;
          if (route.includes('ket-qua-hoc-tap') && stTranscriptFound > 0) continue;
          if (route.includes('lich-thi') && stExamsFound > 0) continue;
          const isTranscriptRoute = route.includes('ket-qua-hoc-tap') || route.includes('/stinfo');
          const subRes = await navigateAndExtract(
            win,
            runState,
            route,
            portalSync.buildStInfoExtractScript(),
            isTranscriptRoute
              ? {
                  expectKind: 'transcript',
                  spaTabs: [['bang diem hoc ky', 'diem hoc ky', 'bang diem']],
                }
              : route.includes('thoi-khoa-bieu')
                ? { expectKind: 'timetable' }
                : {}
          );
          if (!subRes.error) {
            absorbStInfoPayloads(subRes.payloads);
          }
          // In deep mode, if direct TKB/transcript page has substantial text but 0 DOM rows, invoke Tier-2 AI
          if (
            normalizedMode === 'deep' &&
            stTimetableFound === 0 &&
            route.includes('thoi-khoa-bieu') &&
            subRes.pageTextPayload &&
            String(subRes.pageTextPayload.bodyText || '').length >= 200
          ) {
            const apiKey = aiKeyVault && typeof aiKeyVault.loadApiKey === 'function' ? aiKeyVault.loadApiKey() : null;
            if (apiKey && plannerAi && typeof plannerAi.extractPortalPageWithAi === 'function') {
              try {
                const aiSt = await plannerAi.extractPortalPageWithAi({
                  apiKey,
                  portalId: 'stinfo',
                  pageUrl: subRes.pageUrl,
                  pageText: `${subRes.pageTextPayload.title || ''}\n${subRes.pageTextPayload.tablesText || ''}\n${subRes.pageTextPayload.bodyText || ''}`,
                });
                const normAi = portalSync.normalizeStInfoPayload(aiSt);
                absorbStInfoPayloads([normAi]);
                runState.stats.aiExtractedPages += 1;
              } catch {}
            }
          }
        }
      }

      const stFoundCount = stCoursesFound + stTimetableFound + stExamsFound;
      if (stRes.error && stFoundCount === 0) {
        runState.portalStatus.stinfo = 'error';
        runState.warnings.push(`Thông tin SV: ${stRes.error}`);
      } else {
        runState.stats.coursesSynced = Object.keys(academicStore.getState().courses || {}).length;
        runState.stats.timetableSynced = (academicStore.getState().timetable || []).length;
        runState.portalStatus.stinfo = stFoundCount > 0 ? 'done' : 'empty';
        if (stTimetableFound === 0) {
          runState.warnings.push('Chưa thấy bảng Thời khóa biểu tự động — bạn có thể bấm "👁️ Xem cửa sổ đồng bộ", mở mục TKB rồi nhấn "📥 Đọc trang đang mở".');
        }
      }

      // STEP 2: BK-LMS Dashboard
      emit(1, 'Bước 2: Đang đọc BK-LMS (Môn đang học & Deadline)...');
      runState.portalStatus.lms = 'running';
      const lmsRes = await navigateAndExtract(win, runState, getCfg().portals.lmsUrl, portalSync.buildLmsExtractScript(getCfg().selectors), {
        expectKind: 'lms',
      });
      if (runState.cancelled) throw new Error('Đã hủy đồng bộ theo yêu cầu.');

      let discoveredLmsCourses = [];
      let freshLmsDeadlines = [];
      if (lmsRes.error) {
        runState.portalStatus.lms = 'error';
        runState.warnings.push(`BK-LMS: ${lmsRes.error}`);
      } else {
        let lmsCount = 0;
        for (const raw of lmsRes.payloads) {
          const norm = portalSync.normalizeLmsPayload(raw);
          lmsCount += (norm.lmsCourses || []).length + (norm.deadlines || []).length;
          discoveredLmsCourses.push(...(norm.lmsCourses || []));
          freshLmsDeadlines.push(...(norm.deadlines || []));
          if (lmsCount > 0) {
            academicStore.mergeSyncedData('lms', {
              ...norm,
              _replaceLmsDeadlines: (norm.deadlines || []).length > 0,
            });
          }
        }
        runState.stats.deadlinesSynced = (academicStore.getState().deadlines || []).length;
        runState.portalStatus.lms = lmsCount > 0 ? 'done' : 'empty';
      }

      // STEP 2B (deep mode only): Visit up to 8 active LMS course pages
      if (normalizedMode === 'deep' && discoveredLmsCourses.length > 0 && !runState.cancelled) {
        const courseUrls = Array.from(
          new Set(
            discoveredLmsCourses
              .map((c) => String(c && c.url || '').trim())
              .filter((u) => /\/course\/view\.php\?id=\d+/i.test(u))
          )
        ).slice(0, MAX_DEEP_LMS_COURSES);

        if (courseUrls.length > 0) {
          emit(2, `Bước 3: Đang quét sâu ${courseUrls.length} môn học trên BK-LMS...`);
          for (let i = 0; i < courseUrls.length; i++) {
            await waitWhilePaused(runState);
            if (runState.cancelled || win.isDestroyed()) break;
            const cRes = await navigateAndExtract(win, runState, courseUrls[i], portalSync.buildLmsExtractScript(getCfg().selectors));
            if (!cRes.error && cRes.payloads.length > 0) {
              for (const raw of cRes.payloads) {
                const norm = portalSync.normalizeLmsPayload(raw);
                academicStore.mergeSyncedData('lms', norm);
              }
              runState.stats.lmsPagesScanned += 1;
            }
          }
          runState.stats.deadlinesSynced = (academicStore.getState().deadlines || []).length;
        }
      }

      // STEP 3/4: ĐKMH
      const dkmhStepIdx = normalizedMode === 'deep' ? 3 : 2;
      emit(dkmhStepIdx, `Bước ${dkmhStepIdx + 1}: Đang kiểm tra ĐKMH (Đợt mở & Nhóm lớp)...`);
      runState.portalStatus.dkmh = 'running';
      const dkmhRes = await navigateAndExtract(win, runState, getCfg().portals.dkmhUrl, portalSync.buildDkmhExtractScript(getCfg().selectors));
      if (runState.cancelled) throw new Error('Đã hủy đồng bộ theo yêu cầu.');

      if (dkmhRes.error) {
        runState.portalStatus.dkmh = 'error';
        runState.warnings.push(`ĐKMH: ${dkmhRes.error}`);
      } else {
        let dkmhCount = 0;
        for (const raw of dkmhRes.payloads) {
          const norm = portalSync.normalizeDkmhPayload(raw);
          dkmhCount += (norm.dkmhSections || []).length + (norm.dkmhWindows || []).length;
          if (dkmhCount > 0) {
            academicStore.mergeSyncedData('dkmh', norm);
          }
        }
        runState.stats.dkmhSectionsSynced = (academicStore.getState().dkmhSections || []).length;
        runState.portalStatus.dkmh = dkmhCount > 0 ? 'done' : 'empty';
        if (dkmhCount === 0) {
          runState.warnings.push('ĐKMH: Hiện ngoài đợt mở đăng ký hoặc chưa có danh sách nhóm lớp.');
        }
      }

      // FINAL STEP: Analyze Personalized Learning Profile (+ AI Roadmap in deep mode, AI Course Summaries in both quick & deep modes)
      const finalStepIdx = normalizedMode === 'deep' ? 4 : 3;
      emit(finalStepIdx, `Bước ${finalStepIdx + 1}: Đang phân tích phong cách học & tối ưu lộ trình...`);
      runState.portalStatus.analysis = 'running';

      const currentState = academicStore.getState();
      const learningAnalysis = analyzeLearningStyle(currentState);
      const deterministicPlan = buildPersonalizedRoadmap(currentState);

      if (!runState.cancelled) {
        const apiKey = aiKeyVault && typeof aiKeyVault.loadApiKey === 'function' ? aiKeyVault.loadApiKey() : null;
        if (apiKey && plannerAi) {
          if (normalizedMode === 'deep' && typeof plannerAi.generateRoadmapWithAi === 'function') {
            try {
              const coursesMap = currentState.courses || {};
              const completedCodes = Object.values(coursesMap)
                .filter((c) => c.status === 'completed')
                .map((c) => c.code);
              const enrolledCodes = Object.values(coursesMap)
                .filter((c) => c.status === 'in_progress')
                .map((c) => c.code);
              const aiRoadmap = await plannerAi.generateRoadmapWithAi({
                apiKey,
                progressSummary: academicStore.computeProgressSummary(),
                completedCodes,
                enrolledCodes,
                track: (currentState.roadmap && currentState.roadmap.track) || 'balanced',
                targetCreditsPerTerm: (currentState.learningProfile && currentState.learningProfile.targetCreditsMainTerm) || 16,
                goal: (currentState.learningProfile && currentState.learningProfile.customNotes) || '',
                learningAnalysis,
                learningProfile: currentState.learningProfile,
                customRoadmapRules: currentState.customRoadmapRules,
                deterministicPlan,
              });
              academicStore.saveRoadmap(aiRoadmap);
            } catch (err) {
              runState.warnings.push(`AI Lộ trình: ${err.message || 'Không thể cập nhật lộ trình AI.'}`);
            }
          }

          // Auto-summarize current-semester BK-LMS courses in both quick & deep modes
          // so AI infers what each English/Vietnamese LMS course is and caches a short analysis.
          if (typeof plannerAi.summarizeCourseWithAi === 'function') {
            const existingSummaries = currentState.summaries || {};
            const activeLmsCodes = (currentState.lmsCourses || [])
              .map((c) => String(c.code || c.courseCode || '').toUpperCase())
              .filter((code) => /^[A-Z]{2}\d{4}$/.test(code) && !existingSummaries[code])
              .slice(0, Math.max(MAX_DEEP_AI_SUMMARIES, 6));

            for (const code of activeLmsCodes) {
              if (runState.cancelled) break;
              try {
                const lmsData = (currentState.lmsCourses || []).find(
                  (c) => String(c.code || c.courseCode || '').toUpperCase() === code
                );
                const course = getCourseByCode(code) || {
                  code,
                  name: (lmsData && lmsData.name) || code,
                  credits: 3,
                };
                const summary = await plannerAi.summarizeCourseWithAi({ apiKey, course, lmsData });
                academicStore.saveCourseSummary(code, summary);
                runState.stats.aiSummariesGenerated += 1;
              } catch {}
            }
          }
        }
      }

      academicStore.setSyncAllTimestamp(new Date().toISOString());
      runState.portalStatus.analysis = 'done';
      emit(totalSteps, 'Hoàn tất đồng bộ & phân tích phong cách học!', false);

      return {
        ok: true,
        mode: normalizedMode,
        portalStatus: { ...runState.portalStatus },
        warnings: [...runState.warnings],
        stats: { ...runState.stats },
        learningAnalysis,
        deterministicPlan,
      };
    } catch (err) {
      const cancelled = runState.cancelled;
      emit(totalSteps, cancelled ? 'Đã hủy đồng bộ.' : `Lỗi đồng bộ: ${err.message || err}`, false);
      return {
        ok: false,
        cancelled,
        error: err.message || 'Đồng bộ thất bại.',
        portalStatus: { ...runState.portalStatus },
        warnings: [...runState.warnings],
      };
    } finally {
      try {
        if (runState.win && !runState.win.isDestroyed()) {
          runState.win.destroy();
        }
      } catch {}
      windowVisible = false;
      activeRun = null;
    }
  }

  return {
    syncAll,
    cancel,
    isRunning,
    toggleWindowVisibility,
    setPaused,
    captureCurrentPage,
  };
}

module.exports = {
  createSyncOrchestrator,
  buildStInfoSpaNavScript,
  buildDomReadyCheckScript,
};
