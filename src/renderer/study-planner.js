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
    btnAiExtract: document.getElementById('btn-planner-ai-extract'),
    btnExportIcs: document.getElementById('btn-planner-export-ics'),
  };

  const ui = {
    activeTab: 'overview',
    data: null,
    selectedSemester: 'HK1',
    courseSearch: '',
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
    return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function daysLeftLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMs = d.getTime() - Date.now();
    if (diffMs < 0) return 'Đã quá hạn';
    const hrs = Math.floor(diffMs / 3600000);
    if (hrs < 24) return `Còn ${hrs} giờ`;
    return `Còn ${Math.ceil(hrs / 24)} ngày`;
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
    const { state, progress } = ui.data;
    const pct = Math.min(100, Math.round(((progress.completedCredits || 0) / (progress.totalRequired || 132)) * 100));
    const deadlines = (state.deadlines || []).filter((d) => !d.completed).slice(0, 8);
    const timetable = state.timetable || [];
    const bottlenecks = progress.bottleneckCourses || [];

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
          <span class="stat-sub">Hệ 10: ${progress.gpa10 != null ? Number(progress.gpa10).toFixed(2) : '—'}</span>
        </div>
        <div class="planner-stat-card">
          <span class="stat-label">Deadline BK-LMS</span>
          <strong class="stat-val">${deadlines.length} sắp tới</strong>
          <span class="stat-sub">Nhắc tự động trước 3 ngày / 24h / 3h</span>
        </div>
        <div class="planner-stat-card">
          <span class="stat-label">Môn nút cổ chai</span>
          <strong class="stat-val">${bottlenecks.length} môn</strong>
          <span class="stat-sub">${bottlenecks.slice(0, 3).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ') || 'Chưa có cảnh báo'}</span>
        </div>
      </div>

      <div class="planner-two-col">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>⏰ Deadline BK-LMS & Đợt ĐKMH</h3>
            <button type="button" class="secondary-btn small-btn" id="btn-sync-lms-quick">🔄 Đồng bộ LMS</button>
          </div>
          ${deadlines.length === 0
            ? '<p class="muted">Chưa có deadline nào. Mở BK-LMS để app tự đọc hoặc bấm Đồng bộ.</p>'
            : `<div class="planner-list">${deadlines.map((d) => `
                <div class="planner-list-row">
                  <div>
                    <strong>${d.courseCode ? `[${esc(d.courseCode)}] ` : ''}${esc(d.title)}</strong>
                    <div class="muted">${formatDateShort(d.dueAt)}</div>
                  </div>
                  <span class="planner-pill">${daysLeftLabel(d.dueAt)}</span>
                </div>`).join('')}</div>`}
        </div>

        <div class="planner-card">
          <div class="planner-card-head">
            <h3>📅 Thời khóa biểu hiện tại (${timetable.length} buổi)</h3>
            <button type="button" class="secondary-btn small-btn" id="btn-sync-stinfo-quick">🔄 Đồng bộ StInfo</button>
          </div>
          ${timetable.length === 0
            ? '<p class="muted">Chưa có TKB. Mở mục Thông tin SV → Thời khóa biểu để tự đồng bộ.</p>'
            : `<div class="planner-list">${timetable.slice(0, 8).map((c) => `
                <div class="planner-list-row">
                  <div>
                    <strong>${esc(c.courseCode)} ${c.group ? `(${esc(c.group)})` : ''}</strong>
                    <div class="muted">${esc(c.courseName || '')}</div>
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

    const syncLms = document.getElementById('btn-sync-lms-quick');
    if (syncLms) syncLms.addEventListener('click', () => triggerSync('lms'));
    const syncSt = document.getElementById('btn-sync-stinfo-quick');
    if (syncSt) syncSt.addEventListener('click', () => triggerSync('stinfo'));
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

  // --- TAB 2: TÓM TẮT MÔN HỌC ---
  function renderCourses() {
    const { state, curriculum } = ui.data;
    const semPills = [...(curriculum.semesters || []), { id: 'ALL', label: 'Tất cả' }];
    const coursesMap = state.courses || {};
    const summaries = state.summaries || {};
    const q = ui.courseSearch.trim().toLowerCase();

    const filtered = (curriculum.courses || []).filter((c) => {
      if (ui.selectedSemester !== 'ALL' && c.semester !== ui.selectedSemester) return false;
      if (q && !`${c.code} ${c.name} ${c.nameEn || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    dom.content.innerHTML = `
      <div class="planner-filter-bar">
        <div class="semester-pills">
          ${semPills.map((s) => `<button type="button" class="semester-pill${ui.selectedSemester === s.id ? ' active' : ''}" data-sem="${s.id}">${esc(s.label)}</button>`).join('')}
        </div>
        <input type="search" id="planner-course-search" class="subject-search-input" value="${esc(ui.courseSearch)}" placeholder="Tìm mã hoặc tên môn..." />
      </div>

      <div class="planner-course-grid">
        ${filtered.map((c) => {
          const rec = coursesMap[c.code] || {};
          const st = rec.status || 'not_started';
          const sum = summaries[c.code];
          const prereqText = (c.prerequisites || []).map((p) => `${p.code}(${p.type})`).join(', ');
          return `
            <div class="planner-course-card">
              <div class="planner-course-top">
                <div>
                  <span class="course-code-badge">${esc(c.code)}</span>
                  <strong>${esc(c.name)}</strong>
                  <div class="muted">${c.credits} TC · ${esc(c.semester)}${prereqText ? ` · ĐK: ${esc(prereqText)}` : ''}</div>
                </div>
                <select class="split-select course-status-sel" data-code="${esc(c.code)}">
                  <option value="not_started" ${st === 'not_started' ? 'selected' : ''}>Chưa học</option>
                  <option value="in_progress" ${st === 'in_progress' ? 'selected' : ''}>Đang học</option>
                  <option value="completed" ${st === 'completed' ? 'selected' : ''}>Đã qua${rec.grade10 != null ? ` (${rec.grade10})` : ''}</option>
                </select>
              </div>
              ${sum ? `
                <div class="course-summary-box">
                  <p>${esc(sum.overview || '')}</p>
                  ${Array.isArray(sum.keyTopics) && sum.keyTopics.length ? `<div class="summary-tags">${sum.keyTopics.slice(0, 5).map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
                  ${Array.isArray(sum.studyTips) && sum.studyTips.length ? `<div class="muted">💡 ${esc(sum.studyTips[0])}</div>` : ''}
                </div>` : ''}
              <div class="planner-course-actions">
                <button type="button" class="secondary-btn small-btn btn-sum-course" data-code="${esc(c.code)}">✨ ${sum ? 'Cập nhật tóm tắt AI' : 'Tóm tắt AI'}</button>
              </div>
            </div>`;
        }).join('')}
      </div>
    `;

    dom.content.querySelectorAll('.semester-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedSemester = btn.dataset.sem;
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
    dom.content.querySelectorAll('.course-status-sel').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateCourse(sel.dataset.code, { status: sel.value });
        if (res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật trạng thái ${sel.dataset.code}`, 'info');
        }
      });
    });
    dom.content.querySelectorAll('.btn-sum-course').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = '✨ Đang tóm tắt...';
        const res = await window.mybk.plannerSummarizeCourse(btn.dataset.code, []);
        if (res.ok) {
          ui.data = res.data;
          showToast(`Đã lưu tóm tắt AI cho ${btn.dataset.code}!`, 'success');
          renderCourses();
        } else {
          btn.disabled = false;
          btn.textContent = '✨ Tóm tắt AI';
          showToast(res.error || 'Không thể tóm tắt môn học.', 'error');
        }
      });
    });
  }

  // --- TAB 3: LỘ TRÌNH 8 KỲ ---
  function renderRoadmap() {
    const { state, curriculum, progress } = ui.data;
    const roadmap = state.roadmap;
    const tracks = curriculum.tracks || {};
    const bottlenecks = progress.bottleneckCourses || [];

    dom.content.innerHTML = `
      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🗺️ Tạo Lộ trình học cá nhân (TKVM K2024 — 132 TC)</h3>
        </div>
        <div class="planner-manual-row">
          <select id="roadmap-track" class="split-select">
            ${Object.entries(tracks).map(([k, v]) => `<option value="${k}" ${roadmap && roadmap.track === k ? 'selected' : ''}>${esc(v.label || k)}</option>`).join('')}
          </select>
          <input type="number" id="roadmap-credits" class="planner-num-input" min="12" max="22" value="17" title="Tín chỉ mục tiêu mỗi kỳ" />
          <input type="text" id="roadmap-goal" class="planner-text-input" placeholder="Mục tiêu riêng (VD: Thực tập RTL năm 3, kéo GPA > 3.2...)" />
          <button type="button" id="btn-gen-roadmap" class="primary-btn small-btn">✨ AI Lập lộ trình</button>
        </div>
        ${bottlenecks.length ? `<div class="planner-warn-banner">⚠️ Môn nút cổ chai cần học sớm để không trễ Đồ án/Tốt nghiệp: <strong>${bottlenecks.slice(0, 6).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</strong></div>` : ''}
      </div>

      ${roadmap && Array.isArray(roadmap.semesters) && roadmap.semesters.length > 0 ? `
        <div class="planner-card">
          ${roadmap.summary ? `<p style="margin-bottom:10px;">${esc(roadmap.summary)}</p>` : ''}
          <div class="roadmap-sem-grid">
            ${roadmap.semesters.map((sem) => `
              <div class="roadmap-sem-card">
                <div class="roadmap-sem-head">
                  <strong>${esc(sem.semester)}</strong>
                  <span class="planner-pill">${sem.totalCredits || 0} TC</span>
                </div>
                <div class="summary-tags">
                  ${(sem.courses || []).map((code) => `<span>${esc(typeof code === 'string' ? code : code.code)}</span>`).join('')}
                </div>
                ${sem.notes ? `<p class="muted" style="margin-top:6px;">${esc(sem.notes)}</p>` : ''}
              </div>`).join('')}
          </div>
        </div>` : '<div class="planner-card"><p class="muted">Chọn định hướng và bấm <strong>✨ AI Lập lộ trình</strong> để tự động xây dựng lộ trình 8 kỳ theo bảng điểm của bạn.</p></div>'}
    `;

    const genBtn = document.getElementById('btn-gen-roadmap');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        genBtn.disabled = true;
        genBtn.textContent = '✨ Đang lập lộ trình...';
        const res = await window.mybk.plannerGenerateRoadmap({
          track: document.getElementById('roadmap-track').value,
          targetCreditsPerTerm: Number(document.getElementById('roadmap-credits').value) || 17,
          goal: document.getElementById('roadmap-goal').value,
        });
        if (res.ok) {
          ui.data = res.data;
          showToast('Đã lập xong lộ trình học cá nhân!', 'success');
          renderRoadmap();
        } else {
          genBtn.disabled = false;
          genBtn.textContent = '✨ AI Lập lộ trình';
          showToast(res.error || 'Không thể lập lộ trình.', 'error');
        }
      });
    }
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

  async function triggerSync(portalId = 'all') {
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đồng bộ...';
    const res = await window.mybk.plannerSyncPortal(portalId);
    if (res && res.ok) {
      ui.data = res.data;
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã đồng bộ dữ liệu từ các cổng MyBK đã mở!', 'success');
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
      dom.btnSyncAll.addEventListener('click', () => triggerSync('all'));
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
