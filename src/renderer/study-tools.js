/**
 * MyBK Desktop v3.0 Study Tools:
 * - Pomodoro Focus Timer (25/5 + gentle Web Audio chime)
 * - In-App Downloads Manager Popover
 * - Split View (Per-Subject Markdown/KaTeX Notes + Second MyBK Portal + Draggable Divider)
 * - Scientific Calculator & Exam Scratchpad
 * - Auto-Updater UI Pill
 */
window.createStudyTools = function createStudyTools({ showToast, getPortals }) {
  // --- 1. POMODORO FOCUS TIMER ---
  const pomo = {
    mode: 'focus', // 'focus' | 'break'
    focusSec: 25 * 60,
    breakSec: 5 * 60,
    remaining: 25 * 60,
    running: false,
    timer: null,
  };

  const dom = {
    btnPomo: document.getElementById('btn-pomo-toggle'),
    pomoLabel: document.getElementById('pomo-label'),
    btnPomoReset: document.getElementById('btn-pomo-reset'),

    btnDownloads: document.getElementById('btn-downloads'),
    downloadsDot: document.getElementById('downloads-dot'),
    downloadsPopover: document.getElementById('downloads-popover'),
    downloadsList: document.getElementById('downloads-list'),
    btnClearDownloads: document.getElementById('btn-clear-downloads'),
    btnCloseDownloads: document.getElementById('btn-close-downloads'),

    btnSplitToggle: document.getElementById('btn-split-toggle'),
    splitPane: document.getElementById('split-pane'),
    splitResizer: document.getElementById('split-resizer'),
    splitTypeSelect: document.getElementById('split-type-select'),
    splitPortalSelect: document.getElementById('split-portal-select'),
    splitSubjectSelect: document.getElementById('split-subject-select'),
    btnNoteModeToggle: document.getElementById('btn-note-mode-toggle'),
    btnCloseSplit: document.getElementById('btn-close-split'),
    notesEditorWrap: document.getElementById('notes-editor-wrap'),
    notesTextarea: document.getElementById('notes-textarea'),
    notesPreview: document.getElementById('notes-preview'),
    notesSavedStatus: document.getElementById('notes-saved-status'),

    btnUpdatePill: document.getElementById('btn-update-pill'),
    updatePillText: document.getElementById('update-pill-text'),
    btnCheckUpdates: document.getElementById('btn-check-updates'),

    calcPanel: document.getElementById('exam-calc-panel'),
    btnCloseCalc: document.getElementById('btn-close-calc'),
    calcInput: document.getElementById('calc-expr-input'),
    calcResult: document.getElementById('calc-result-out'),
    calcGrid: document.getElementById('calc-btn-grid'),
    scratchpadInput: document.getElementById('exam-scratchpad-input'),
  };

  function playGentleChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + i * 0.16;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.7);
      });
    } catch {
      // Ignore audio errors
    }
  }

  function formatMinSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function renderPomo() {
    if (dom.pomoLabel) {
      dom.pomoLabel.textContent = formatMinSec(pomo.remaining);
    }
    if (dom.btnPomo) {
      dom.btnPomo.classList.toggle('running', pomo.running);
      dom.btnPomo.classList.toggle('break-mode', pomo.mode === 'break');
      dom.btnPomo.title = pomo.mode === 'focus'
        ? 'Pomodoro Học (25p) — Bấm để chạy/dừng, chuột phải để đổi Nghỉ/Học'
        : 'Pomodoro Nghỉ (5p) — Bấm để chạy/dừng, chuột phải để đổi Học/Nghỉ';
    }
  }

  function stopPomoTimer() {
    if (pomo.timer) {
      clearInterval(pomo.timer);
      pomo.timer = null;
    }
    pomo.running = false;
  }

  function togglePomo() {
    if (pomo.running) {
      stopPomoTimer();
      renderPomo();
      return;
    }
    pomo.running = true;
    renderPomo();
    pomo.timer = setInterval(() => {
      pomo.remaining -= 1;
      if (pomo.remaining <= 0) {
        stopPomoTimer();
        playGentleChime();
        if (pomo.mode === 'focus') {
          pomo.mode = 'break';
          pomo.remaining = pomo.breakSec;
          showToast('Hết 25 phút tập trung! Nghỉ ngơi 5 phút nhé.', 'success');
        } else {
          pomo.mode = 'focus';
          pomo.remaining = pomo.focusSec;
          showToast('Hết giờ nghỉ — Sẵn sàng phiên tập trung mới!', 'info');
        }
      }
      renderPomo();
    }, 1000);
  }

  function switchPomoMode() {
    stopPomoTimer();
    pomo.mode = pomo.mode === 'focus' ? 'break' : 'focus';
    pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    renderPomo();
  }

  function resetPomo() {
    stopPomoTimer();
    pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    renderPomo();
  }

  // --- 2. DOWNLOADS MANAGER ---
  let downloadsItems = [];

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  function renderDownloads(list) {
    downloadsItems = Array.isArray(list) ? list : [];
    const hasActive = downloadsItems.some((d) => d.state === 'progressing');
    if (dom.downloadsDot) {
      dom.downloadsDot.classList.toggle('hidden', downloadsItems.length === 0);
      dom.downloadsDot.classList.toggle('active', hasActive);
    }
    if (!dom.downloadsList) return;
    if (downloadsItems.length === 0) {
      dom.downloadsList.innerHTML = '<div class="dl-empty">Chưa có file tải xuống nào</div>';
      return;
    }
    dom.downloadsList.innerHTML = '';
    for (const item of downloadsItems) {
      const pct = item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : 0;
      const row = document.createElement('div');
      row.className = 'dl-item';
      const metaText = item.state === 'progressing'
        ? `${pct}% · ${formatBytes(item.receivedBytes)}`
        : item.state === 'completed'
          ? `Hoàn tất · ${formatBytes(item.totalBytes || item.receivedBytes)}`
          : 'Đã hủy';
      row.innerHTML = `
        <div class="dl-info">
          <div class="dl-name" title="${item.filename}">${item.filename}</div>
          <div class="dl-meta">${metaText}</div>
          ${item.state === 'progressing' ? `<div class="dl-bar"><span style="width:${pct}%"></span></div>` : ''}
        </div>
        <div class="dl-actions">
          ${item.state === 'completed' ? '<button class="ghost-btn small-btn btn-dl-open">Mở</button><button class="ghost-btn small-btn btn-dl-folder" title="Mở thư mục">📂</button>' : ''}
        </div>
      `;
      const openBtn = row.querySelector('.btn-dl-open');
      if (openBtn) {
        openBtn.addEventListener('click', () => window.mybk.openDownload(item.savePath));
      }
      const folderBtn = row.querySelector('.btn-dl-folder');
      if (folderBtn) {
        folderBtn.addEventListener('click', () => window.mybk.showDownloadInFolder(item.savePath));
      }
      dom.downloadsList.appendChild(row);
    }
  }

  // --- 3. SPLIT VIEW & PER-SUBJECT NOTES ---
  const split = {
    active: false,
    type: 'notes', // 'notes' | 'portal'
    portalId: 'stinfo',
    ratio: 0.52,
    subjectId: 'GENERAL',
    previewMode: false,
    notesMap: {},
    saveTimer: null,
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderNotePreview() {
    if (!dom.notesPreview || !dom.notesTextarea) return;
    const raw = dom.notesTextarea.value || '';
    if (!raw.trim()) {
      dom.notesPreview.innerHTML = '<p class="muted">Chưa có nội dung ghi chú...</p>';
      return;
    }
    let html = escapeHtml(raw);
    html = html.replace(/```([a-zA-Z0-9_+#-]*)\n([\s\S]*?)```/g, (_m, _lang, code) => {
      return `<pre class="note-code-block"><code>${code.trimEnd()}</code></pre>`;
    });
    html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\n/g, '<br />');
    dom.notesPreview.innerHTML = html;

    if (typeof window.renderMathInElement === 'function') {
      try {
        window.renderMathInElement(dom.notesPreview, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
          ],
          throwOnError: false,
        });
      } catch {
        // Ignore KaTeX errors
      }
    }
  }

  function loadNoteForSubject(subjectId) {
    split.subjectId = subjectId || 'GENERAL';
    const entry = split.notesMap[split.subjectId];
    if (dom.notesTextarea) {
      dom.notesTextarea.value = entry ? entry.content : '';
    }
    if (split.previewMode) renderNotePreview();
    if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = entry ? 'Đã lưu' : '';
  }

  async function applySplitLayout() {
    if (dom.btnSplitToggle) dom.btnSplitToggle.classList.toggle('active', split.active);
    if (dom.splitPane) {
      dom.splitPane.classList.toggle('hidden', !split.active);
      dom.splitPane.style.width = `${Math.round((1 - split.ratio) * 100)}%`;
    }
    if (dom.splitResizer) {
      dom.splitResizer.classList.toggle('hidden', !split.active);
      dom.splitResizer.style.left = `${Math.round(split.ratio * 100)}%`;
    }
    const isNotes = split.type === 'notes';
    if (dom.splitTypeSelect) dom.splitTypeSelect.value = split.type;
    if (dom.splitPortalSelect) dom.splitPortalSelect.classList.toggle('hidden', isNotes);
    if (dom.splitSubjectSelect) dom.splitSubjectSelect.classList.toggle('hidden', !isNotes);
    if (dom.btnNoteModeToggle) dom.btnNoteModeToggle.classList.toggle('hidden', !isNotes);
    if (dom.notesEditorWrap) dom.notesEditorWrap.classList.toggle('hidden', !isNotes);

    await window.mybk.setSplitState({
      active: split.active,
      type: split.type,
      portalId: split.portalId,
      ratio: split.ratio,
    });
  }

  async function populateSplitSelectors() {
    if (dom.splitPortalSelect && typeof getPortals === 'function') {
      const portals = getPortals() || [];
      dom.splitPortalSelect.innerHTML = portals
        .map((p) => `<option value="${p.id}" ${p.id === split.portalId ? 'selected' : ''}>${p.name}</option>`)
        .join('');
    }
    if (dom.splitSubjectSelect) {
      try {
        const examState = await window.mybk.getExamState();
        const subjects = (examState && examState.subjects) || [];
        dom.splitSubjectSelect.innerHTML =
          '<option value="GENERAL">📌 Ghi chú chung</option>' +
          subjects
            .map((s) => `<option value="${s.id}">${s.code ? `${s.code} · ` : ''}${s.name}</option>`)
            .join('');
        dom.splitSubjectSelect.value = split.subjectId;
      } catch {
        // Ignore
      }
    }
  }

  // --- 4. SCIENTIFIC CALCULATOR & SCRATCHPAD ---
  function evaluateMathExpression(rawExpr) {
    const clean = String(rawExpr || '').trim();
    if (!clean) return '';
    // Allow only math digits, operators, parentheses, commas, and known Math identifiers
    if (/[^0-9a-zA-Z+\-*/%^().,\s]/.test(clean)) {
      throw new Error('Ký tự không hợp lệ');
    }
    const transformed = clean
      .replace(/\^/g, '**')
      .replace(/\bpi\b/gi, 'Math.PI')
      .replace(/\be\b/g, 'Math.E')
      .replace(/\bsqrt\b/gi, 'Math.sqrt')
      .replace(/\babs\b/gi, 'Math.abs')
      .replace(/\bln\b/gi, 'Math.log')
      .replace(/\blog\b/gi, 'Math.log10')
      .replace(/\bsin\b/gi, 'Math.sin')
      .replace(/\bcos\b/gi, 'Math.cos')
      .replace(/\btan\b/gi, 'Math.tan')
      .replace(/\basin\b/gi, 'Math.asin')
      .replace(/\bacos\b/gi, 'Math.acos')
      .replace(/\batan\b/gi, 'Math.atan')
      .replace(/\bexp\b/gi, 'Math.exp');

    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${transformed});`)();
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error('Không xác định');
    }
    return Number(val.toPrecision(10)).toString();
  }

  function runCalc() {
    if (!dom.calcInput || !dom.calcResult) return;
    try {
      const out = evaluateMathExpression(dom.calcInput.value);
      dom.calcResult.textContent = out ? `= ${out}` : '';
      dom.calcResult.classList.remove('error');
    } catch (err) {
      dom.calcResult.textContent = err.message || 'Lỗi cú pháp';
      dom.calcResult.classList.add('error');
    }
  }

  function toggleCalcPanel(force) {
    if (!dom.calcPanel) return;
    const show = typeof force === 'boolean' ? force : dom.calcPanel.classList.contains('hidden');
    dom.calcPanel.classList.toggle('hidden', !show);
    if (show && dom.calcInput) dom.calcInput.focus();
  }

  // --- 5. BIND EVENTS ---
  function bindEvents() {
    if (dom.btnPomo) {
      dom.btnPomo.addEventListener('click', togglePomo);
      dom.btnPomo.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        switchPomoMode();
      });
    }
    if (dom.btnPomoReset) {
      dom.btnPomoReset.addEventListener('click', resetPomo);
    }

    if (dom.btnDownloads) {
      dom.btnDownloads.addEventListener('click', async () => {
        const list = await window.mybk.getDownloads();
        renderDownloads(list);
        if (dom.downloadsPopover) {
          dom.downloadsPopover.classList.toggle('hidden');
        }
      });
    }
    if (dom.btnCloseDownloads && dom.downloadsPopover) {
      dom.btnCloseDownloads.addEventListener('click', () => dom.downloadsPopover.classList.add('hidden'));
    }
    if (dom.btnClearDownloads) {
      dom.btnClearDownloads.addEventListener('click', async () => {
        const list = await window.mybk.clearDownloads();
        renderDownloads(list);
      });
    }

    if (dom.btnSplitToggle) {
      dom.btnSplitToggle.addEventListener('click', async () => {
        split.active = !split.active;
        if (split.active) {
          await populateSplitSelectors();
          split.notesMap = await window.mybk.getNotes();
          loadNoteForSubject(split.subjectId);
        }
        await applySplitLayout();
      });
    }
    if (dom.btnCloseSplit) {
      dom.btnCloseSplit.addEventListener('click', async () => {
        split.active = false;
        await applySplitLayout();
      });
    }
    if (dom.splitTypeSelect) {
      dom.splitTypeSelect.addEventListener('change', async () => {
        split.type = dom.splitTypeSelect.value === 'portal' ? 'portal' : 'notes';
        await applySplitLayout();
      });
    }
    if (dom.splitPortalSelect) {
      dom.splitPortalSelect.addEventListener('change', async () => {
        split.portalId = dom.splitPortalSelect.value;
        await applySplitLayout();
      });
    }
    if (dom.splitSubjectSelect) {
      dom.splitSubjectSelect.addEventListener('change', () => {
        loadNoteForSubject(dom.splitSubjectSelect.value);
      });
    }
    if (dom.btnNoteModeToggle) {
      dom.btnNoteModeToggle.addEventListener('click', () => {
        split.previewMode = !split.previewMode;
        if (dom.notesTextarea) dom.notesTextarea.classList.toggle('hidden', split.previewMode);
        if (dom.notesPreview) dom.notesPreview.classList.toggle('hidden', !split.previewMode);
        dom.btnNoteModeToggle.textContent = split.previewMode ? '✏️ Viết' : '👁️ Xem';
        if (split.previewMode) renderNotePreview();
      });
    }
    if (dom.notesTextarea) {
      dom.notesTextarea.addEventListener('input', () => {
        if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = 'Đang lưu...';
        if (split.saveTimer) clearTimeout(split.saveTimer);
        split.saveTimer = setTimeout(async () => {
          const res = await window.mybk.saveNote(split.subjectId, dom.notesTextarea.value);
          if (res && res.ok) {
            split.notesMap = res.notes;
            if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = 'Đã lưu';
          }
        }, 450);
      });
    }

    // Draggable Split Resizer
    if (dom.splitResizer) {
      let dragging = false;
      dom.splitResizer.addEventListener('pointerdown', (e) => {
        dragging = true;
        dom.splitResizer.setPointerCapture(e.pointerId);
        dom.splitResizer.classList.add('dragging');
      });
      dom.splitResizer.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const host = document.getElementById('content-host');
        if (!host) return;
        const rect = host.getBoundingClientRect();
        const nextRatio = Math.min(0.7, Math.max(0.3, (e.clientX - rect.left) / Math.max(1, rect.width)));
        split.ratio = Math.round(nextRatio * 100) / 100;
        if (dom.splitPane) dom.splitPane.style.width = `${Math.round((1 - split.ratio) * 100)}%`;
        dom.splitResizer.style.left = `${Math.round(split.ratio * 100)}%`;
      });
      const finishResize = async () => {
        if (!dragging) return;
        dragging = false;
        dom.splitResizer.classList.remove('dragging');
        await applySplitLayout();
      };
      dom.splitResizer.addEventListener('pointerup', finishResize);
      dom.splitResizer.addEventListener('pointercancel', finishResize);
    }

    // Auto-Updater Controls
    if (dom.btnUpdatePill) {
      dom.btnUpdatePill.addEventListener('click', async () => {
        dom.btnUpdatePill.disabled = true;
        if (dom.updatePillText) dom.updatePillText.textContent = 'Đang tải...';
        const res = await window.mybk.downloadAndInstallUpdate();
        if (!res.ok) {
          dom.btnUpdatePill.disabled = false;
          if (dom.updatePillText) dom.updatePillText.textContent = 'Cập nhật';
          showToast(res.error || 'Không thể tải bản cập nhật.', 'error');
        }
      });
    }
    if (dom.btnCheckUpdates) {
      dom.btnCheckUpdates.addEventListener('click', async () => {
        dom.btnCheckUpdates.disabled = true;
        const res = await window.mybk.checkForUpdates();
        dom.btnCheckUpdates.disabled = false;
        if (!res.ok) {
          showToast(res.error || 'Không kiểm tra được cập nhật.', 'error');
        } else if (res.hasUpdate) {
          showToast(`Có bản mới v${res.latestVersion}! Bấm nút Cập nhật trên thanh tiêu đề.`, 'success');
        } else {
          showToast(`Bạn đang dùng bản mới nhất (v${res.currentVersion}).`, 'info');
        }
      });
    }

    // Calculator Controls
    if (dom.btnCloseCalc) {
      dom.btnCloseCalc.addEventListener('click', () => toggleCalcPanel(false));
    }
    if (dom.calcInput) {
      dom.calcInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runCalc();
        }
      });
    }
    if (dom.calcGrid) {
      dom.calcGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-calc]');
        if (!btn || !dom.calcInput) return;
        const val = btn.dataset.calc;
        if (val === 'C') {
          dom.calcInput.value = '';
          if (dom.calcResult) dom.calcResult.textContent = '';
        } else if (val === '=') {
          runCalc();
        } else if (val === 'BACK') {
          dom.calcInput.value = dom.calcInput.value.slice(0, -1);
        } else {
          dom.calcInput.value += val;
        }
        dom.calcInput.focus();
      });
    }

    // Main Process Event Subscriptions
    window.mybk.onDownloadsUpdated((list) => renderDownloads(list));
    window.mybk.onUpdateStatus((payload) => {
      if (!dom.btnUpdatePill || !payload) return;
      if (payload.state === 'available' && payload.info) {
        dom.btnUpdatePill.classList.remove('hidden');
        dom.btnUpdatePill.disabled = false;
        if (dom.updatePillText) dom.updatePillText.textContent = `Cập nhật v${payload.info.latestVersion}`;
      } else if (payload.state === 'downloading') {
        dom.btnUpdatePill.classList.remove('hidden');
        dom.btnUpdatePill.disabled = true;
        if (dom.updatePillText) dom.updatePillText.textContent = `Đang tải ${payload.percent || 0}%`;
      } else if (payload.state === 'ready') {
        if (dom.updatePillText) dom.updatePillText.textContent = 'Đang cài đặt...';
      } else if (payload.state === 'error') {
        dom.btnUpdatePill.disabled = false;
        if (dom.updatePillText) dom.updatePillText.textContent = 'Thử cập nhật lại';
      }
    });
  }

  function init(settings) {
    if (settings && settings.splitRatio) {
      split.ratio = settings.splitRatio;
    }
    if (settings && settings.pomodoro) {
      pomo.focusSec = (settings.pomodoro.focusMin || 25) * 60;
      pomo.breakSec = (settings.pomodoro.breakMin || 5) * 60;
      pomo.remaining = pomo.focusSec;
    }
    bindEvents();
    renderPomo();
  }

  return {
    init,
    toggleCalcPanel,
    closeSplit: async () => {
      if (split.active) {
        split.active = false;
        await applySplitLayout();
      }
    },
  };
};
