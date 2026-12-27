/**
 * MyBK Desktop v5.0 Study Tools:
 * - Wall-clock Pomodoro Focus Timer (customizable Focus/Break + daily count + zero-leak Web Audio chime)
 * - In-App Downloads Manager Popover (XSS-safe + WebContentsView overlay awareness)
 * - Split View (Per-Subject Markdown/KaTeX Notes + Second MyBK Portal + rAF Draggable Divider)
 * - CSP-Safe Recursive-Descent Scientific Calculator & Exam Scratchpad
 * - Auto-Updater UI Pill
 */
window.evaluateMathExpression = function evaluateMathExpression(rawExpr) {
  const input = String(rawExpr || '').trim();
  if (!input) return '';

  const CONSTANTS = {
    pi: Math.PI,
    e: Math.E,
  };

  const FUNCTIONS = {
    sqrt: (a) => Math.sqrt(a),
    abs: (a) => Math.abs(a),
    ln: (a) => Math.log(a),
    log: (a) => Math.log10(a),
    sin: (a) => Math.sin(a),
    cos: (a) => Math.cos(a),
    tan: (a) => Math.tan(a),
    asin: (a) => Math.asin(a),
    acos: (a) => Math.acos(a),
    atan: (a) => Math.atan(a),
    exp: (a) => Math.exp(a),
    floor: (a) => Math.floor(a),
    ceil: (a) => Math.ceil(a),
    round: (a) => Math.round(a),
    pow: (a, b) => Math.pow(a, b),
    min: (...args) => Math.min(...args),
    max: (...args) => Math.max(...args),
  };

  // Tokenize
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === '.' && !hasDot))) {
        if (input[i] === '.') hasDot = true;
        i += 1;
      }
      // Scientific notation e.g. 1e-3 or 2.5E+4
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        const next = input[i + 1];
        const next2 = input[i + 2];
        if (/[0-9]/.test(next || '') || ((next === '+' || next === '-') && /[0-9]/.test(next2 || ''))) {
          i += 1;
          if (input[i] === '+' || input[i] === '-') i += 1;
          while (i < input.length && /[0-9]/.test(input[i])) i += 1;
        }
      }
      const numStr = input.slice(start, i);
      const num = Number(numStr);
      if (!Number.isFinite(num)) throw new Error('Số không hợp lệ');
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i += 1;
      tokens.push({ type: 'ident', value: input.slice(start, i).toLowerCase() });
      continue;
    }
    if (ch === '*' && input[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error('Ký tự không hợp lệ');
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/' || t.value === '%')) {
        const op = consume().value;
        const right = parsePower();
        if (op === '*') left *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Chia cho 0');
          left /= right;
        } else {
          if (right === 0) throw new Error('Chia cho 0');
          left %= right;
        }
      } else if (t && (t.type === '(' || t.type === 'ident')) {
        // Implicit multiplication: e.g. 2pi, 2(3+1)
        left *= parsePower();
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower() {
    let base = parseUnary();
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    const t = peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary();
      return t.value === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Thiếu toán hạng');

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === '(') {
      consume();
      const val = parseExpression();
      if (!peek() || peek().type !== ')') throw new Error('Thiếu dấu ngoặc đóng');
      consume();
      return val;
    }

    if (t.type === 'ident') {
      consume();
      const name = t.value;
      if (peek() && peek().type === '(') {
        const fn = FUNCTIONS[name];
        if (!fn) throw new Error(`Hàm không hỗ trợ: ${name}`);
        consume(); // '('
        const args = [];
        if (!peek() || peek().type !== ')') {
          args.push(parseExpression());
          while (peek() && peek().type === ',') {
            consume();
            args.push(parseExpression());
          }
        }
        if (!peek() || peek().type !== ')') throw new Error('Thiếu dấu ngoặc đóng');
        consume();
        if (args.length === 0) throw new Error(`Hàm ${name} cần tham số`);
        return fn(...args);
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return CONSTANTS[name];
      }
      throw new Error(`Biến không hợp lệ: ${name}`);
    }

    throw new Error('Lỗi cú pháp');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Lỗi cú pháp');
  }
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Không xác định');
  }
  const normalized = Object.is(result, -0) ? 0 : result;
  return Number(normalized.toPrecision(10)).toString();
};

