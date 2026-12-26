'use strict';

/**
 * One-Click Background Multi-Portal Sync Orchestrator (v4.1.0)
 *
 * Visits HCMUT portals sequentially in a hidden BrowserWindow sharing the
 * authenticated Electron session partition (`persist:mybk-session`):
 *   - quick mode: StInfo (/app + SPA tabs) -> BK-LMS (/my/) -> ĐKMH (/dkmh/home.action)
 *   - deep  mode: quick + up to 8 active BK-LMS course pages + Tier-2 AI fallback on sparse pages
 *                 + personalized learning-style analysis + AI roadmap & missing course summaries
 *
 * Handles SSO redirects automatically (DPAPI auto-login, then temporary visible popup if 2FA/manual needed),
 * treats empty portals (e.g. ĐKMH outside registration window) as non-fatal, and supports cancellation.
 */

const { isSsoUrl, isLmsLoginUrl } = require('./portals');
const { getCourseByCode } = require('./curriculum-data');
const { analyzeLearningStyle, buildPersonalizedRoadmap } = require('./learning-profile');

const STINFO_URL = 'https://mybk.hcmut.edu.vn/app/';
const LMS_URL = 'https://lms.hcmut.edu.vn/my/';
const DKMH_URL = 'https://mybk.hcmut.edu.vn/dkmh/home.action';
const MAX_DEEP_LMS_COURSES = 8;
const MAX_DEEP_AI_SUMMARIES = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildStInfoSpaNavScript(keywords = []) {
  const safeKw = JSON.stringify(keywords);
  return `(() => {
    try {
      const kws = ${safeKw};
      const norm = (s) => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
      const candidates = Array.from(document.querySelectorAll('a, button, [role="menuitem"], .nav-link, .menu-item, li'));
      for (const el of candidates) {
        const txt = norm(el.innerText || el.textContent || '');
        if (!txt || txt.length > 60) continue;
        if (kws.some((kw) => txt.includes(kw))) {
          if (typeof el.click === 'function') {
            el.click();
            return { clicked: true, label: (el.innerText || '').trim().slice(0, 50) };
          }
        }
      }
      return { clicked: false };
    } catch (e) {
      return { clicked: false, error: String(e && e.message || e) };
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
  onProgress = () => {},
  settleDelayMs = 2000,
  ssoWaitTimeoutMs = 90000,
} = {}) {
  let activeRun = null;

  function isRunning() {
    return Boolean(activeRun);
  }

  function cancel() {
    if (!activeRun) return { ok: false, message: 'Không có tiến trình đồng bộ nào đang chạy.' };
    activeRun.cancelled = true;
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
          if (clicked && clicked.clicked) {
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
    if (typeof win.show === 'function') win.show();
    if (typeof win.focus === 'function') win.focus();

    const deadline = Date.now() + ssoWaitTimeoutMs;
    while (Date.now() < deadline) {
      if (runState.cancelled || win.isDestroyed()) return false;
      if (!checkAuth()) {
        if (typeof win.hide === 'function') win.hide();
        await sleep(Math.min(settleDelayMs, 800));
        // Reload original target if SSO landed on portal home
        if (targetUrl && !String(win.webContents.getURL() || '').startsWith(targetUrl.split('?')[0])) {
          try {
            await win.loadURL(targetUrl);
          } catch {
            // ignore
          }
        }
        return true;
      }
      await sleep(500);
    }

    if (typeof win.hide === 'function') win.hide();
    runState.warnings.push('Quá thời gian chờ đăng nhập SSO.');
    return false;
  }

  async function navigateAndExtract(win, runState, url, extractScript, { spaTabs = [] } = {}) {
    if (runState.cancelled || win.isDestroyed()) return { cancelled: true, payloads: [] };

    try {
      await win.loadURL(url);
    } catch (err) {
      // Electron throws ERR_ABORTED on some SSO redirects; check current URL before failing
      if (!String(err && err.message || '').includes('ERR_ABORTED')) {
        return { error: err.message || 'Không thể tải trang', payloads: [] };
      }
    }

    await sleep(settleDelayMs);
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

    // Optional SPA sub-tab traversal (for MyBK /app/ Bảng điểm, TKB, Lịch thi)
    for (const tabKeywords of spaTabs) {
      if (runState.cancelled || win.isDestroyed()) break;
      try {
        const navRes = await win.webContents.executeJavaScript(buildStInfoSpaNavScript(tabKeywords), true);
        if (navRes && navRes.clicked) {
          await sleep(settleDelayMs);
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
    } catch {
      // ignore
    }

    return {
      payloads,
      pageUrl: !win.isDestroyed() ? String(win.webContents.getURL() || url) : url,
      pageTextPayload,
    };
  }

  async function syncAll({ mode = 'quick' } = {}) {
    if (activeRun) {
      return { ok: false, error: 'Đang có một tiến trình đồng bộ chạy ngầm.' };
    }

    const normalizedMode = mode === 'deep' ? 'deep' : 'quick';
    const totalSteps = normalizedMode === 'deep' ? 5 : 4;
    const runState = {
      mode: normalizedMode,
      cancelled: false,
      win: null,
      portalStatus: {
        stinfo: 'pending',
        lms: 'pending',
        dkmh: 'pending',
        analysis: 'pending',
      },
      warnings: [],
      stats: {
        coursesSynced: 0,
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
      try {
        onProgress({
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
        });
      } catch {
        // ignore listener errors
      }
    };

    try {
      runState.win = createHiddenWindow();
      const win = runState.win;

      // STEP 1: StInfo (/app/ + Bảng điểm / TKB / Lịch thi SPA tabs)
      emit(0, 'Bước 1: Đang đọc Thông tin SV (Bảng điểm, TKB, Lịch thi)...');
      runState.portalStatus.stinfo = 'running';
      const stRes = await navigateAndExtract(win, runState, STINFO_URL, portalSync.buildStInfoExtractScript(), {
        spaTabs: [
          ['bang diem', 'ket qua hoc tap'],
          ['thoi khoa bieu', 'lich hoc'],
          ['lich thi'],
        ],
      });

      if (runState.cancelled) throw new Error('Đã hủy đồng bộ theo yêu cầu.');

      let stFoundCount = 0;
      if (stRes.error) {
        runState.portalStatus.stinfo = 'error';
        runState.warnings.push(`Thông tin SV: ${stRes.error}`);
      } else {
        for (const raw of stRes.payloads) {
          const norm = portalSync.normalizeStInfoPayload(raw);
          const count = (norm.courses || []).length + (norm.timetable || []).length + (norm.exams || []).length;
          stFoundCount += count;
          if (count > 0 || (norm.profile && norm.profile.studentId)) {
            academicStore.mergeSyncedData('stinfo', norm);
          }
        }
        // Deep mode Tier-2 AI fallback if page has text but Tier-1 got 0 rows
        if (
          normalizedMode === 'deep' &&
          stFoundCount === 0 &&
          stRes.pageTextPayload &&
          String(stRes.pageTextPayload.bodyText || '').length >= 200
        ) {
          const apiKey = aiKeyVault && typeof aiKeyVault.loadApiKey === 'function' ? aiKeyVault.loadApiKey() : null;
          if (apiKey && plannerAi && typeof plannerAi.extractPortalPageWithAi === 'function') {
            try {
              const aiSt = await plannerAi.extractPortalPageWithAi({
                apiKey,
                portalId: 'stinfo',
                pageUrl: stRes.pageUrl,
                pageText: `${stRes.pageTextPayload.title || ''}\n${stRes.pageTextPayload.tablesText || ''}\n${stRes.pageTextPayload.bodyText || ''}`,
              });
              academicStore.mergeSyncedData('stinfo', aiSt);
              runState.stats.aiExtractedPages += 1;
              stFoundCount += 1;
            } catch {
              // Non-fatal
            }
          }
        }
        runState.stats.coursesSynced = Object.keys(academicStore.getState().courses || {}).length;
        runState.portalStatus.stinfo = stFoundCount > 0 ? 'done' : 'empty';
        if (stFoundCount === 0) {
          runState.warnings.push('Thông tin SV: Không phát hiện bảng điểm/TKB mới (bạn có thể mở tab SV để kiểm tra).');
        }
      }

      // STEP 2: BK-LMS Dashboard
      emit(1, 'Bước 2: Đang đọc BK-LMS (Môn đang học & Deadline)...');
      runState.portalStatus.lms = 'running';
      const lmsRes = await navigateAndExtract(win, runState, LMS_URL, portalSync.buildLmsExtractScript());
      if (runState.cancelled) throw new Error('Đã hủy đồng bộ theo yêu cầu.');

      let discoveredLmsCourses = [];
      if (lmsRes.error) {
        runState.portalStatus.lms = 'error';
        runState.warnings.push(`BK-LMS: ${lmsRes.error}`);
      } else {
        let lmsCount = 0;
        for (const raw of lmsRes.payloads) {
          const norm = portalSync.normalizeLmsPayload(raw);
          lmsCount += (norm.lmsCourses || []).length + (norm.deadlines || []).length;
          discoveredLmsCourses.push(...(norm.lmsCourses || []));
          if (lmsCount > 0) {
            academicStore.mergeSyncedData('lms', norm);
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
            if (runState.cancelled || win.isDestroyed()) break;
            const cRes = await navigateAndExtract(win, runState, courseUrls[i], portalSync.buildLmsExtractScript());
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
      const dkmhRes = await navigateAndExtract(win, runState, DKMH_URL, portalSync.buildDkmhExtractScript());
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

      // FINAL STEP: Analyze Personalized Learning Profile (+ AI Roadmap & Summaries in deep mode)
      const finalStepIdx = normalizedMode === 'deep' ? 4 : 3;
      emit(finalStepIdx, `Bước ${finalStepIdx + 1}: Đang phân tích phong cách học & tối ưu lộ trình...`);
      runState.portalStatus.analysis = 'running';

      const currentState = academicStore.getState();
      const learningAnalysis = analyzeLearningStyle(currentState);
      const deterministicPlan = buildPersonalizedRoadmap(currentState);

      if (normalizedMode === 'deep' && !runState.cancelled) {
        const apiKey = aiKeyVault && typeof aiKeyVault.loadApiKey === 'function' ? aiKeyVault.loadApiKey() : null;
        if (apiKey && plannerAi) {
          // 1. Update AI roadmap with personalized learning profile
          if (typeof plannerAi.generateRoadmapWithAi === 'function') {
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

          // 2. Generate missing summaries for up to 3 active/LMS courses
          if (typeof plannerAi.summarizeCourseWithAi === 'function') {
            const existingSummaries = currentState.summaries || {};
            const activeLmsCodes = (currentState.lmsCourses || [])
              .map((c) => String(c.code || '').toUpperCase())
              .filter((code) => code && !existingSummaries[code])
              .slice(0, MAX_DEEP_AI_SUMMARIES);

            for (const code of activeLmsCodes) {
              if (runState.cancelled) break;
              try {
                const course = getCourseByCode(code) || { code, name: code, credits: 3 };
                const lmsData = (currentState.lmsCourses || []).find(
                  (c) => String(c.code || '').toUpperCase() === code
                );
                const summary = await plannerAi.summarizeCourseWithAi({ apiKey, course, lmsData });
                academicStore.saveCourseSummary(code, summary);
                runState.stats.aiSummariesGenerated += 1;
              } catch {
                // Skip individual summary failure
              }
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
      } catch {
        // ignore
      }
      activeRun = null;
    }
  }

  return {
    syncAll,
    cancel,
    isRunning,
  };
}

module.exports = {
  createSyncOrchestrator,
  buildStInfoSpaNavScript,
};
