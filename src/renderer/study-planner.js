/**
 * MyBK Desktop v4.0.0 — 5-Tab Academic Study Planner & ĐKMH Assistant (`🎓 Lộ trình & ĐKMH`, Ctrl+7)
 * Tabs:
 * 1. overview  — Tổng quan & Đồng bộ (GPA, 132 TC, TKB hiện tại, Deadlines LMS, Sync 3 tầng)
 * 2. courses   — Tóm tắt môn (57+ môn TKVM K2024, trạng thái, Tóm tắt AI cache cục bộ)
 * 3. roadmap   — Lộ trình 8 kỳ (3 định hướng TKVM, cảnh báo nút cổ chai TQ/SHT/KN, AI Roadmap)
 * 4. dkmh      — Xếp lịch ĐKMH (lưới tuần T2–T7 Tiết 1–16, 2–3 phương án, Highlight ĐKMH, Copy, .ics)
 * 5. reminders — Nhắc nhở & Điện thoại (LMS 3d/24h/3h, ĐKMH, giờ yên tĩnh, ntfy.sh & Telegram DPAPI)
 */
window.createStudyPlanner = function createStudyPlanner({ showToast }) {
  const dom = {
    root: document.getElementById('planner-studio'),
    tabBar: document.getElementById('planner-tab-bar'),
    content: document.getElementById('planner-tab-content'),
    syncBadge: document.getElementById('planner-sync-badge'),
    btnSyncAll: document.getElementById('btn-planner-sync-all'),
    btnSyncDeep: document.getElementById('btn-planner-sync-deep'),
    btnToggleSyncWin: document.getElementById('btn-planner-toggle-sync-win'),
    btnCaptureSync: document.getElementById('btn-planner-capture-sync'),
    btnCaptureSyncInline: document.getElementById('btn-planner-capture-sync-inline'),
    btnPauseSync: document.getElementById('btn-planner-pause-sync'),
    btnAiExtract: document.getElementById('btn-planner-ai-extract'),
    btnExportIcs: document.getElementById('btn-planner-export-ics'),
    syncProgress: document.getElementById('planner-sync-progress'),
    syncProgressLabel: document.getElementById('planner-sync-progress-label'),
    syncProgressPct: document.getElementById('planner-sync-progress-pct'),
    syncProgressBar: document.getElementById('planner-sync-progress-bar'),
    syncPortalPills: document.getElementById('planner-sync-portal-pills'),
    btnCancelSync: document.getElementById('btn-planner-cancel-sync'),
  };

  const ui = {
    activeTab: 'overview',
    data: null,
    deadlineFilter: 'upcoming', // 'upcoming' | 'past'
    courseFilter: 'mine', // 'in_progress' | 'completed' | 'mine' | 'catalog'
    selectedCourseCode: '',
    courseSearch: '',
    movingCourseCode: '',
    syncPaused: false,
    syncWinVisible: false,
    dkmhResult: null,
    dkmhActiveOptionIdx: 0,
    dkmhAiAdvice: null,
    dkmhTargets: [],
    dkmhPrefs: {
      avoidPeriod1: true,
      avoidSaturday: true,
      compactDays: true,
      preferredCampus: 'ANY',
    },
    busy: false,
  };

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      ...(sameYear ? {} : { year: 'numeric' }),
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function daysLeftLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMs = d.getTime() - Date.now();
    if (diffMs < 0) return 'Đã quá hạn';
    const hrs = Math.floor(diffMs / 3600000);
    if (hrs < 1) return 'Sắp hết hạn!';
    if (hrs < 24) return `Còn ${hrs} giờ`;
    return `Còn ${Math.ceil(hrs / 24)} ngày`;
  }

  function isValidHcmutCode(code) {
    return /^[A-Z]{2}\d{4}$/.test(String(code || '').trim().toUpperCase());
  }

  async function refresh() {
    const payload = await window.mybk.plannerGetState();
    if (payload) {
      ui.data = payload;
      render();
    }
  }

  function renderTabs() {
    if (!dom.tabBar) return;
    for (const btn of dom.tabBar.querySelectorAll('.planner-tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tab === ui.activeTab);
    }
  }

  function render() {
    renderTabs();
    if (!dom.content || !ui.data) return;
    if (ui.activeTab === 'overview') renderOverview();
    else if (ui.activeTab === 'courses') renderCourses();
    else if (ui.activeTab === 'roadmap') renderRoadmap();
    else if (ui.activeTab === 'dkmh') renderDkmh();
    else if (ui.activeTab === 'reminders') renderReminders();
  }

  // --- TAB 1: TỔNG QUAN & ĐỒNG BỘ ---
  function renderOverview() {
    const { state, progress, learningAnalysis } = ui.data;
    const lp = state.learningProfile || {};
    const rules = state.customRoadmapRules || {};
    const la = learningAnalysis || {};
    const pct = Math.min(100, Math.round(((progress.completedCredits || 0) / (progress.totalRequired || 132)) * 100));

    const nowMs = Date.now();
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const upcomingDeadlines = allDeadlines
      .filter((d) => !d.completed && d.dueAt && new Date(d.dueAt).getTime() >= nowMs)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    const pastDeadlines = allDeadlines
      .filter((d) => d.completed || !d.dueAt || new Date(d.dueAt).getTime() < nowMs)
      .sort((a, b) => new Date(b.dueAt || 0).getTime() - new Date(a.dueAt || 0).getTime());
    const shownDeadlines = (ui.deadlineFilter === 'past' ? pastDeadlines : upcomingDeadlines).slice(0, 12);

    const timetable = state.timetable || [];
    const bottlenecks = progress.bottleneckCourses || [];
    const retakeSet = new Set(rules.retakeCodes || []);

    dom.content.innerHTML = `
      <div class="planner-grid-4">
        <div class="planner-stat-card">
          <span class="stat-label">Tiến độ tốt nghiệp</span>
          <strong class="stat-val">${progress.completedCredits || 0} / ${progress.totalRequired || 132} TC</strong>
          <div class="stat-bar"><span style="width:${pct}%"></span></div>
          <span class="stat-sub">Đang học: ${progress.inProgressCredits || 0} TC · Còn lại: ${progress.remainingCredits || 0} TC</span>
        </div>
        <div class="planner-stat-card">
          <span class="stat-label">GPA tích lũy</span>
          <strong class="stat-val">${progress.gpa4 != null ? Number(progress.gpa4).toFixed(2) : '—'} / 4.0</strong>
          <span class="stat-sub">Hệ 10: ${progress.gpa10 != null ? Number(progress.gpa10).toFixed(2) : '—'}${la.avgCreditsPerMainTerm ? ` · Nhịp ~${la.avgCreditsPerMainTerm} TC/kỳ` : ''}</span>
        </div>
        <div class="planner-stat-card">
          <span class="stat-label">Deadline BK-LMS</span>
          <strong class="stat-val">${upcomingDeadlines.length} sắp tới</strong>
          <span class="stat-sub">Đã qua/xong: ${pastDeadlines.length} · Nhắc 3d / 24h / 3h</span>
        </div>
        <div class="planner-stat-card">
          <span class="stat-label">Môn nút cổ chai</span>
          <strong class="stat-val">${bottlenecks.length} môn</strong>
          <span class="stat-sub">${bottlenecks.slice(0, 3).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ') || 'Chưa có cảnh báo'}</span>
        </div>
      </div>

      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🧬 Phân tích phong cách học của bạn</h3>
          <label class="planner-inline-toggle" title="Tự chạy Đồng bộ nhanh ngầm sau khi mở app nếu lần đồng bộ gần nhất cách hơn 6 giờ">
            <input type="checkbox" id="chk-auto-sync-startup" ${lp.autoSyncOnStartup ? 'checked' : ''} />
            <span>Tự đồng bộ nhanh khi mở app (&gt;6h)</span>
          </label>
        </div>
        <ul class="planner-insights-list">
          ${(la.insights || ['Bấm ⚡ Đồng bộ nhanh hoặc 🧠 Đồng bộ sâu + AI để tự đọc bảng điểm & phân tích phong cách học của bạn.']).map((line) => `<li>${esc(line)}</li>`).join('')}
        </ul>
        ${(la.retakeCandidates || []).length > 0 ? `
          <div class="planner-retake-bar">
            <span class="muted">Gợi ý học lại / cải thiện điểm:</span>
            <div class="summary-tags">
              ${la.retakeCandidates.slice(0, 6).map((c) => `
                <button type="button" class="roadmap-course-chip btn-toggle-retake ${retakeSet.has(c.code) ? 'retake-active' : ''}" data-code="${esc(c.code)}" title="${esc(c.reason)}">
                  ${retakeSet.has(c.code) ? '✅ ' : '🔄 '}${esc(c.code)} (${c.letter || c.grade10 || 'F'})
                </button>`).join('')}
            </div>
          </div>` : ''}
      </div>

      <div class="planner-two-col">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>⏰ Deadline BK-LMS</h3>
            <div class="planner-btn-row">
              <button type="button" class="semester-pill ${ui.deadlineFilter === 'upcoming' ? 'active' : ''} btn-dl-filter" data-filter="upcoming">Sắp tới (${upcomingDeadlines.length})</button>
              <button type="button" class="semester-pill ${ui.deadlineFilter === 'past' ? 'active' : ''} btn-dl-filter" data-filter="past">Đã qua (${pastDeadlines.length})</button>
              ${allDeadlines.length > 0 ? '<button type="button" class="ghost-btn small-btn" id="btn-clear-deadlines" title="Dọn sạch deadline cũ hoặc sai ngày để đồng bộ lại chuẩn">🧹 Dọn cũ</button>' : ''}
            </div>
          </div>
          ${shownDeadlines.length === 0
            ? `<p class="muted">${ui.deadlineFilter === 'past' ? 'Không có bài đã quá hạn.' : 'Không có deadline sắp tới. Bấm <strong>⚡ Đồng bộ nhanh</strong> để cập nhật từ BK-LMS.'}</p>`
            : `<div class="planner-list">${shownDeadlines.map((d) => {
                const validCode = isValidHcmutCode(d.courseCode) ? d.courseCode : '';
                const subLabel = [d.courseName && d.courseName !== d.title ? d.courseName : '', formatDateShort(d.dueAt)].filter(Boolean).join(' · ');
                const diffHrs = d.dueAt ? (new Date(d.dueAt).getTime() - nowMs) / 3600000 : -1;
                const pillCls = diffHrs < 0 ? 'planner-pill pill-past' : (diffHrs <= 24 ? 'planner-pill pill-urgent' : 'planner-pill');
                return `
                  <div class="planner-list-row">
                    <div>
                      <strong>${validCode ? `<span class="course-code-badge">${esc(validCode)}</span> ` : ''}${esc(d.title)}</strong>
                      <div class="muted">${esc(subLabel)}</div>
                    </div>
                    <span class="${pillCls}">${daysLeftLabel(d.dueAt)}</span>
                  </div>`;
              }).join('')}</div>`}
        </div>

        <div class="planner-card">
          <div class="planner-card-head">
            <h3>📅 Thời khóa biểu hiện tại (${timetable.length} buổi)</h3>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-open-stinfo-watch" title="Mở cửa sổ MyBK để tự bấm vào TKB rồi nhấn Đọc trang đang mở">👁️ Mở & Đọc TKB</button>
            </div>
          </div>
          ${timetable.length === 0
            ? '<p class="muted">Chưa đọc được TKB tự động. Bấm <strong>👁️ Mở & Đọc TKB</strong> ở góc trên, bấm vào mục <em>Thời khóa biểu</em> trong MyBK rồi nhấn <strong>📥 Đọc trang đang mở</strong>.</p>'
            : `<div class="planner-list">${timetable.slice(0, 10).map((c) => `
                <div class="planner-list-row">
                  <div>
                    <strong><span class="course-code-badge">${esc(c.courseCode)}</span> ${c.group ? `(${esc(c.group)})` : ''}</strong>
                    <div class="muted">${esc(c.courseName || c.name || '')}</div>
                  </div>
                  <span class="planner-pill">Thứ ${c.day} · T${c.startPeriod}-${c.endPeriod}${c.room ? ` · ${esc(c.room)}` : ''}</span>
                </div>`).join('')}</div>`}
        </div>
      </div>

      <div class="planner-card">
        <div class="planner-card-head">
          <h3>📋 Nhập / Dán dữ liệu thủ công (Dự phòng Tầng 3)</h3>
        </div>
        <div class="planner-manual-row">
          <select id="planner-manual-kind" class="split-select">
            <option value="transcript">Bảng điểm (VD: MT1003  Giải tích 1  4  8.5)</option>
            <option value="dkmh">Danh sách nhóm lớp ĐKMH (copy từ bảng ĐKMH)</option>
          </select>
          <button type="button" id="btn-planner-manual-import" class="primary-btn small-btn">Nhập dữ liệu</button>
        </div>
        <textarea id="planner-manual-text" class="planner-textarea" rows="3" placeholder="Dán bảng điểm từ Thông tin SV hoặc bảng nhóm lớp từ cổng ĐKMH vào đây..."></textarea>
      </div>
    `;

    const chkAuto = document.getElementById('chk-auto-sync-startup');
    if (chkAuto) {
      chkAuto.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile({ autoSyncOnStartup: chkAuto.checked });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(chkAuto.checked ? 'Đã bật tự đồng bộ nhanh khi mở app (>6h)!' : 'Đã tắt tự đồng bộ khi mở app.', 'success');
        }
      });
    }

    dom.content.querySelectorAll('.btn-dl-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.deadlineFilter = btn.dataset.filter;
        renderOverview();
      });
    });

    const btnClearDl = document.getElementById('btn-clear-deadlines');
    if (btnClearDl) {
      btnClearDl.addEventListener('click', async () => {
        const mode = ui.deadlineFilter === 'past' ? 'past' : 'all';
        const res = await window.mybk.plannerClearDeadlines(mode);
        if (res && res.ok) {
          ui.data = res.data;
          showToast(mode === 'all' ? 'Đã xóa toàn bộ deadline cũ — bấm ⚡ Đồng bộ nhanh để tải lại chuẩn!' : 'Đã dọn sạch các bài quá hạn.', 'success');
          renderOverview();
        }
      });
    }

    const btnOpenWatch = document.getElementById('btn-open-stinfo-watch');
    if (btnOpenWatch) {
      btnOpenWatch.addEventListener('click', () => toggleSyncWindow(true));
    }

    dom.content.querySelectorAll('.btn-toggle-retake').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.code;
        const res = await window.mybk.plannerUpdateRoadmapRules({ toggleRetakeCode: code });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật kế hoạch học cải thiện cho ${code}!`, 'success');
          renderOverview();
        }
      });
    });

    const btnImport = document.getElementById('btn-planner-manual-import');
    if (btnImport) {
      btnImport.addEventListener('click', async () => {
        const kind = document.getElementById('planner-manual-kind').value;
        const text = document.getElementById('planner-manual-text').value;
        if (!text.trim()) {
          showToast('Hãy dán nội dung bảng điểm hoặc danh sách lớp trước.', 'warning');
          return;
        }
        const res = await window.mybk.plannerImportManual(kind, text);
        if (res.ok) {
          ui.data = res.data;
          showToast('Đã nhập và hợp nhất dữ liệu thành công!', 'success');
          render();
        } else {
          showToast(res.error || 'Không thể phân tích dữ liệu.', 'error');
        }
      });
    }
  }

  // --- TAB 2: TÓM TẮT MÔN HỌC (2-CỘT MASTER-DETAIL THEO TÌNH TRẠNG HỌC THẬT) ---
  function buildMergedCourseList() {
    const { state, curriculum } = ui.data;
    const coursesMap = state.courses || {};
    const lmsCourses = Array.isArray(state.lmsCourses) ? state.lmsCourses : [];
    const timetable = Array.isArray(state.timetable) ? state.timetable : [];
    const catalogList = Array.isArray(curriculum.courses) ? curriculum.courses : [];
    const catalogByCode = new Map(catalogList.map((c) => [c.code, c]));

    const merged = new Map();

    // 1. Add all real courses from transcript/state.courses (including non-curriculum courses!)
    for (const [code, rec] of Object.entries(coursesMap)) {
      if (!rec || typeof rec !== 'object') continue;
      const cat = catalogByCode.get(code);
      merged.set(code, {
        code,
        name: rec.name || (cat && cat.name) || code,
        credits: rec.credits != null ? rec.credits : ((cat && cat.credits) || 3),
        semester: rec.semester || (cat && cat.semester) || 'Ngoài khung',
        status: rec.status || 'not_started',
        grade10: rec.grade10 ?? null,
        letter: rec.letter || '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: null,
      });
    }

    // 2. Merge active BK-LMS courses
    for (const lc of lmsCourses) {
      const code = String(lc.courseCode || lc.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      merged.set(code, {
        code,
        name: (prev && prev.name && prev.name !== code ? prev.name : '') || (cat && cat.name) || lc.name || code,
        credits: (prev && prev.credits) || (cat && cat.credits) || 3,
        semester: (prev && prev.semester) || lc.semester || (cat && cat.semester) || 'Kỳ này',
        status: (prev && prev.status === 'completed') ? 'completed' : 'in_progress',
        grade10: prev ? prev.grade10 : null,
        letter: prev ? prev.letter : '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: lc,
      });
    }

    // 3. Merge active Timetable courses
    for (const tt of timetable) {
      const code = String(tt.courseCode || tt.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      if (!prev) {
        merged.set(code, {
          code,
          name: (cat && cat.name) || tt.courseName || tt.name || code,
          credits: (cat && cat.credits) || 3,
          semester: tt.semester || (cat && cat.semester) || 'Kỳ này',
          status: 'in_progress',
          grade10: null,
          letter: '',
          prerequisites: (cat && cat.prerequisites) || [],
          inCatalog: Boolean(cat),
          lms: null,
        });
      }
    }

    // 4. Add remaining catalog courses for 'catalog' filter
    for (const cat of catalogList) {
      if (!merged.has(cat.code)) {
        merged.set(cat.code, {
          code: cat.code,
          name: cat.name,
          credits: cat.credits,
          semester: cat.semester,
          status: 'not_started',
          grade10: null,
          letter: '',
          prerequisites: cat.prerequisites || [],
          inCatalog: true,
          lms: null,
        });
      }
    }

    return Array.from(merged.values());
  }

  function renderCourses() {
    const { state } = ui.data;
    const summaries = state.summaries || {};
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const allCourses = buildMergedCourseList();

    const inProgList = allCourses.filter((c) => c.status === 'in_progress');
    const compList = allCourses.filter((c) => c.status === 'completed' || c.status === 'failed');
    const mineList = allCourses.filter((c) => c.status !== 'not_started');

    // Auto fallback to catalog only if student has 0 synced courses yet and filter is 'mine'
    if (ui.courseFilter === 'mine' && mineList.length === 0) {
      ui.courseFilter = 'catalog';
    }

    const q = ui.courseSearch.trim().toLowerCase();
    const baseList =
      ui.courseFilter === 'in_progress'
        ? inProgList
        : ui.courseFilter === 'completed'
          ? compList
          : ui.courseFilter === 'mine'
            ? mineList
            : allCourses;

    const filtered = baseList.filter((c) => {
      if (!q) return true;
      return `${c.code} ${c.name} ${c.semester}`.toLowerCase().includes(q);
    });

    // Keep selected course valid
    let activeCourse = filtered.find((c) => c.code === ui.selectedCourseCode) || filtered[0] || null;
    if (activeCourse) ui.selectedCourseCode = activeCourse.code;

    const statusBadge = (c) => {
      if (c.status === 'in_progress') return '<span class="course-st-badge st-active">Đang học</span>';
      if (c.status === 'completed') return `<span class="course-st-badge st-done">Đã qua${c.grade10 != null ? ` · ${c.grade10}` : ''}</span>`;
      if (c.status === 'failed') return '<span class="course-st-badge st-fail">Học lại</span>';
      return '<span class="course-st-badge st-none">Chưa học</span>';
    };

    const activeSum = activeCourse ? summaries[activeCourse.code] : null;
    const activeDeadlines = activeCourse
      ? allDeadlines.filter((d) => d.courseCode === activeCourse.code && !d.completed).slice(0, 5)
      : [];

    dom.content.innerHTML = `
      <div class="planner-filter-bar">
        <div class="semester-pills">
          <button type="button" class="semester-pill${ui.courseFilter === 'in_progress' ? ' active' : ''}" data-cfilter="in_progress">🔥 Đang học (${inProgList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'completed' ? ' active' : ''}" data-cfilter="completed">✅ Đã học (${compList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'mine' ? ' active' : ''}" data-cfilter="mine">📚 Của tôi (${mineList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'catalog' ? ' active' : ''}" data-cfilter="catalog">📖 Toàn bộ CTĐT (${allCourses.length})</button>
        </div>
        <input type="search" id="planner-course-search" class="subject-search-input" value="${esc(ui.courseSearch)}" placeholder="Tìm mã hoặc tên môn..." />
      </div>

      <div class="course-master-detail">
        <div class="course-master-list">
          ${filtered.length === 0
            ? '<div class="muted" style="padding:16px;">Chưa có môn nào trong mục này. Hãy bấm <strong>⚡ Đồng bộ nhanh</strong> hoặc chuyển sang tab <em>Toàn bộ CTĐT</em>.</div>'
            : filtered.map((c) => `
                <button type="button" class="course-list-item${activeCourse && activeCourse.code === c.code ? ' active' : ''}" data-code="${esc(c.code)}">
                  <div class="course-list-item-top">
                    <span class="course-code-badge">${esc(c.code)}</span>
                    ${statusBadge(c)}
                  </div>
                  <div class="course-list-item-name">${esc(c.name)}</div>
                  <div class="muted" style="font-size:11px;">${c.credits} TC · ${esc(c.semester)}${summaries[c.code] ? ' · ✨ Đã có tóm tắt AI' : ''}</div>
                </button>`).join('')}
        </div>

        <div class="course-detail-pane">
          ${activeCourse ? `
            <div class="course-detail-head">
              <div>
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                  <span class="course-code-badge">${esc(activeCourse.code)}</span>
                  ${statusBadge(activeCourse)}
                  ${!activeCourse.inCatalog ? '<span class="planner-pill">Môn ngoài khung CTĐT</span>' : ''}
                </div>
                <h2 style="margin:0;font-size:18px;">${esc(activeCourse.name)}</h2>
                <div class="muted" style="margin-top:4px;">${activeCourse.credits} tín chỉ · ${esc(activeCourse.semester)}${activeCourse.prerequisites.length ? ` · Điều kiện: ${activeCourse.prerequisites.map((p) => `${p.code} (${p.type})`).join(', ')}` : ''}</div>
              </div>
              <div class="planner-btn-row">
                <select class="split-select" id="detail-course-status" data-code="${esc(activeCourse.code)}">
                  <option value="not_started" ${activeCourse.status === 'not_started' ? 'selected' : ''}>Chưa học</option>
                  <option value="in_progress" ${activeCourse.status === 'in_progress' ? 'selected' : ''}>Đang học</option>
                  <option value="completed" ${activeCourse.status === 'completed' ? 'selected' : ''}>Đã qua${activeCourse.grade10 != null ? ` (${activeCourse.grade10})` : ''}</option>
                  <option value="failed" ${activeCourse.status === 'failed' ? 'selected' : ''}>Chưa đạt / Học lại</option>
                </select>
                <button type="button" class="primary-btn small-btn" id="btn-detail-sum-course" data-code="${esc(activeCourse.code)}">✨ ${activeSum ? 'Cập nhật tóm tắt AI' : 'Tóm tắt môn bằng AI'}</button>
              </div>
            </div>

            ${activeDeadlines.length > 0 ? `
              <div class="course-detail-section">
                <h4>⏰ Deadline sắp tới trên BK-LMS</h4>
                <div class="planner-list">
                  ${activeDeadlines.map((d) => `
                    <div class="planner-list-row">
                      <span>${esc(d.title)}</span>
                      <span class="planner-pill">${formatDateShort(d.dueAt)} · ${daysLeftLabel(d.dueAt)}</span>
                    </div>`).join('')}
                </div>
              </div>` : ''}

            ${activeCourse.lms && Array.isArray(activeCourse.lms.sections) && activeCourse.lms.sections.length > 0 ? `
              <div class="course-detail-section">
                <h4>📂 Nội dung thực tế từ BK-LMS (${activeCourse.lms.sections.length} tuần/chương)</h4>
                <div class="summary-tags">
                  ${activeCourse.lms.sections.slice(0, 10).map((sec) => `<span>${esc(sec.title)}</span>`).join('')}
                </div>
              </div>` : ''}

            <div class="course-detail-section">
              <h4>✨ Tóm tắt cốt lõi & Mẹo học tập (AI)</h4>
              ${activeSum ? `
                <div class="course-summary-rich">
                  ${activeSum.difficulty ? `<div class="muted" style="margin-bottom:6px;">Độ khó: <strong>${esc(activeSum.difficulty)}</strong></div>` : ''}
                  <p class="course-summary-overview">${esc(activeSum.overview || '')}</p>
                  ${Array.isArray(activeSum.keyTopics) && activeSum.keyTopics.length ? `
                    <div style="margin-top:10px;">
                      <div class="muted" style="margin-bottom:6px;">Chủ đề trọng tâm:</div>
                      <div class="summary-tags">${activeSum.keyTopics.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
                    </div>` : ''}
                  ${Array.isArray(activeSum.studyTips) && activeSum.studyTips.length ? `
                    <div style="margin-top:12px;">
                      <div class="muted" style="margin-bottom:6px;">💡 Mẹo học & ôn thi:</div>
                      <ul class="planner-insights-list">${activeSum.studyTips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
                    </div>` : ''}
                </div>` : '<p class="muted">Chưa có tóm tắt AI cho môn này. Bấm nút <strong>✨ Tóm tắt môn bằng AI</strong> ở góc trên để tạo tóm tắt theo nội dung BK-LMS và đề cương môn học.</p>'}
            </div>
          ` : '<p class="muted">Chọn một môn học ở cột bên trái để xem chi tiết.</p>'}
        </div>
      </div>
    `;

    dom.content.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.courseFilter = btn.dataset.cfilter;
        renderCourses();
      });
    });

    const searchEl = document.getElementById('planner-course-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        ui.courseSearch = searchEl.value;
        renderCourses();
      });
    }

    dom.content.querySelectorAll('.course-list-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedCourseCode = btn.dataset.code;
        renderCourses();
      });
    });

    const statusSel = document.getElementById('detail-course-status');
    if (statusSel) {
      statusSel.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateCourse(statusSel.dataset.code, { status: statusSel.value });
        if (res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật trạng thái ${statusSel.dataset.code}`, 'success');
          renderCourses();
        }
      });
    }

    const sumBtn = document.getElementById('btn-detail-sum-course');
    if (sumBtn) {
      sumBtn.addEventListener('click', async () => {
        sumBtn.disabled = true;
        sumBtn.textContent = '✨ Đang tóm tắt...';
        const res = await window.mybk.plannerSummarizeCourse(sumBtn.dataset.code, []);
        if (res.ok) {
          ui.data = res.data;
          showToast(`Đã lưu tóm tắt AI cho ${sumBtn.dataset.code}!`, 'success');
          renderCourses();
        } else {
          sumBtn.disabled = false;
          sumBtn.textContent = '✨ Tóm tắt môn bằng AI';
          showToast(res.error || 'Không thể tóm tắt môn học.', 'error');
        }
      });
    }
  }

  // --- TAB 3: LỘ TRÌNH CÁ NHÂN HÓA (14–18 TC/KỲ + KÉO THẢ + CHUYỂN KỲ NHANH) ---
  function renderRoadmap() {
    const { state, curriculum, progress, personalizedPlan } = ui.data;
    const roadmap = state.roadmap;
    const lp = state.learningProfile || {};
    const rules = state.customRoadmapRules || {};
    const tracksRaw = curriculum.tracks || [];
    const trackList = Array.isArray(tracksRaw)
      ? tracksRaw
      : Object.entries(tracksRaw).map(([id, v]) => ({ id, ...(v || {}) }));
    const activeTrackId = (roadmap && roadmap.track) || (personalizedPlan && personalizedPlan.track) || 'balanced';
    const bottlenecks = progress.bottleneckCourses || [];
    const plan = personalizedPlan || { semesters: [], warnings: [], pinWarnings: [] };
    const semLabels = (plan.semesters || []).map((s) => s.semester);

    dom.content.innerHTML = `
      <div class="planner-card">
        <div class="planner-card-head">
          <h3>⚙️ Hồ sơ phong cách học của tôi</h3>
          <div class="planner-btn-row">
            <button type="button" id="btn-save-learning-profile" class="secondary-btn small-btn">💾 Lưu & Tối ưu ngay</button>
            <button type="button" id="btn-gen-roadmap" class="primary-btn small-btn">✨ AI Phân tích & Tinh chỉnh</button>
          </div>
        </div>
        <div class="learning-profile-grid">
          <label class="lp-field">
            <span>Định hướng TKVM</span>
            <select id="roadmap-track" class="split-select">
              ${trackList.map((t) => `<option value="${esc(t.id)}" ${activeTrackId === t.id ? 'selected' : ''}>${esc(t.label || t.id)}</option>`).join('')}
            </select>
          </label>
          <label class="lp-field">
            <span>Chiến lược Đại cương / Chính trị</span>
            <select id="lp-gened-strategy" class="split-select">
              <option value="flexible" ${lp.genEdStrategy === 'flexible' ? 'selected' : ''}>Linh hoạt tự chọn</option>
              <option value="defer" ${lp.genEdStrategy === 'defer' ? 'selected' : ''}>Đẩy về các kỳ cuối</option>
              <option value="spread" ${lp.genEdStrategy === 'spread' ? 'selected' : ''}>Rải đều (tối đa 2 môn/kỳ)</option>
              <option value="early" ${lp.genEdStrategy === 'early' ? 'selected' : ''}>Học sớm cho xong</option>
            </select>
          </label>
          <label class="lp-field">
            <span>Mục tiêu tốt nghiệp</span>
            <select id="lp-grad-goal" class="split-select">
              <option value="standard" ${lp.graduationGoal === 'standard' ? 'selected' : ''}>Đúng hạn (4 năm)</option>
              <option value="early" ${lp.graduationGoal === 'early' ? 'selected' : ''}>Ra trường sớm (3.5 năm)</option>
              <option value="high_gpa" ${lp.graduationGoal === 'high_gpa' ? 'selected' : ''}>Ưu tiên giữ GPA cao</option>
            </select>
          </label>
          <label class="lp-field">
            <span>TC mục tiêu / kỳ chính</span>
            <input type="number" id="roadmap-credits" class="planner-num-input" min="10" max="24" value="${lp.targetCreditsMainTerm || 16}" />
          </label>
          <label class="lp-field">
            <span>Tối đa môn nặng / kỳ</span>
            <input type="number" id="lp-max-heavy" class="planner-num-input" min="1" max="5" value="${lp.maxHeavyPerTerm || 2}" />
          </label>
          <label class="lp-field lp-checkbox-field">
            <span>Học kỳ Hè (HK3)</span>
            <div class="planner-btn-row">
              <input type="checkbox" id="lp-enable-summer" ${lp.enableSummerTerm ? 'checked' : ''} />
              <input type="number" id="lp-summer-credits" class="planner-num-input" min="2" max="12" value="${lp.targetCreditsSummer || 6}" title="Số TC mục tiêu kỳ Hè" style="width:68px;" />
              <span class="muted">TC</span>
            </div>
          </label>
        </div>
        <input type="text" id="roadmap-goal" class="planner-text-input" style="margin-top:8px;width:100%;" value="${esc(lp.customNotes || '')}" placeholder="Ghi chú riêng cho AI (VD: Muốn rải đại cương sang kỳ Hè, ưu tiên môn RTL trước năm 3...)" />
        ${bottlenecks.length ? `<div class="planner-warn-banner">⚠️ Môn nút cổ chai cần chú ý để không trễ Đồ án/Tốt nghiệp: <strong>${bottlenecks.slice(0, 6).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</strong></div>` : ''}
        ${(plan.warnings || []).length ? `<div class="planner-warn-banner">${plan.warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
      </div>

      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🗺️ Lộ trình tối ưu (${(plan.semesters || []).length} kỳ · ${(plan.semesters || []).reduce((s, x) => s + (x.totalCredits || 0), 0)} TC còn lại)</h3>
          <span class="muted">Kéo-thả thẻ môn giữa các cột học kỳ hoặc bấm vào môn để chuyển kỳ nhanh</span>
        </div>

        ${ui.movingCourseCode ? `
          <div class="roadmap-quick-move-bar">
            <span>📌 Chuyển môn <strong>${esc(ui.movingCourseCode)}</strong> sang kỳ:</span>
            <select id="quick-move-sem-sel" class="split-select">
              ${semLabels.map((lbl) => `<option value="${esc(lbl)}">${esc(lbl)}</option>`).join('')}
            </select>
            <button type="button" id="btn-confirm-quick-move" class="primary-btn small-btn">Chuyển & Ghim</button>
            <button type="button" id="btn-unpin-quick-move" class="secondary-btn small-btn">🔓 Bỏ ghim</button>
            <button type="button" id="btn-cancel-quick-move" class="ghost-btn small-btn">Đóng</button>
          </div>` : ''}

        <div class="roadmap-sem-grid">
          ${(plan.semesters || []).map((sem) => `
            <div class="roadmap-sem-card ${sem.isSummer ? 'summer' : ''}" data-drop-sem="${esc(sem.semester)}">
              <div class="roadmap-sem-head">
                <strong>${sem.isSummer ? '☀️ ' : ''}${esc(sem.semester)}</strong>
                <span class="planner-pill">${sem.totalCredits || 0} TC · ${(sem.courseDetails || []).length} môn</span>
              </div>
              <div class="roadmap-course-list">
                ${(sem.courseDetails || []).map((c) => `
                  <button type="button" draggable="true" class="roadmap-course-chip btn-pin-course ${c.pinned ? 'pinned' : ''} ${c.isRetake ? 'retake-active' : ''} ${c.isCustom ? 'custom-course' : ''}" data-code="${esc(c.code)}" data-sem="${esc(sem.semester)}" title="${esc(c.name)} (${c.credits} TC) — Kéo sang kỳ khác hoặc bấm để chuyển kỳ">
                    <span class="chip-code">${c.pinned ? '📌 ' : ''}${c.isRetake ? '🔄 ' : ''}${c.isCustom ? '✨ ' : ''}${esc(c.code)}</span>
                    <span class="chip-name">${esc(c.name)}</span>
                    <span class="chip-tc">${c.credits}TC</span>
                  </button>`).join('')}
              </div>
              ${sem.notes ? `<p class="muted" style="margin-top:8px;font-size:11px;">${esc(sem.notes)}</p>` : ''}
            </div>`).join('')}
        </div>
      </div>

      <div class="planner-card">
        <div class="planner-card-head">
          <h3>➕ Thêm môn ngoài khung / Tự chọn tự do</h3>
        </div>
        <div class="planner-manual-row">
          <input type="text" id="custom-course-code" class="planner-text-input" style="max-width:130px;" placeholder="Mã môn (VD: CO2003)" />
          <input type="text" id="custom-course-name" class="planner-text-input" placeholder="Tên môn học..." />
          <input type="number" id="custom-course-tc" class="planner-num-input" min="0" max="10" value="3" style="width:68px;" title="Số tín chỉ" />
          <input type="text" id="custom-course-sem" class="planner-text-input" style="max-width:150px;" placeholder="Kỳ dự kiến (VD: HK263 (Hè))" />
          <button type="button" id="btn-add-custom-course" class="secondary-btn small-btn">➕ Thêm môn</button>
        </div>
        ${(rules.customCourses || []).length > 0 ? `
          <div class="summary-tags" style="margin-top:8px;">
            ${rules.customCourses.map((c) => `
              <span class="roadmap-course-chip custom-course">
                ✨ ${esc(c.code)} — ${esc(c.name)} (${c.credits} TC${c.targetSemester ? ` · ${esc(c.targetSemester)}` : ''})
                <button type="button" class="btn-del-custom-course" data-code="${esc(c.code)}" title="Xóa">✕</button>
              </span>`).join('')}
          </div>` : ''}
      </div>

      ${roadmap && Array.isArray(roadmap.semesters) && roadmap.semesters.length > 0 ? `
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>🤖 Nhận xét & Lộ trình đề xuất từ AI</h3>
          </div>
          ${roadmap.summary ? `<p style="margin-bottom:8px;">${esc(roadmap.summary)}</p>` : ''}
          ${Array.isArray(roadmap.styleAdvice) && roadmap.styleAdvice.length ? `<ul class="planner-insights-list">${roadmap.styleAdvice.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        </div>` : ''}
    `;

    const collectProfilePatch = () => ({
      targetCreditsMainTerm: Number(document.getElementById('roadmap-credits').value) || 16,
      enableSummerTerm: Boolean(document.getElementById('lp-enable-summer').checked),
      targetCreditsSummer: Number(document.getElementById('lp-summer-credits').value) || 6,
      genEdStrategy: document.getElementById('lp-gened-strategy').value,
      graduationGoal: document.getElementById('lp-grad-goal').value,
      maxHeavyPerTerm: Number(document.getElementById('lp-max-heavy').value) || 2,
      customNotes: document.getElementById('roadmap-goal').value.trim(),
    });

    const moveCourseToSemester = async (code, targetSem) => {
      const res = await window.mybk.plannerUpdateRoadmapRules({
        pinCourse: { code, semester: targetSem },
      });
      if (res && res.ok) {
        ui.data = res.data;
        ui.movingCourseCode = '';
        showToast(targetSem ? `Đã chuyển ${code} sang ${targetSem}!` : `Đã bỏ ghim ${code}.`, 'success');
        renderRoadmap();
      }
    };

    const saveLpBtn = document.getElementById('btn-save-learning-profile');
    if (saveLpBtn) {
      saveLpBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu hồ sơ học tập & tối ưu lại lộ trình ngay!', 'success');
          renderRoadmap();
        }
      });
    }

    const genBtn = document.getElementById('btn-gen-roadmap');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        genBtn.disabled = true;
        genBtn.textContent = '✨ AI đang phân tích...';
        await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        const res = await window.mybk.plannerGenerateRoadmap({
          track: document.getElementById('roadmap-track').value,
          targetCreditsPerTerm: Number(document.getElementById('roadmap-credits').value) || 16,
          goal: document.getElementById('roadmap-goal').value,
        });
        if (res.ok) {
          ui.data = res.data;
          showToast('AI đã phân tích & cập nhật lộ trình theo phong cách học của bạn!', 'success');
          renderRoadmap();
        } else {
          genBtn.disabled = false;
          genBtn.textContent = '✨ AI Phân tích & Tinh chỉnh';
          showToast(res.error || 'Không thể lập lộ trình AI.', 'error');
        }
      });
    }

    // Drag-and-Drop + Click-to-Quick-Move on course chips
    dom.content.querySelectorAll('.btn-pin-course').forEach((chip) => {
      chip.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', chip.dataset.code);
        chip.classList.add('dragging');
      });
      chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
      chip.addEventListener('click', () => {
        ui.movingCourseCode = chip.dataset.code;
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.roadmap-sem-card[data-drop-sem]').forEach((card) => {
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drop-hover');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drop-hover'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-hover');
        const code = e.dataTransfer.getData('text/plain');
        const targetSem = card.dataset.dropSem;
        if (code && targetSem) {
          moveCourseToSemester(code, targetSem);
        }
      });
    });

    const btnConfirmMove = document.getElementById('btn-confirm-quick-move');
    if (btnConfirmMove) {
      btnConfirmMove.addEventListener('click', () => {
        const sem = document.getElementById('quick-move-sem-sel').value;
        moveCourseToSemester(ui.movingCourseCode, sem);
      });
    }
    const btnUnpinMove = document.getElementById('btn-unpin-quick-move');
    if (btnUnpinMove) {
      btnUnpinMove.addEventListener('click', () => moveCourseToSemester(ui.movingCourseCode, ''));
    }
    const btnCancelMove = document.getElementById('btn-cancel-quick-move');
    if (btnCancelMove) {
      btnCancelMove.addEventListener('click', () => {
        ui.movingCourseCode = '';
        renderRoadmap();
      });
    }

    const addCustomBtn = document.getElementById('btn-add-custom-course');
    if (addCustomBtn) {
      addCustomBtn.addEventListener('click', async () => {
        const code = document.getElementById('custom-course-code').value.trim();
        const name = document.getElementById('custom-course-name').value.trim();
        const credits = Number(document.getElementById('custom-course-tc').value);
        const targetSemester = document.getElementById('custom-course-sem').value.trim();
        if (!code) {
          showToast('Vui lòng nhập mã môn học.', 'warning');
          return;
        }
        const res = await window.mybk.plannerAddCustomCourse({ code, name: name || code, credits, targetSemester });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã thêm môn ${code.toUpperCase()} vào lộ trình!`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể thêm môn.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-custom-course').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerRemoveCustomCourse(btn.dataset.code);
        if (res && res.ok) {
          ui.data = res.data;
          renderRoadmap();
        }
      });
    });
  }

  // --- TAB 4: XẾP LỊCH ĐKMH ---
  function renderTimetableGrid(slots) {
    const days = [2, 3, 4, 5, 6, 7];
    const dayLabels = { 2: 'Thứ 2', 3: 'Thứ 3', 4: 'Thứ 4', 5: 'Thứ 5', 6: 'Thứ 6', 7: 'Thứ 7' };
    return `
      <div class="tt-grid">
        <div class="tt-head">Tiết</div>
        ${days.map((d) => `<div class="tt-head">${dayLabels[d]}</div>`).join('')}
        ${Array.from({ length: 14 }, (_, i) => i + 1).map((p) => `
          <div class="tt-period">T${p}</div>
          ${days.map((d) => {
            const hit = (slots || []).find((s) => Number(s.day) === d && p >= Number(s.startPeriod) && p <= Number(s.endPeriod));
            if (!hit) return '<div class="tt-cell"></div>';
            if (p === Number(hit.startPeriod)) {
              return `<div class="tt-cell filled"><strong>${esc(hit.courseCode)}</strong><span>${esc(hit.group || '')} ${esc(hit.room || '')}</span></div>`;
            }
            return '<div class="tt-cell filled cont"></div>';
          }).join('')}
        `).join('')}
      </div>
    `;
  }

  function renderDkmh() {
    const { state } = ui.data;
    const sections = state.dkmhSections || [];
    const uniqueCodes = Array.from(new Set(sections.map((s) => s.courseCode).filter(Boolean)));
    if (ui.dkmhTargets.length === 0 && uniqueCodes.length > 0) {
      ui.dkmhTargets = uniqueCodes.slice(0, 6);
    }

    const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
    const activeOpt = opts[ui.dkmhActiveOptionIdx] || opts[0] || null;

    dom.content.innerHTML = `
      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🗓️ Bộ xếp Thời khóa biểu ĐKMH (${sections.length} nhóm lớp mở)</h3>
          <div class="planner-btn-row">
            <button type="button" class="secondary-btn small-btn" id="btn-sync-dkmh-quick">🔄 Đồng bộ ĐKMH</button>
            <button type="button" class="primary-btn small-btn" id="btn-build-dkmh">⚡ Xếp 2–3 phương án TKB</button>
          </div>
        </div>
        <div class="planner-pref-row">
          <label><input type="checkbox" id="pref-p1" ${ui.dkmhPrefs.avoidPeriod1 ? 'checked' : ''} /> Né tiết 1 (6h sáng)</label>
          <label><input type="checkbox" id="pref-sat" ${ui.dkmhPrefs.avoidSaturday ? 'checked' : ''} /> Né Thứ 7</label>
          <label><input type="checkbox" id="pref-compact" ${ui.dkmhPrefs.compactDays ? 'checked' : ''} /> Gom buổi trống ngày</label>
          <select id="pref-campus" class="split-select">
            <option value="ANY" ${ui.dkmhPrefs.preferredCampus === 'ANY' ? 'selected' : ''}>Cơ sở: Bất kỳ</option>
            <option value="CS1" ${ui.dkmhPrefs.preferredCampus === 'CS1' ? 'selected' : ''}>Ưu tiên CS1 (LTK)</option>
            <option value="CS2" ${ui.dkmhPrefs.preferredCampus === 'CS2' ? 'selected' : ''}>Ưu tiên CS2 (Dĩ An)</option>
          </select>
        </div>
        <input type="text" id="dkmh-target-input" class="planner-text-input" style="margin-top:8px;width:100%;" value="${esc(ui.dkmhTargets.join(', '))}" placeholder="Mã môn muốn xếp lịch (VD: EE3201, EE3203, EE3205) — để trống sẽ xếp từ dữ liệu ĐKMH đã đồng bộ" />
      </div>

      ${activeOpt ? `
        <div class="planner-card">
          <div class="planner-card-head">
            <div class="planner-btn-row">
              ${opts.map((o, idx) => `<button type="button" class="semester-pill${idx === ui.dkmhActiveOptionIdx ? ' active' : ''} btn-pick-opt" data-idx="${idx}">Phương án ${o.rank} (${o.totalCredits} TC · ${o.score}đ)</button>`).join('')}
            </div>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-copy-dkmh">📋 Copy mã lớp</button>
              <button type="button" class="secondary-btn small-btn" id="btn-highlight-dkmh">🎨 Highlight trên ĐKMH</button>
              <button type="button" class="secondary-btn small-btn" id="btn-ai-dkmh">✨ AI nhận xét</button>
            </div>
          </div>
          ${ui.dkmhAiAdvice ? `<div class="planner-warn-banner" style="margin-bottom:10px;">✨ <strong>AI cố vấn:</strong> ${esc(ui.dkmhAiAdvice.commentary || '')}</div>` : ''}
          ${renderTimetableGrid(activeOpt.slots)}
        </div>` : '<div class="planner-card"><p class="muted">Mở cổng ĐKMH (hoặc dán danh sách nhóm lớp ở tab Tổng quan), chọn sở thích rồi bấm <strong>⚡ Xếp 2–3 phương án TKB</strong>.</p></div>'}
    `;

    const syncBtn = document.getElementById('btn-sync-dkmh-quick');
    if (syncBtn) syncBtn.addEventListener('click', () => triggerSync('dkmh'));

    const buildBtn = document.getElementById('btn-build-dkmh');
    if (buildBtn) {
      buildBtn.addEventListener('click', async () => {
        ui.dkmhPrefs = {
          avoidPeriod1: document.getElementById('pref-p1').checked,
          avoidSaturday: document.getElementById('pref-sat').checked,
          compactDays: document.getElementById('pref-compact').checked,
          preferredCampus: document.getElementById('pref-campus').value,
        };
        const rawCodes = document.getElementById('dkmh-target-input').value;
        ui.dkmhTargets = rawCodes.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
        const res = await window.mybk.plannerBuildDkmhSchedules({
          targetCourses: ui.dkmhTargets,
          preferences: ui.dkmhPrefs,
          maxOptions: 3,
        });
        if (res.ok && res.result.options.length > 0) {
          ui.dkmhResult = res.result;
          ui.dkmhActiveOptionIdx = 0;
          ui.dkmhAiAdvice = null;
          showToast(`Đã tìm thấy ${res.result.options.length} phương án TKB không trùng lịch!`, 'success');
          renderDkmh();
        } else {
          showToast((res && res.error) || 'Chưa có đủ dữ liệu nhóm lớp mở để xếp lịch.', 'warning');
        }
      });
    }

    dom.content.querySelectorAll('.btn-pick-opt').forEach((b) => {
      b.addEventListener('click', () => {
        ui.dkmhActiveOptionIdx = Number(b.dataset.idx);
        renderDkmh();
      });
    });

    const copyBtn = document.getElementById('btn-copy-dkmh');
    if (copyBtn && activeOpt) {
      copyBtn.addEventListener('click', async () => {
        const text = activeOpt.courses.map((c) => `${c.courseCode} - ${c.group}`).join('\n');
        await navigator.clipboard.writeText(text);
        showToast('Đã copy danh sách mã môn & nhóm lớp!', 'success');
      });
    }

    const hlBtn = document.getElementById('btn-highlight-dkmh');
    if (hlBtn && activeOpt) {
      hlBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerHighlightDkmh(activeOpt.highlights || []);
        if (res.ok && res.applied > 0) {
          showToast('Đã tô sáng gợi ý trực tiếp trên bảng ĐKMH!', 'success');
        } else {
          showToast('Hãy mở cổng ĐKMH trước (hoặc dùng Split View) để thấy gợi ý tô sáng.', 'info');
        }
      });
    }

    const aiBtn = document.getElementById('btn-ai-dkmh');
    if (aiBtn && opts.length > 0) {
      aiBtn.addEventListener('click', async () => {
        aiBtn.disabled = true;
        aiBtn.textContent = '✨ Đang phân tích...';
        const res = await window.mybk.plannerAnalyzeDkmh({ options: opts, preferences: ui.dkmhPrefs });
        if (res.ok) {
          ui.dkmhAiAdvice = res.advice;
          renderDkmh();
        } else {
          aiBtn.disabled = false;
          aiBtn.textContent = '✨ AI nhận xét';
          showToast(res.error || 'Không thể phân tích AI.', 'error');
        }
      });
    }
  }

  // --- TAB 5: NHẮC NHỞ & ĐIỆN THOẠI ---
  function renderReminders() {
    const { state, telegram } = ui.data;
    const rs = state.reminderSettings || {};
    const qh = rs.quietHours || { enabled: true, start: '23:00', end: '06:30' };
    const ntfy = rs.ntfy || { enabled: false, serverUrl: 'https://ntfy.sh', topic: '' };
    const tg = rs.telegram || { enabled: false };
    const reminders = state.reminders || [];

    dom.content.innerHTML = `
      <div class="planner-two-col">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>📱 Thông báo về Điện thoại (ntfy.sh & Telegram)</h3>
            <button type="button" class="primary-btn small-btn" id="btn-test-mobile">🔔 Gửi thử</button>
          </div>

          <div class="planner-form-stack">
            <label><input type="checkbox" id="rem-quiet-en" ${qh.enabled !== false ? 'checked' : ''} /> Giờ yên tĩnh ban đêm (${esc(qh.start)}–${esc(qh.end)}, vẫn báo deadline gấp &lt;3h)</label>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-ntfy-en" ${ntfy.enabled ? 'checked' : ''} /> <strong>ntfy.sh</strong> (Nhanh — cài app ntfy trên Android/iOS)</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="text" id="rem-ntfy-topic" class="planner-text-input" value="${esc(ntfy.topic || '')}" placeholder="Tên kênh bí mật (VD: mybk-tkvm-2026)" />
                <button type="button" class="secondary-btn small-btn" id="btn-save-rem-settings">Lưu cấu hình</button>
              </div>
            </div>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-tg-en" ${tg.enabled ? 'checked' : ''} /> <strong>Telegram Bot</strong> (Mã hóa DPAPI · ${telegram && telegram.configured ? `Đã lưu Chat ${esc(telegram.chatId)}` : 'Chưa cài'})</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="password" id="rem-tg-token" class="planner-text-input" placeholder="Bot Token từ @BotFather" />
                <input type="text" id="rem-tg-chat" class="planner-text-input" value="${esc((telegram && telegram.chatId) || '')}" placeholder="Chat ID" />
                <button type="button" class="secondary-btn small-btn" id="btn-save-tg">Lưu Bot</button>
              </div>
            </div>
          </div>
        </div>

        <div class="planner-card">
          <div class="planner-card-head">
            <h3>🔔 Nhắc nhở cá nhân</h3>
          </div>
          <div class="planner-manual-row" style="margin-bottom:10px;">
            <input type="text" id="new-rem-title" class="planner-text-input" placeholder="Nội dung nhắc nhở..." />
            <input type="datetime-local" id="new-rem-time" class="split-select" />
            <button type="button" class="primary-btn small-btn" id="btn-add-rem">Thêm</button>
          </div>
          ${reminders.length === 0
            ? '<p class="muted">Chưa có nhắc nhở riêng. Các deadline BK-LMS (3 ngày / 24h / 3h), đợt ĐKMH và lịch thi được nhắc tự động.</p>'
            : `<div class="planner-list">${reminders.map((r) => `
                <div class="planner-list-row">
                  <div>
                    <strong>${esc(r.title)}</strong>
                    <div class="muted">${formatDateShort(r.remindAt)}</div>
                  </div>
                  <button type="button" class="danger-ghost-btn small-btn btn-del-rem" data-id="${esc(r.id)}">Xóa</button>
                </div>`).join('')}</div>`}
        </div>
      </div>
    `;

    const saveRemBtn = document.getElementById('btn-save-rem-settings');
    if (saveRemBtn) {
      saveRemBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateReminderSettings({
          quietHours: { enabled: document.getElementById('rem-quiet-en').checked, start: '23:00', end: '06:30' },
          ntfy: {
            enabled: document.getElementById('rem-ntfy-en').checked,
            serverUrl: 'https://ntfy.sh',
            topic: document.getElementById('rem-ntfy-topic').value.trim(),
          },
          telegram: { enabled: document.getElementById('rem-tg-en').checked },
        });
        if (res.ok) {
          ui.data = res.data;
          showToast('Đã lưu cài đặt nhắc nhở!', 'success');
        }
      });
    }

    const saveTgBtn = document.getElementById('btn-save-tg');
    if (saveTgBtn) {
      saveTgBtn.addEventListener('click', async () => {
        const botToken = document.getElementById('rem-tg-token').value.trim();
        const chatId = document.getElementById('rem-tg-chat').value.trim();
        const res = await window.mybk.plannerSaveTelegram({ botToken, chatId });
        if (res.ok) {
          await window.mybk.plannerUpdateReminderSettings({ telegram: { enabled: true } });
          ui.data = await window.mybk.plannerGetState();
          showToast('Đã mã hóa và lưu Telegram Bot thành công!', 'success');
          renderReminders();
        } else {
          showToast(res.error || 'Không thể lưu Telegram Bot.', 'error');
        }
      });
    }

    const testBtn = document.getElementById('btn-test-mobile');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        const res = await window.mybk.plannerTestMobilePush('both');
        testBtn.disabled = false;
        if (res && res.ok) {
          showToast('Đã gửi thông báo thử về điện thoại!', 'success');
        } else {
          showToast('Chưa gửi được — hãy kiểm tra lại ntfy topic hoặc Telegram Bot.', 'warning');
        }
      });
    }

    const addRemBtn = document.getElementById('btn-add-rem');
    if (addRemBtn) {
      addRemBtn.addEventListener('click', async () => {
        const title = document.getElementById('new-rem-title').value.trim();
        const remindAt = document.getElementById('new-rem-time').value;
        if (!title || !remindAt) {
          showToast('Nhập nội dung và thời gian nhắc nhở.', 'warning');
          return;
        }
        const res = await window.mybk.plannerUpsertReminder({ title, remindAt: new Date(remindAt).toISOString() });
        if (res.ok) {
          ui.data = res.data;
          showToast('Đã thêm nhắc nhở!', 'success');
          renderReminders();
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-rem').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerDeleteReminder(btn.dataset.id);
        if (res.ok) {
          ui.data = res.data;
          renderReminders();
        }
      });
    });
  }

  function updateSyncWindowButtons(visible, paused) {
    ui.syncWinVisible = Boolean(visible);
    ui.syncPaused = Boolean(paused);
    if (dom.btnToggleSyncWin) {
      dom.btnToggleSyncWin.textContent = ui.syncWinVisible ? '🙈 Ẩn cửa sổ đồng bộ' : '👁️ Xem cửa sổ đồng bộ';
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.classList.toggle('hidden', !ui.syncWinVisible);
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.textContent = ui.syncPaused ? '▶ Tiếp tục tự động' : '⏸ Tạm dừng';
    }
  }

  async function toggleSyncWindow(forceShow) {
    if (typeof window.mybk.plannerToggleSyncWindow !== 'function') return;
    const res = await window.mybk.plannerToggleSyncWindow(forceShow);
    if (res && res.ok) {
      updateSyncWindowButtons(res.visible, ui.syncPaused);
      if (res.visible) {
        showToast('Đã mở cửa sổ đồng bộ — bạn có thể bấm tới trang TKB/Bảng điểm rồi nhấn "📥 Đọc trang đang mở"!', 'info');
      }
    }
  }

  async function captureCurrentSyncPage() {
    if (typeof window.mybk.plannerCaptureSyncPage !== 'function') return;
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đọc trang đang mở...';
    const res = await window.mybk.plannerCaptureSyncPage();
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đã đọc lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(res.message || 'Đã đọc dữ liệu từ trang đang mở!', res.extractedCount > 0 ? 'success' : 'warning');
    } else {
      showToast((res && res.error) || 'Không thể đọc trang đang mở.', 'error');
    }
  }

  function renderSyncProgress(p) {
    if (!dom.syncProgress || !p) return;
    dom.syncProgress.classList.toggle('hidden', !p.running);
    if (p.windowVisible !== undefined || p.paused !== undefined) {
      updateSyncWindowButtons(
        p.windowVisible !== undefined ? p.windowVisible : ui.syncWinVisible,
        p.paused !== undefined ? p.paused : ui.syncPaused
      );
    }
    if (dom.syncProgressLabel && p.stepLabel) dom.syncProgressLabel.textContent = p.stepLabel;
    if (dom.syncProgressPct && p.percent !== undefined) dom.syncProgressPct.textContent = `${p.percent || 0}%`;
    if (dom.syncProgressBar && p.percent !== undefined) dom.syncProgressBar.style.width = `${p.percent || 0}%`;
    if (dom.syncPortalPills && p.portalStatus) {
      const labels = { stinfo: 'Thông tin SV', lms: 'BK-LMS', dkmh: 'ĐKMH', analysis: 'Phân tích' };
      const icons = { pending: '⏳', running: '🔄', done: '✅', empty: 'ℹ️', error: '⚠️' };
      dom.syncPortalPills.innerHTML = Object.entries(p.portalStatus)
        .map(([k, st]) => `<span class="planner-pill">${icons[st] || '•'} ${labels[k] || k}</span>`)
        .join('');
    }
    if (dom.btnSyncAll) dom.btnSyncAll.disabled = Boolean(p.running);
    if (dom.btnSyncDeep) dom.btnSyncDeep.disabled = Boolean(p.running);
  }

  async function triggerSyncAll(mode = 'quick') {
    if (dom.syncBadge) dom.syncBadge.textContent = mode === 'deep' ? 'Đang quét sâu + AI...' : 'Đang đồng bộ nhanh...';
    const res = await window.mybk.plannerSyncAll({ mode });
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(
        mode === 'deep'
          ? 'Đã đồng bộ sâu toàn bộ MyBK & cập nhật phân tích phong cách học!'
          : 'Đã đồng bộ nhanh StInfo, BK-LMS & ĐKMH thành công!',
        'success'
      );
    } else if (res && res.cancelled) {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đã hủy đồng bộ';
      showToast('Đã hủy tiến trình đồng bộ.', 'info');
    } else {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đồng bộ chưa hoàn tất';
      showToast((res && res.error) || 'Không thể đồng bộ toàn bộ.', 'error');
    }
  }

  async function triggerSync(portalId = 'all') {
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đồng bộ...';
    const res = await window.mybk.plannerSyncPortal(portalId);
    if (res && res.ok) {
      ui.data = res.data;
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã đồng bộ dữ liệu từ cổng MyBK!', 'success');
      render();
    }
  }

  function bindEvents() {
    if (dom.tabBar) {
      dom.tabBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.planner-tab-btn');
        if (!btn) return;
        ui.activeTab = btn.dataset.tab;
        render();
      });
    }
    if (dom.btnSyncAll) {
      dom.btnSyncAll.addEventListener('click', () => triggerSyncAll('quick'));
    }
    if (dom.btnSyncDeep) {
      dom.btnSyncDeep.addEventListener('click', () => triggerSyncAll('deep'));
    }
    if (dom.btnToggleSyncWin) {
      dom.btnToggleSyncWin.addEventListener('click', () => toggleSyncWindow());
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnCaptureSyncInline) {
      dom.btnCaptureSyncInline.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.addEventListener('click', async () => {
        if (typeof window.mybk.plannerSetSyncPaused !== 'function') return;
        const res = await window.mybk.plannerSetSyncPaused(!ui.syncPaused);
        if (res && res.ok) {
          updateSyncWindowButtons(ui.syncWinVisible, res.paused);
        }
      });
    }
    if (dom.btnCancelSync) {
      dom.btnCancelSync.addEventListener('click', () => {
        window.mybk.plannerCancelSync();
      });
    }
    if (dom.btnAiExtract) {
      dom.btnAiExtract.addEventListener('click', async () => {
        dom.btnAiExtract.disabled = true;
        const res = await window.mybk.plannerAiExtractCurrentPage();
        dom.btnAiExtract.disabled = false;
        if (res.ok) {
          ui.data = res.data;
          showToast('AI đã đọc xong dữ liệu từ trang MyBK hiện tại!', 'success');
          render();
        } else {
          showToast(res.error || 'AI không thể đọc trang hiện tại.', 'error');
        }
      });
    }
    if (dom.btnExportIcs) {
      dom.btnExportIcs.addEventListener('click', async () => {
        const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
        const activeOpt = opts[ui.dkmhActiveOptionIdx];
        const res = await window.mybk.plannerExportIcs({
          timetable: activeOpt ? activeOpt.slots : undefined,
        });
        if (res && res.ok) {
          showToast('Đã xuất lịch sang file .ics (Google / Apple Calendar)!', 'success');
        }
      });
    }

    window.mybk.onPlannerUpdated((payload) => {
      ui.data = payload;
      if (dom.root && !dom.root.classList.contains('hidden')) {
        render();
      }
    });
    window.mybk.onPlannerSyncStatus((st) => {
      if (!dom.syncBadge || !st) return;
      if (st.state === 'syncing') dom.syncBadge.textContent = `Đang đọc ${st.portalId}...`;
      else if (st.state === 'done') dom.syncBadge.textContent = `Đã đồng bộ ${st.portalId}`;
    });
    if (typeof window.mybk.onPlannerSyncProgress === 'function') {
      window.mybk.onPlannerSyncProgress((p) => renderSyncProgress(p));
    }
  }

  function setVisible(visible) {
    if (!dom.root) return;
    dom.root.classList.toggle('hidden', !visible);
    if (visible) {
      refresh();
    }
  }

  bindEvents();

  return {
    refresh,
    setVisible,
  };
};