window.createStudyTools = function createStudyTools({ showToast, getPortals, onOverlayChange }) {
  // --- 1. WALL-CLOCK POMODORO FOCUS TIMER ---
  const POMO_COUNT_PREFIX = 'mybk:pomo-count:';
  function getTodayKey() {
    const d = new Date();
    return `${POMO_COUNT_PREFIX}${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function loadTodaySessions() {
    try {
      return Math.max(0, Number(localStorage.getItem(getTodayKey())) || 0);
    } catch {
      return 0;
    }
  }
  function incrementTodaySessions() {
    const next = loadTodaySessions() + 1;
    try {
      localStorage.setItem(getTodayKey(), String(next));
    } catch {
      // Ignore storage errors
    }
    return next;
  }

  const pomo = {
    mode: 'focus', // 'focus' | 'break'
    focusSec: 25 * 60,
    breakSec: 5 * 60,
    remaining: 25 * 60,
    endAt: 0,
    running: false,
    timer: null,
    todayCount: loadTodaySessions(),
  };

  let chimeCtx = null;

  const dom = {
    btnPomo: document.getElementById('btn-pomo-toggle'),
    pomoLabel: document.getElementById('pomo-label'),
    btnPomoReset: document.getElementById('btn-pomo-reset'),
    pomoPopover: document.getElementById('pomo-popover'),
    pomoFocusInput: document.getElementById('pomo-focus-min'),
    pomoBreakInput: document.getElementById('pomo-break-min'),
    pomoTodayCount: document.getElementById('pomo-today-count'),
    btnPomoSwitchMode: document.getElementById('btn-pomo-switch-mode'),
    btnPomoSave: document.getElementById('btn-pomo-save'),
    btnClosePomo: document.getElementById('btn-close-pomo'),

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

  function notifyOverlayState() {
    const dlOpen = Boolean(dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden'));
    const pomoOpen = Boolean(dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden'));
    if (typeof onOverlayChange === 'function') {
      onOverlayChange(dlOpen || pomoOpen);
    } else if (window.mybk && typeof window.mybk.setModalOpen === 'function') {
      window.mybk.setModalOpen(dlOpen || pomoOpen);
    }
  }

  function setDownloadsOpen(open) {
    if (!dom.downloadsPopover) return;
    if (open && dom.pomoPopover) dom.pomoPopover.classList.add('hidden');
    dom.downloadsPopover.classList.toggle('hidden', !open);
    notifyOverlayState();
  }

  function setPomoPopoverOpen(open) {
    if (!dom.pomoPopover) return;
    if (open && dom.downloadsPopover) dom.downloadsPopover.classList.add('hidden');
    if (open) {
      if (dom.pomoFocusInput) dom.pomoFocusInput.value = String(Math.round(pomo.focusSec / 60));
      if (dom.pomoBreakInput) dom.pomoBreakInput.value = String(Math.round(pomo.breakSec / 60));
      if (dom.pomoTodayCount) dom.pomoTodayCount.textContent = String(pomo.todayCount);
      if (dom.btnPomoSwitchMode) {
        dom.btnPomoSwitchMode.textContent = pomo.mode === 'focus'
          ? '☕ Chuyển sang Nghỉ'
          : '🔥 Chuyển sang Học';
      }
    }
    dom.pomoPopover.classList.toggle('hidden', !open);
    notifyOverlayState();
  }

  function closePopovers() {
    let closed = false;
    if (dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden')) {
      dom.downloadsPopover.classList.add('hidden');
      closed = true;
    }
    if (dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden')) {
      dom.pomoPopover.classList.add('hidden');
      closed = true;
    }
    if (closed) notifyOverlayState();
    return closed;
  }

  function playGentleChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!chimeCtx || chimeCtx.state === 'closed') {
        chimeCtx = new AudioCtx();
      }
      if (chimeCtx.state === 'suspended') {
        chimeCtx.resume().catch(() => {});
      }
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      notes.forEach((freq, i) => {
        const osc = chimeCtx.createOscillator();
        const gain = chimeCtx.createGain();
        const t = chimeCtx.currentTime + i * 0.16;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(gain);
        gain.connect(chimeCtx.destination);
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
    const fMin = Math.round(pomo.focusSec / 60);
    const bMin = Math.round(pomo.breakSec / 60);
    if (dom.pomoLabel) {
      dom.pomoLabel.textContent = formatMinSec(pomo.remaining);
    }
    if (dom.btnPomo) {
      dom.btnPomo.classList.toggle('running', pomo.running);
      dom.btnPomo.classList.toggle('break-mode', pomo.mode === 'break');
      dom.btnPomo.title = pomo.mode === 'focus'
        ? `Pomodoro Học (${fMin}p · hôm nay ${pomo.todayCount} phiên) — Bấm chạy/dừng, chuột phải tuỳ chỉnh`
        : `Pomodoro Nghỉ (${bMin}p · hôm nay ${pomo.todayCount} phiên) — Bấm chạy/dừng, chuột phải tuỳ chỉnh`;
    }
  }

  function stopPomoTimer() {
    if (pomo.timer) {
      clearInterval(pomo.timer);
      pomo.timer = null;
    }
    if (pomo.running && pomo.endAt > 0) {
      pomo.remaining = Math.max(0, Math.ceil((pomo.endAt - Date.now()) / 1000));
    }
    pomo.running = false;
    pomo.endAt = 0;
  }

  function togglePomo() {
    if (pomo.running) {
      stopPomoTimer();
      renderPomo();
      return;
    }
    if (pomo.remaining <= 0) {
      pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    }
    pomo.running = true;
    pomo.endAt = Date.now() + pomo.remaining * 1000;
    renderPomo();
    pomo.timer = setInterval(() => {
      const left = Math.ceil((pomo.endAt - Date.now()) / 1000);
      pomo.remaining = Math.max(0, left);
      if (pomo.remaining <= 0) {
        stopPomoTimer();
        playGentleChime();
        const fMin = Math.round(pomo.focusSec / 60);
        const bMin = Math.round(pomo.breakSec / 60);
        if (pomo.mode === 'focus') {
          pomo.todayCount = incrementTodaySessions();
          pomo.mode = 'break';
          pomo.remaining = pomo.breakSec;
          showToast(`Hoàn thành phiên ${fMin}p (hôm nay: ${pomo.todayCount} phiên)! Nghỉ ngơi ${bMin}p nhé.`, 'success');
        } else {
          pomo.mode = 'focus';
          pomo.remaining = pomo.focusSec;
          showToast(`Hết ${bMin}p nghỉ — Sẵn sàng phiên tập trung ${fMin}p mới!`, 'info');
        }
      }
      renderPomo();
    }, 500);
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

  async function savePomoSettings(focusMin, breakMin) {
    const f = Math.min(120, Math.max(5, Math.round(Number(focusMin) || 25)));
    const b = Math.min(60, Math.max(1, Math.round(Number(breakMin) || 5)));
    pomo.focusSec = f * 60;
    pomo.breakSec = b * 60;
    if (!pomo.running) {
      pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    }
    renderPomo();
    if (window.mybk && typeof window.mybk.setPomodoro === 'function') {
      try {
        await window.mybk.setPomodoro({ focusMin: f, breakMin: b });
      } catch {
        // Non-fatal
      }
    }
    showToast(`Đã lưu Pomodoro ${f}p học / ${b}p nghỉ.`, 'success');
  }

  // --- 2. DOWNLOADS MANAGER ---
  let downloadsItems = [];

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
      const safeName = escapeHtml(item.filename || 'file');
      const row = document.createElement('div');
      row.className = 'dl-item';
      const metaText = item.state === 'progressing'
        ? `${pct}% · ${formatBytes(item.receivedBytes)}`
        : item.state === 'completed'
          ? `Hoàn tất · ${formatBytes(item.totalBytes || item.receivedBytes)}`
          : 'Đã hủy';
      row.innerHTML = `
        <div class="dl-info">
          <div class="dl-name" title="${safeName}">${safeName}</div>
          <div class="dl-meta">${metaText}</div>
          ${item.state === 'progressing' ? `<div class="dl-bar"><span style="width:${pct}%"></span></div>` : ''}
        </div>
        <div class="dl-actions">
          ${item.state === 'completed' ? '<button class="ghost-btn small-btn btn-dl-open">Mở</button><button class="ghost-btn small-btn btn-dl-folder" title="Mở thư mục">📂</button>' : ''}
        </div>
      `;
      const openBtn = row.querySelector('.btn-dl-open');
      if (openBtn) {
        openBtn.addEventListener('click', async () => {
          const res = await window.mybk.openDownload(item.savePath);
          if (res && !res.ok) showToast(res.error || 'Không thể mở file.', 'error');
        });
      }
      const folderBtn = row.querySelector('.btn-dl-folder');
      if (folderBtn) {
        folderBtn.addEventListener('click', async () => {
          const res = await window.mybk.showDownloadInFolder(item.savePath);
          if (res && !res.ok) showToast(res.error || 'Không tìm thấy file trong thư mục.', 'error');
        });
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
    dirty: false,
  };

  async function flushPendingNoteSave() {
    if (split.saveTimer) {
      clearTimeout(split.saveTimer);
      split.saveTimer = null;
    }
    if (!split.dirty || !dom.notesTextarea) return;
    split.dirty = false;
    const subj = split.subjectId;
    const text = dom.notesTextarea.value;
    try {
      const res = await window.mybk.saveNote(subj, text);
      if (res && res.ok) {
        split.notesMap = res.notes;
        if (dom.notesSavedStatus && split.subjectId === subj) {
          dom.notesSavedStatus.textContent = 'Đã lưu';
        }
      }
    } catch {
      // Ignore flush errors
    }
  }

  function renderNotePreview() {
    if (!dom.notesPreview || !dom.notesTextarea) return;
    const raw = dom.notesTextarea.value || '';
    if (!raw.trim()) {
      dom.notesPreview.innerHTML = '<p class="muted">Chưa có nội dung ghi chú...</p>';
      return;
    }

    // Stash fenced code blocks and multiline $$...$$ math blocks so \n inside them stays intact
    const stashed = [];
    const stash = (content) => {
      const idx = stashed.length;
      stashed.push(content);
      return `@@NOTE_STASH_${idx}@@`;
    };

    let html = escapeHtml(raw);
    html = html.replace(/```([a-zA-Z0-9_+#-]*)\n([\s\S]*?)```/g, (_m, _lang, code) =>
      stash(`<pre class="note-code-block"><code>${code.trimEnd()}</code></pre>`));
    html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => stash(m));
    html = html.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\n/g, '<br />');
    html = html.replace(/@@NOTE_STASH_(\d+)@@/g, (_m, idx) => stashed[Number(idx)] || '');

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
    split.dirty = false;
    const entry = split.notesMap[split.subjectId];
    if (dom.notesTextarea) {
      dom.notesTextarea.value = entry ? entry.content : '';
    }
    if (split.previewMode) renderNotePreview();
    if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = entry ? 'Đã lưu' : '';
  }

  function syncSplitCssVars() {
    const rightPct = Math.round((1 - split.ratio) * 100);
    document.body.classList.toggle('split-active', split.active);
    document.documentElement.style.setProperty('--split-pane-width', split.active ? `${rightPct}%` : '0px');
    if (dom.splitPane) {
      dom.splitPane.classList.toggle('hidden', !split.active);
      dom.splitPane.style.width = `${rightPct}%`;
    }
    if (dom.splitResizer) {
      dom.splitResizer.classList.toggle('hidden', !split.active);
      dom.splitResizer.style.left = `${Math.round(split.ratio * 100)}%`;
    }
  }

  async function applySplitLayout() {
    if (dom.btnSplitToggle) dom.btnSplitToggle.classList.toggle('active', split.active);
    syncSplitCssVars();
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

  async function toggleSplit(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !split.active;
    if (!next && split.active) {
      await flushPendingNoteSave();
    }
    split.active = next;
    if (split.active) {
      await populateSplitSelectors();
      split.notesMap = await window.mybk.getNotes();
      loadNoteForSubject(split.subjectId);
    }
    await applySplitLayout();
  }

  async function populateSplitSelectors() {
    if (dom.splitPortalSelect && typeof getPortals === 'function') {
      const portals = getPortals() || [];
      dom.splitPortalSelect.innerHTML = portals
        .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === split.portalId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
        .join('');
    }
    if (dom.splitSubjectSelect) {
      try {
        const examState = await window.mybk.getExamState();
        const subjects = (examState && examState.subjects) || [];
        dom.splitSubjectSelect.innerHTML =
          '<option value="GENERAL">📌 Ghi chú chung</option>' +
          subjects
            .map((s) => `<option value="${escapeHtml(s.id)}">${s.code ? `${escapeHtml(s.code)} · ` : ''}${escapeHtml(s.name)}</option>`)
            .join('');
        dom.splitSubjectSelect.value = split.subjectId;
      } catch {
        // Ignore
      }
    }
  }

  // --- 4. SCIENTIFIC CALCULATOR & SCRATCHPAD ---
  function runCalc() {
    if (!dom.calcInput || !dom.calcResult) return;
    try {
      const out = window.evaluateMathExpression(dom.calcInput.value);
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
        if (dom.pomoPopover) {
          const isHidden = dom.pomoPopover.classList.contains('hidden');
          setPomoPopoverOpen(isHidden);
        } else {
          switchPomoMode();
        }
      });
    }
    if (dom.btnPomoReset) {
      dom.btnPomoReset.addEventListener('click', resetPomo);
    }
    if (dom.btnClosePomo) {
      dom.btnClosePomo.addEventListener('click', () => setPomoPopoverOpen(false));
    }
    if (dom.btnPomoSwitchMode) {
      dom.btnPomoSwitchMode.addEventListener('click', () => {
        switchPomoMode();
        setPomoPopoverOpen(false);
      });
    }
    if (dom.btnPomoSave) {
      dom.btnPomoSave.addEventListener('click', async () => {
        await savePomoSettings(
          dom.pomoFocusInput ? dom.pomoFocusInput.value : 25,
          dom.pomoBreakInput ? dom.pomoBreakInput.value : 5
        );
        setPomoPopoverOpen(false);
      });
    }
    if (dom.pomoPopover) {
      dom.pomoPopover.addEventListener('click', async (e) => {
        const presetBtn = e.target.closest('button[data-pomo-preset]');
        if (!presetBtn) return;
        const [f, b] = String(presetBtn.dataset.pomoPreset || '25-5').split('-').map(Number);
        if (dom.pomoFocusInput) dom.pomoFocusInput.value = String(f);
        if (dom.pomoBreakInput) dom.pomoBreakInput.value = String(b);
        await savePomoSettings(f, b);
        setPomoPopoverOpen(false);
      });
    }

    if (dom.btnDownloads) {
      dom.btnDownloads.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isCurrentlyOpen = dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden');
        if (isCurrentlyOpen) {
          setDownloadsOpen(false);
          return;
        }
        const list = await window.mybk.getDownloads();
        renderDownloads(list);
        setDownloadsOpen(true);
      });
    }
    if (dom.btnCloseDownloads) {
      dom.btnCloseDownloads.addEventListener('click', () => setDownloadsOpen(false));
    }
    if (dom.btnClearDownloads) {
      dom.btnClearDownloads.addEventListener('click', async () => {
        const list = await window.mybk.clearDownloads();
        renderDownloads(list);
      });
    }

    // Close popovers when clicking outside
    document.addEventListener('pointerdown', (e) => {
      if (dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden')) {
        if (!dom.downloadsPopover.contains(e.target) && (!dom.btnDownloads || !dom.btnDownloads.contains(e.target))) {
          setDownloadsOpen(false);
        }
      }
      if (dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden')) {
        if (!dom.pomoPopover.contains(e.target) && (!dom.btnPomo || !dom.btnPomo.contains(e.target))) {
          setPomoPopoverOpen(false);
        }
      }
    });

    if (dom.btnSplitToggle) {
      dom.btnSplitToggle.addEventListener('click', () => toggleSplit());
    }
    if (dom.btnCloseSplit) {
      dom.btnCloseSplit.addEventListener('click', () => toggleSplit(false));
    }
    if (dom.splitTypeSelect) {
      dom.splitTypeSelect.addEventListener('change', async () => {
        if (split.type === 'notes') await flushPendingNoteSave();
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
      dom.splitSubjectSelect.addEventListener('change', async () => {
        await flushPendingNoteSave();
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
        split.dirty = true;
        if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = 'Đang lưu...';
        if (split.saveTimer) clearTimeout(split.saveTimer);
        split.saveTimer = setTimeout(() => {
          flushPendingNoteSave();
        }, 450);
      });
    }

    // Draggable Split Resizer (rAF-throttled)
    if (dom.splitResizer) {
      let dragging = false;
      let dragRaf = 0;
      let pendingRatio = split.ratio;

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
        pendingRatio = Math.round(nextRatio * 100) / 100;
        if (!dragRaf) {
          dragRaf = requestAnimationFrame(() => {
            dragRaf = 0;
            split.ratio = pendingRatio;
            syncSplitCssVars();
          });
        }
      });
      const finishResize = async () => {
        if (!dragging) return;
        dragging = false;
        if (dragRaf) {
          cancelAnimationFrame(dragRaf);
          dragRaf = 0;
          split.ratio = pendingRatio;
        }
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
    toggleSplit,
    togglePomo,
    resetPomo,
    closePopovers,
    closeSplit: async () => {
      if (split.active) {
        await toggleSplit(false);
      }
    },
  };
};
