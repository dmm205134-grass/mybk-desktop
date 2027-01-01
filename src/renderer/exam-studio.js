/**
 * Interactive "Thi thử AI" (Exam Studio) frontend controller.
 * Supports:
 * - Subject tabs (add / switch / delete / move exams between subjects)
 * - Multi-format exam upload (PDF, Word .docx, multiple images, text, or pasted text)
 * - Interactive mock exam runner with countdown timer, question navigator, and flagging
 * - AI auto-solve & grading with step-by-step KaTeX math explanations
 */

window.createExamStudio = function createExamStudio({ showToast, onToggleCalc }) {
  const studio = {
    semesters: [],
    subjects: [],
    exams: [],
    activeSemester: 'HK1',
    searchQuery: '',
    activeSubjectId: null,
    aiKey: { hasApiKey: false, maskedKey: '' },
    selectedFiles: [],
    activeExam: null,
    activeRunnerCategory: 'all', // 'all' | 'mcq' | 'written'
    userAnswers: {},
    flaggedIds: new Set(),
    timerInterval: null,
    remainingSeconds: 0,
    elapsedSeconds: 0,
    currentResultAttempt: null,
    busy: false,
  };

  const dom = {
    root: document.getElementById('exam-studio'),
    btnAiKeyToggle: document.getElementById('btn-ai-key-toggle'),
    aiKeyDot: document.getElementById('ai-key-dot'),
    aiKeyLabel: document.getElementById('ai-key-label'),
    aiKeyPanel: document.getElementById('ai-key-panel'),
    aiKeyForm: document.getElementById('ai-key-form'),
    inputAiKey: document.getElementById('input-ai-key'),
    btnOpenAiStudio: document.getElementById('btn-open-aistudio'),
    btnClearAiKey: document.getElementById('btn-clear-ai-key'),

    semesterPills: document.getElementById('semester-pills'),
    inputSubjectSearch: document.getElementById('input-subject-search'),
    subjectTabs: document.getElementById('subject-tabs'),
    addSubjectForm: document.getElementById('add-subject-form'),
    inputNewSubject: document.getElementById('input-new-subject'),

    libraryView: document.getElementById('exam-library-view'),
    uploadCard: document.getElementById('exam-upload-card'),
    selectUploadSubject: document.getElementById('select-upload-subject'),
    inputExamTitle: document.getElementById('input-exam-title'),
    btnPickFiles: document.getElementById('btn-pick-files'),
    selectedFilesList: document.getElementById('selected-files-list'),
    inputPastedExam: document.getElementById('input-pasted-exam'),
    btnCreateExam: document.getElementById('btn-create-exam'),
    uploadStatus: document.getElementById('upload-status'),
    examListHeading: document.getElementById('exam-list-heading'),
    examListCount: document.getElementById('exam-list-count'),
    btnReviewMistakes: document.getElementById('btn-review-mistakes'),
    examGrid: document.getElementById('exam-grid'),

    runnerView: document.getElementById('exam-runner-view'),
    runnerTitle: document.getElementById('runner-title'),
    runnerMeta: document.getElementById('runner-meta'),
    runnerCategoryTabs: document.getElementById('runner-category-tabs'),
    runnerTimer: document.getElementById('runner-timer'),
    btnToggleCalc: document.getElementById('btn-toggle-calc'),
    btnSubmitExam: document.getElementById('btn-submit-exam'),
    btnExitRunner: document.getElementById('btn-exit-runner'),
    questionsColumn: document.getElementById('questions-column'),
    questionNavGrid: document.getElementById('question-nav-grid'),

    resultView: document.getElementById('exam-result-view'),
    resultBanner: document.getElementById('result-banner'),
    btnRetakeExam: document.getElementById('btn-retake-exam'),
    btnSaveMistakesFlashcards: document.getElementById('btn-save-mistakes-flashcards'),
    btnExportPdf: document.getElementById('btn-export-pdf'),
    btnBackLibrary: document.getElementById('btn-back-library'),
    solutionsList: document.getElementById('solutions-list'),
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Offline fallback VS Code Dark+ tokenizer (C/C++/Verilog/Python/JS/Assembly)
   * when Highlight.js CDN is unavailable.
   */
  function fallbackHighlightVsCode(rawCode) {
    let html = escapeHtml(rawCode);
    const tokens = [];
    const stash = (cls, match) => {
      const idx = tokens.length;
      tokens.push(`<span class="vsc-${cls}">${match}</span>`);
      return `\u0000${idx}\u0000`;
    };

    // Single-pass comments & strings so "//" inside strings or quotes inside comments stay intact
    html = html.replace(
      /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|&quot;(?:\\.|[^&\n]|&(?!quot;))*?&quot;|'(?:\\.|[^'\\\n])*')/g,
      (m) => {
        const isStr = m.startsWith('&quot;') || m.startsWith("'");
        return stash(isStr ? 'string' : 'comment', m);
      }
    );

    // Control flow keywords (purple in VS Code Dark+)
    html = html.replace(
      /\b(return|if|else|for|while|do|switch|case|default|break|continue|goto|try|catch|throw|import|from|include|define|ifdef|endif|begin|end|always|assign)\b/g,
      (m) => stash('control', m)
    );

    // Types & storage keywords (blue/teal in VS Code Dark+)
    html = html.replace(
      /\b(void|int|char|float|double|long|short|unsigned|signed|bool|boolean|const|static|extern|struct|union|enum|typedef|sizeof|class|public|private|protected|virtual|auto|nullptr|NULL|true|false|def|lambda|wire|reg|logic|input|output|module|endmodule|parameter|localparam)\b/g,
      (m) => stash('keyword', m)
    );

    // Function calls (yellow in VS Code Dark+)
    html = html.replace(/\b([A-Za-z_][A-Za-z0-9_]*)(?=\s*\()/g, (m) => stash('func', m));

    // Numbers (light green in VS Code Dark+)
    html = html.replace(/\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g, (m) => stash('number', m));

    return html.replace(/\u0000(\d+)\u0000/g, (_m, i) => tokens[Number(i)]);
  }

  function highlightCodeVsCode(rawCode, lang) {
    const cleanLang = String(lang || '').trim().toLowerCase();
    if (window.hljs) {
      try {
        if (cleanLang && window.hljs.getLanguage(cleanLang)) {
          return window.hljs.highlight(rawCode, { language: cleanLang, ignoreIllegals: true }).value;
        }
        return window.hljs.highlightAuto(rawCode).value;
      } catch {
        // Fall through to offline highlighter
      }
    }
    return fallbackHighlightVsCode(rawCode);
  }

  function renderCodeBlock(rawCode, lang) {
    const trimmed = String(rawCode || '').replace(/^\n+|\n+$/g, '');
    const displayLang = (lang || 'code').toUpperCase();
    const lines = trimmed.split('\n');
    const lineNumsHtml = lines.map((_l, i) => `<span>${i + 1}</span>`).join('');
    const highlighted = highlightCodeVsCode(trimmed, lang);
    const encodedRaw = encodeURIComponent(trimmed);

    return `
      <div class="vscode-block" data-raw-code="${encodedRaw}">
        <div class="vscode-header">
          <div class="vscode-dots" aria-hidden="true">
            <span class="dot-red"></span>
            <span class="dot-yellow"></span>
            <span class="dot-green"></span>
          </div>
          <span class="vscode-lang">${escapeHtml(displayLang)}</span>
          <button type="button" class="vscode-copy-btn" title="Sao chép code">📋 Copy</button>
        </div>
        <div class="vscode-body">
          <div class="vscode-gutter" aria-hidden="true">${lineNumsHtml}</div>
          <pre class="vscode-pre"><code class="hljs">${highlighted}</code></pre>
        </div>
      </div>
    `;
  }

  function formatInlineSegment(segment) {
    const stashed = [];
    const stash = (raw) => {
      const idx = stashed.length;
      stashed.push(raw);
      return `\u0001${idx}\u0001`;
    };
    let html = escapeHtml(segment);

    // Protect multiline display math $$...$$ and \[...\] before turning \n into <br />
    html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => stash(m));
    html = html.replace(/\\\[([\s\S]*?)\\\]/g, (m) => stash(m));

    // Protect inline code `...`
    html = html.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code class="inline-code">${code}</code>`));

    // Bold **...**
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Line breaks
    html = html.replace(/\n/g, '<br />');

    return html.replace(/\u0001(\d+)\u0001/g, (_m, i) => stashed[Number(i)]);
  }

  function formatRichText(str) {
    const input = String(str || '');
    const fenceRegex = /```([a-zA-Z0-9_+#-]*)\s*\n?([\s\S]*?)```/g;
    let out = '';
    let lastIndex = 0;
    let match;

    while ((match = fenceRegex.exec(input)) !== null) {
      if (match.index > lastIndex) {
        out += formatInlineSegment(input.slice(lastIndex, match.index));
      }
      out += renderCodeBlock(match[2], match[1]);
      lastIndex = fenceRegex.lastIndex;
    }

    if (lastIndex < input.length) {
      out += formatInlineSegment(input.slice(lastIndex));
    }

    return out;
  }

  function renderMathIn(container) {
    if (typeof window.renderMathInElement !== 'function' || !container) return;
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true },
        ],
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
        ignoredClasses: ['vscode-block', 'inline-code'],
        throwOnError: false,
      });
    } catch {
      // Graceful fallback to raw text
    }
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function stopTimer() {
    if (studio.timerInterval) {
      clearInterval(studio.timerInterval);
      studio.timerInterval = null;
    }
  }

  function showSubView(viewName) {
    dom.root.classList.toggle('focus-mode', viewName !== 'library');
    dom.libraryView.classList.toggle('hidden', viewName !== 'library');
    dom.runnerView.classList.toggle('hidden', viewName !== 'runner');
    dom.resultView.classList.toggle('hidden', viewName !== 'result');
    if (viewName !== 'runner') stopTimer();
  }

  function updateAiKeyUI() {
    const ready = Boolean(studio.aiKey && studio.aiKey.hasApiKey);
    dom.aiKeyDot.classList.toggle('ready', ready);
    dom.aiKeyLabel.textContent = ready ? `AI Key: ${studio.aiKey.maskedKey}` : 'Chưa cài AI Key';
    if (!ready) {
      dom.aiKeyPanel.classList.remove('hidden');
    }
  }

  function renderSelectedFiles() {
    if (studio.selectedFiles.length === 0) {
      dom.selectedFilesList.innerHTML = '';
      return;
    }
    dom.selectedFilesList.innerHTML = studio.selectedFiles
      .map(
        (f, idx) => `
          <span class="file-chip">
            <span>📄 ${escapeHtml(f.name)}</span>
            <button type="button" class="file-chip-remove" data-idx="${idx}" title="Bỏ file này">×</button>
          </span>
        `
      )
      .join('');

    for (const btn of dom.selectedFilesList.querySelectorAll('.file-chip-remove')) {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        studio.selectedFiles.splice(idx, 1);
        renderSelectedFiles();
      });
    }
  }

  function getVisibleSubjects() {
    const q = studio.searchQuery.trim().toLowerCase();
    if (q) {
      return studio.subjects.filter(
        (s) =>
          (s.name && s.name.toLowerCase().includes(q)) ||
          (s.code && s.code.toLowerCase().includes(q))
      );
    }
    if (studio.activeSemester === 'ALL') {
      return studio.subjects;
    }
    return studio.subjects.filter((s) => (s.semester || 'ELECTIVE') === studio.activeSemester);
  }

  function renderSemesters() {
    if (!dom.semesterPills) return;
    const allPills = [
      ...studio.semesters,
      { id: 'ALL', label: 'Tất cả' },
    ];
    dom.semesterPills.innerHTML = '';
    for (const sem of allPills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `semester-pill${sem.id === studio.activeSemester && !studio.searchQuery ? ' active' : ''}`;
      btn.textContent = sem.label;
      btn.addEventListener('click', () => {
        studio.activeSemester = sem.id;
        studio.searchQuery = '';
        if (dom.inputSubjectSearch) dom.inputSubjectSearch.value = '';
        const visible = getVisibleSubjects();
        if (visible.length > 0 && !visible.some((s) => s.id === studio.activeSubjectId)) {
          studio.activeSubjectId = visible[0].id;
        }
        renderSemesters();
        renderSubjects();
        renderExamLibrary();
      });
      dom.semesterPills.appendChild(btn);
    }
  }

  function renderSubjects() {
    const visible = getVisibleSubjects();

    if (visible.length > 0 && !visible.some((s) => s.id === studio.activeSubjectId)) {
      studio.activeSubjectId = visible[0].id;
    } else if (!studio.activeSubjectId && studio.subjects.length > 0) {
      studio.activeSubjectId = studio.subjects[0].id;
    }

    dom.subjectTabs.innerHTML = '';
    if (visible.length === 0) {
      dom.subjectTabs.innerHTML = '<span class="muted">Không tìm thấy môn học phù hợp.</span>';
    } else {
      for (const subj of visible) {
        const count = studio.exams.filter((e) => e.subjectId === subj.id).length;
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = `subject-tab${subj.id === studio.activeSubjectId ? ' active' : ''}`;
        tab.style.setProperty('--subj-color', subj.color || '#38bdf8');
        tab.title = subj.code ? `${subj.code} — ${subj.name}` : subj.name;
        tab.innerHTML = `
          <span class="subj-dot"></span>
          ${subj.code ? `<span class="subj-code">${escapeHtml(subj.code)}</span>` : ''}
          <span>${escapeHtml(subj.name)}</span>
          ${count > 0 ? `<span class="subj-count">${count}</span>` : ''}
        `;
        tab.addEventListener('click', () => {
          studio.activeSubjectId = subj.id;
          renderSubjects();
          renderExamLibrary();
        });
        dom.subjectTabs.appendChild(tab);
      }
    }

    const activeSubj = studio.subjects.find((s) => s.id === studio.activeSubjectId);
    if (activeSubj) {
      const label = activeSubj.code ? `${activeSubj.code} · ${activeSubj.name}` : activeSubj.name;
      dom.examListHeading.textContent = `Đề thi môn ${label}`;
    }

    if (dom.selectUploadSubject) {
      const prev = dom.selectUploadSubject.value || 'AUTO';
      dom.selectUploadSubject.innerHTML =
        `<option value="AUTO">✨ Tự động nhận diện môn (AI)</option>` +
        studio.subjects
          .map((s) => {
            const text = s.code ? `[${s.code}] ${s.name} (${s.semester})` : `${s.name} (${s.semester || 'Khác'})`;
            return `<option value="${s.id}">${escapeHtml(text)}</option>`;
          })
          .join('');
      if (prev === 'AUTO' || studio.subjects.some((s) => s.id === prev)) {
        dom.selectUploadSubject.value = prev;
      } else {
        dom.selectUploadSubject.value = 'AUTO';
      }
    }
  }

  function renderExamLibrary() {
    const filtered = studio.exams.filter((e) => e.subjectId === studio.activeSubjectId);
    dom.examListCount.textContent = `${filtered.length} đề thi`;

    if (dom.btnReviewMistakes) {
      let mistakeCount = 0;
      for (const exam of filtered) {
        const latest = Array.isArray(exam.attempts) && exam.attempts.length > 0 ? exam.attempts[0] : null;
        if (latest && Array.isArray(latest.results)) {
          mistakeCount += latest.results.filter(
            (r) =>
              r.status === 'incorrect' ||
              r.status === 'wrong' ||
              r.status === 'partial' ||
              r.status === 'unanswered'
          ).length;
        }
      }
      dom.btnReviewMistakes.classList.toggle('hidden', mistakeCount === 0);
      dom.btnReviewMistakes.textContent = `🧠 Ôn câu sai (${mistakeCount})`;
    }

    if (filtered.length === 0) {
      dom.examGrid.innerHTML = `
        <div class="exam-empty">
          <div class="exam-empty-icon">📝</div>
          <p>Chưa có đề thi nào</p>
        </div>
      `;
      return;
    }

    dom.examGrid.innerHTML = '';
    for (const exam of filtered) {
      const latestAttempt = exam.attempts && exam.attempts[0] ? exam.attempts[0] : null;
      const bestScore = exam.attempts && exam.attempts.length > 0
        ? Math.max(...exam.attempts.map((a) => Number(a.score10) || 0))
        : null;
      const hasDraft = Boolean(loadExamDraft(exam.id));

      const card = document.createElement('div');
      card.className = 'exam-card';
      card.innerHTML = `
        <div class="exam-card-top">
          <h4>${escapeHtml(exam.title)}</h4>
          ${bestScore !== null ? `<span class="score-badge">Cao nhất: ${bestScore}/10</span>` : '<span class="score-badge new">Mới</span>'}
        </div>
        <div class="exam-card-meta">
          <span>📋 ${exam.questions.length} câu</span>
          <span>⏱️ ${exam.durationMinutes} phút</span>
          <span>🔁 ${exam.attempts ? exam.attempts.length : 0} lần làm</span>
        </div>
        <div class="exam-card-actions">
          <button type="button" class="primary-btn btn-start-exam">${hasDraft ? '▶ Làm tiếp' : '▶ Làm bài'}</button>
          ${latestAttempt ? '<button type="button" class="secondary-btn btn-view-solution">📖 Lời giải</button>' : ''}
          <select class="move-subject-select" title="Chuyển sang môn khác">
            ${studio.subjects
              .map(
                (s) =>
                  `<option value="${s.id}" ${s.id === exam.subjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="danger-ghost-btn btn-delete-exam" title="Xóa đề thi">🗑️</button>
        </div>
      `;

      card.querySelector('.btn-start-exam').addEventListener('click', () => startExam(exam, false));
      const solBtn = card.querySelector('.btn-view-solution');
      if (solBtn && latestAttempt) {
        solBtn.addEventListener('click', () => openResultView(exam, latestAttempt));
      }
      card.querySelector('.move-subject-select').addEventListener('change', async (e) => {
        const res = await window.mybk.moveExam(exam.id, e.target.value);
        if (res.ok) {
          studio.subjects = res.db.subjects;
          studio.exams = res.db.exams;
          renderSubjects();
          renderExamLibrary();
          showToast('Đã chuyển đề thi sang môn mới.', 'success');
        }
      });
      card.querySelector('.btn-delete-exam').addEventListener('click', async () => {
        if (!window.confirm(`Xóa đề thi "${exam.title}"? Thao tác này không thể hoàn tác.`)) return;
        clearExamDraft(exam.id);
        const res = await window.mybk.deleteExam(exam.id);
        if (res.ok) {
          studio.subjects = res.db.subjects;
          studio.exams = res.db.exams;
          renderSubjects();
          renderExamLibrary();
          showToast('Đã xóa đề thi.', 'info');
        }
      });

      dom.examGrid.appendChild(card);
    }
  }

  // --- Draft Autosave Helpers ---
  const DRAFT_PREFIX = 'mybk:exam-draft:';
  let draftSaveTimer = null;
  let navCellsByQid = new Map();
  let focusedQuestionId = null;

  function loadExamDraft(examId) {
    if (!examId) return null;
    try {
      const raw = localStorage.getItem(`${DRAFT_PREFIX}${examId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveExamDraftNow() {
    if (!studio.activeExam) return;
    try {
      const payload = {
        userAnswers: studio.userAnswers,
        flaggedIds: Array.from(studio.flaggedIds),
        remainingSeconds: studio.remainingSeconds,
        elapsedSeconds: studio.elapsedSeconds,
        savedAt: Date.now(),
      };
      localStorage.setItem(`${DRAFT_PREFIX}${studio.activeExam.id}`, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  function scheduleExamDraftSave() {
    if (draftSaveTimer) clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      draftSaveTimer = null;
      saveExamDraftNow();
    }, 450);
  }

  function clearExamDraft(examId) {
    if (draftSaveTimer) {
      clearTimeout(draftSaveTimer);
      draftSaveTimer = null;
    }
    if (!examId) return;
    try {
      localStorage.removeItem(`${DRAFT_PREFIX}${examId}`);
    } catch {
      // Ignore
    }
  }

  function isMcqQuestion(q) {
    return q && q.type === 'mcq' && Array.isArray(q.options) && q.options.length > 0;
  }

  function getQuestionCategory(q) {
    return isMcqQuestion(q) ? 'mcq' : 'written';
  }

  function scrollToQuestionCard(questionId) {
    const target = document.getElementById(`question-card-${questionId}`);
    const col = dom.questionsColumn;
    if (!target || !col) return;
    focusedQuestionId = questionId;
    // Scroll ONLY #questions-column directly (never scrollIntoView, which can scroll parent containers and hide the sticky Timer/Submit bar!)
    const colRect = col.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = col.scrollTop + (targetRect.top - colRect.top) - 10;
    col.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  }

  function applyRunnerCategoryFilter(category) {
    studio.activeRunnerCategory = category;
    for (const btn of dom.runnerCategoryTabs.querySelectorAll('.runner-cat-btn')) {
      btn.classList.toggle('active', btn.dataset.cat === category);
    }
    for (const section of dom.questionsColumn.querySelectorAll('[data-section-cat]')) {
      const cat = section.dataset.sectionCat;
      const visible = category === 'all' || cat === category;
      section.classList.toggle('hidden', !visible);
    }
    dom.questionsColumn.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderRunnerCategoryTabs(mcqCount, writtenCount) {
    if (!dom.runnerCategoryTabs) return;
    const total = mcqCount + writtenCount;
    const tabs = [
      { id: 'all', label: `Tất cả (${total})` },
    ];
    if (mcqCount > 0) {
      tabs.push({ id: 'mcq', label: `📋 Trắc nghiệm (${mcqCount})` });
    }
    if (writtenCount > 0) {
      tabs.push({ id: 'written', label: `✍️ Tự luận (${writtenCount})` });
    }

    dom.runnerCategoryTabs.innerHTML = '';
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `runner-cat-btn${t.id === studio.activeRunnerCategory ? ' active' : ''}`;
      btn.dataset.cat = t.id;
      btn.textContent = t.label;
      btn.addEventListener('click', () => applyRunnerCategoryFilter(t.id));
      dom.runnerCategoryTabs.appendChild(btn);
    }
  }

  function updateRunnerMetaCounter() {
    if (!studio.activeExam) return;
    let answeredCount = 0;
    for (const q of studio.activeExam.questions) {
      const val = studio.userAnswers[q.id];
      if (val != null && String(val).trim().length > 0) answeredCount += 1;
    }
    dom.runnerMeta.textContent = `Đã làm ${answeredCount}/${studio.activeExam.questions.length} câu · ${studio.activeExam.durationMinutes} phút`;
  }

  function updateSingleNavCell(qid) {
    const cell = navCellsByQid.get(qid);
    if (cell) {
      const val = studio.userAnswers[qid];
      const isAnswered = val != null && String(val).trim().length > 0;
      cell.classList.toggle('answered', isAnswered);
      cell.classList.toggle('flagged', studio.flaggedIds.has(qid));
    }
    updateRunnerMetaCounter();
  }

  function updateNavigatorGrid() {
    if (!studio.activeExam) return;
    dom.questionNavGrid.innerHTML = '';
    navCellsByQid = new Map();

    const mcqItems = [];
    const writtenItems = [];
    studio.activeExam.questions.forEach((q, idx) => {
      const val = studio.userAnswers[q.id];
      const isAnswered = val != null && String(val).trim().length > 0;
      const entry = { q, idx, isAnswered, isFlagged: studio.flaggedIds.has(q.id) };
      if (isMcqQuestion(q)) mcqItems.push(entry);
      else writtenItems.push(entry);
    });

    const renderNavSection = (title, catId, items) => {
      if (items.length === 0) return;
      const wrap = document.createElement('div');
      wrap.className = 'nav-section-group';

      const heading = document.createElement('div');
      heading.className = 'nav-section-title';
      heading.textContent = `${title} (${items.length})`;
      wrap.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'question-nav-grid';

      for (const { q, idx, isAnswered, isFlagged } of items) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `q-nav-cell${isAnswered ? ' answered' : ''}${isFlagged ? ' flagged' : ''}`;
        cell.textContent = String(q.number || idx + 1);
        cell.addEventListener('click', () => {
          if (studio.activeRunnerCategory !== 'all' && studio.activeRunnerCategory !== catId) {
            applyRunnerCategoryFilter(catId);
          }
          requestAnimationFrame(() => scrollToQuestionCard(q.id));
        });
        navCellsByQid.set(q.id, cell);
        grid.appendChild(cell);
      }

      wrap.appendChild(grid);
      dom.questionNavGrid.appendChild(wrap);
    };

    renderNavSection('📋 Trắc nghiệm (MCQ)', 'mcq', mcqItems);
    renderNavSection('✍️ Tự luận (Written)', 'written', writtenItems);
    updateRunnerMetaCounter();
  }

  function buildQuestionCard(q, idx) {
    const card = document.createElement('div');
    card.className = 'question-card';
    card.id = `question-card-${q.id}`;
    card.dataset.sectionCat = getQuestionCategory(q);
    card.dataset.qid = q.id;

    const existingAns = studio.userAnswers[q.id] || '';
    const isFlagged = studio.flaggedIds.has(q.id);
    const typeLabel = isMcqQuestion(q) ? 'Trắc nghiệm' : q.type === 'short' ? 'Điền đáp số' : 'Tự luận';
    let inputHtml = '';

    if (isMcqQuestion(q)) {
      inputHtml = `
        <div class="mcq-options">
          ${q.options
            .map((opt) => {
              const checked = existingAns === opt.key;
              return `
                <label class="mcq-option${checked ? ' selected' : ''}">
                  <input type="radio" name="ans-${q.id}" value="${escapeHtml(opt.key)}" ${checked ? 'checked' : ''} />
                  <span class="mcq-key">${escapeHtml(opt.key)}</span>
                  <span class="mcq-text">${formatRichText(opt.text)}</span>
                </label>
              `;
            })
            .join('')}
        </div>
      `;
    } else if (q.type === 'short') {
      inputHtml = `<input type="text" class="short-answer-input" data-qid="${q.id}" placeholder="Nhập đáp số của bạn..." value="${escapeHtml(existingAns)}" />`;
    } else {
      inputHtml = `<textarea class="essay-answer-input" rows="6" data-qid="${q.id}" placeholder="Trình bày lời giải hoặc viết code của bạn tại đây (có thể bỏ trống để AI tự giải hoàn chỉnh)...">${escapeHtml(existingAns)}</textarea>`;
    }

    card.innerHTML = `
      <div class="question-header">
        <div class="question-title-wrap">
          <span class="q-num-badge">Câu ${q.number || idx + 1}</span>
          <span class="q-type-badge">${typeLabel} · ${q.points}đ</span>
        </div>
        <button type="button" class="flag-btn${isFlagged ? ' active' : ''}" data-qid="${q.id}" title="Đánh dấu câu chưa chắc (Alt+F)">🚩 Đánh dấu</button>
      </div>
      <div class="question-prompt">${formatRichText(q.prompt)}</div>
      ${inputHtml}
    `;

    card.addEventListener('pointerdown', () => {
      focusedQuestionId = q.id;
    });

    for (const radio of card.querySelectorAll(`input[name="ans-${q.id}"]`)) {
      radio.addEventListener('change', () => {
        focusedQuestionId = q.id;
        studio.userAnswers[q.id] = radio.value;
        for (const lbl of card.querySelectorAll('.mcq-option')) {
          lbl.classList.toggle('selected', lbl.querySelector('input').checked);
        }
        updateSingleNavCell(q.id);
        scheduleExamDraftSave();
      });
    }

    const textInput = card.querySelector('.short-answer-input, .essay-answer-input');
    if (textInput) {
      textInput.addEventListener('input', () => {
        focusedQuestionId = q.id;
        studio.userAnswers[q.id] = textInput.value;
        updateSingleNavCell(q.id);
        scheduleExamDraftSave();
      });
    }

    const flagBtn = card.querySelector('.flag-btn');
    flagBtn.addEventListener('click', () => {
      focusedQuestionId = q.id;
      if (studio.flaggedIds.has(q.id)) studio.flaggedIds.delete(q.id);
      else studio.flaggedIds.add(q.id);
      flagBtn.classList.toggle('active', studio.flaggedIds.has(q.id));
      updateSingleNavCell(q.id);
      scheduleExamDraftSave();
    });

    return card;
  }

  function startTimer() {
    stopTimer();
    let ticksSinceSave = 0;
    studio.timerInterval = setInterval(() => {
      studio.elapsedSeconds += 1;
      ticksSinceSave += 1;
      if (studio.remainingSeconds > 0) {
        studio.remainingSeconds -= 1;
        dom.runnerTimer.textContent = formatTime(studio.remainingSeconds);
        dom.runnerTimer.classList.toggle('warning', studio.remainingSeconds <= 300);
        if (studio.remainingSeconds === 0) {
          stopTimer();
          saveExamDraftNow();
          showToast('⏰ Đã hết giờ làm bài! Bạn có thể bấm "Nộp bài & AI Tự Giải" ngay.', 'warning');
          return;
        }
      }
      if (ticksSinceSave >= 10) {
        ticksSinceSave = 0;
        saveExamDraftNow();
      }
    }, 1000);
  }

  function startExam(exam, fresh = false) {
    studio.activeExam = exam;
    studio.activeRunnerCategory = 'all';
    const defaultRemaining = (Number(exam.durationMinutes) || 60) * 60;
    const draft = fresh ? null : loadExamDraft(exam.id);

    if (draft) {
      studio.userAnswers = { ...(draft.userAnswers || {}) };
      studio.flaggedIds = new Set(Array.isArray(draft.flaggedIds) ? draft.flaggedIds : []);
      studio.remainingSeconds = Number.isFinite(Number(draft.remainingSeconds))
        ? Math.max(0, Number(draft.remainingSeconds))
        : defaultRemaining;
      studio.elapsedSeconds = Math.max(0, Number(draft.elapsedSeconds) || 0);
    } else {
      clearExamDraft(exam.id);
      studio.userAnswers = {};
      studio.flaggedIds = new Set();
      studio.remainingSeconds = defaultRemaining;
      studio.elapsedSeconds = 0;
    }

    focusedQuestionId = exam.questions[0] ? exam.questions[0].id : null;
    dom.runnerTitle.textContent = exam.title;
    dom.runnerTimer.textContent = formatTime(studio.remainingSeconds);
    dom.runnerTimer.classList.toggle('warning', studio.remainingSeconds <= 300);

    const mcqList = [];
    const writtenList = [];
    exam.questions.forEach((q, idx) => {
      if (isMcqQuestion(q)) mcqList.push({ q, idx });
      else writtenList.push({ q, idx });
    });

    renderRunnerCategoryTabs(mcqList.length, writtenList.length);

    dom.questionsColumn.innerHTML = '';

    if (mcqList.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'exam-section-banner';
      banner.dataset.sectionCat = 'mcq';
      banner.innerHTML = `<span>📋 Phần I — Trắc nghiệm (MCQ)</span><span class="section-count">${mcqList.length} câu</span>`;
      dom.questionsColumn.appendChild(banner);
      for (const { q, idx } of mcqList) {
        dom.questionsColumn.appendChild(buildQuestionCard(q, idx));
      }
    }

    if (writtenList.length > 0) {
      const banner = document.createElement('div');
      banner.className = 'exam-section-banner written';
      banner.dataset.sectionCat = 'written';
      banner.innerHTML = `<span>✍️ Phần II — Tự luận / Viết code (Written)</span><span class="section-count">${writtenList.length} câu</span>`;
      dom.questionsColumn.appendChild(banner);
      for (const { q, idx } of writtenList) {
        dom.questionsColumn.appendChild(buildQuestionCard(q, idx));
      }
    }

    dom.questionsColumn.scrollTop = 0;
    renderMathIn(dom.questionsColumn);
    updateNavigatorGrid();
    showSubView('runner');

    if (draft) {
      showToast('Đã khôi phục bài làm đang làm dở của bạn!', 'info');
    }
    if (studio.remainingSeconds > 0) {
      startTimer();
    }
  }

  function buildExamFlashcardItem(exam, q, r, fallbackIdx = 0) {
    const subj = studio.subjects.find((s) => s.id === exam.subjectId) || null;
    const rawCode = (subj && (subj.code || subj.id)) || 'GENERAL';
    const courseCode = /^[A-Z]{2}\d{4}$/i.test(rawCode) ? rawCode.toUpperCase() : String(rawCode).toUpperCase().slice(0, 24);
    const courseName = (subj && subj.name) || exam.title || courseCode;

    let front = String((q && q.prompt) || '').trim();
    if (q && Array.isArray(q.options) && q.options.length > 0) {
      const optLines = q.options
        .map((opt) => {
          if (typeof opt === 'string') return `- ${opt}`;
          return `- ${opt.label ? `${opt.label}. ` : ''}${opt.text || ''}`;
        })
        .join('\n');
      front = `${front}\n\n${optLines}`.trim();
    }
    if (!front) front = `Câu ${(q && q.number) || fallbackIdx + 1} (${exam.title || courseCode})`;

    const ansPart = r && r.correctAnswer ? `**Đáp án chuẩn:** ${String(r.correctAnswer).trim()}` : '';
    const expPart = r && r.explanation ? String(r.explanation).trim() : '';
    const back = [ansPart, expPart].filter(Boolean).join('\n\n') || 'Xem lại đề cương & lời giải môn học.';

    return {
      courseCode,
      courseName,
      front,
      back,
      source: 'exam',
      sourceRef: `${exam.id}:${(q && q.id) || (r && r.id) || fallbackIdx}`,
    };
  }

  function openResultView(exam, attempt) {
    studio.activeExam = exam;
    studio.currentResultAttempt = attempt;

    const results = Array.isArray(attempt.results) ? attempt.results : [];
    const correctCount = results.filter((r) => r.status === 'correct').length;
    const mistakeCount = results.filter((r) => r.status !== 'correct').length;

    if (dom.btnSaveMistakesFlashcards) {
      dom.btnSaveMistakesFlashcards.classList.toggle('hidden', mistakeCount === 0);
      dom.btnSaveMistakesFlashcards.disabled = false;
      dom.btnSaveMistakesFlashcards.textContent = `🃏 Lưu ${mistakeCount} câu sai/thiếu ý vào Flashcard`;
    }

    dom.resultBanner.innerHTML = `
      <div class="score-circle">
        <span class="score-big">${attempt.score10}</span>
        <span class="score-sub">/ 10</span>
      </div>
      <div class="result-summary">
        <h2>${escapeHtml(exam.title)}</h2>
        <div class="result-stats">
          <span>✅ Đúng ${correctCount}/${results.length} câu</span>
          <span>🎯 ${attempt.totalEarned}/${attempt.totalPossible} điểm</span>
          <span>⏱️ Thời gian: ${formatTime(attempt.elapsedSeconds || 0)}</span>
        </div>
        ${attempt.summary ? `<p class="result-comment">${formatRichText(attempt.summary)}</p>` : ''}
        ${attempt.studyTips ? `<p class="result-tips">💡 <strong>Gợi ý ôn tập:</strong> ${formatRichText(attempt.studyTips)}</p>` : ''}
      </div>
    `;

    const qMap = new Map(exam.questions.map((q) => [q.id, q]));
    dom.solutionsList.innerHTML = results
      .map((r, idx) => {
        const q = qMap.get(r.id) || { id: r.id, number: idx + 1, prompt: '', options: [] };
        const statusMeta = {
          correct: { cls: 'correct', label: 'Đúng ✓' },
          partial: { cls: 'partial', label: 'Đúng một phần' },
          incorrect: { cls: 'incorrect', label: 'Chưa đúng ✗' },
          unanswered: { cls: 'unanswered', label: 'Bỏ trống' },
        }[r.status] || { cls: 'unanswered', label: 'Đã chấm' };

        return `
          <div class="solution-card ${statusMeta.cls}">
            <div class="solution-header">
              <div class="solution-header-left">
                <span class="q-num-badge">Câu ${q.number || idx + 1}</span>
                <span class="status-pill ${statusMeta.cls}">${statusMeta.label} (${r.earnedPoints}/${r.maxPoints}đ)</span>
              </div>
              <button type="button" class="ghost-btn small-btn btn-sol-flashcard" data-fc-ridx="${idx}" title="Chuyển câu hỏi &amp; lời giải này thành thẻ Flashcard SM-2">🃏 +Flashcard</button>
            </div>
            <div class="question-prompt">${formatRichText(q.prompt)}</div>
            <div class="answer-compare">
              <div class="ans-box">
                <span class="ans-label">Bài làm của bạn:</span>
                <span class="ans-val">${r.studentAnswer ? formatRichText(r.studentAnswer) : '<em>Không trả lời</em>'}</span>
              </div>
              <div class="ans-box correct-box">
                <span class="ans-label">Đáp án chuẩn:</span>
                <span class="ans-val">${formatRichText(r.correctAnswer || 'Xem lời giải bên dưới')}</span>
              </div>
            </div>
            <div class="ai-explanation">
              <div class="exp-title">✨ Lời giải chi tiết từ AI:</div>
              <div class="exp-body">${formatRichText(r.explanation)}</div>
            </div>
          </div>
        `;
      })
      .join('');

    renderMathIn(dom.resultBanner);
    renderMathIn(dom.solutionsList);
    showSubView('result');
  }

  function bindEvents() {
    dom.btnAiKeyToggle.addEventListener('click', () => {
      dom.aiKeyPanel.classList.toggle('hidden');
    });

    dom.btnOpenAiStudio.addEventListener('click', () => window.mybk.openAiStudio());

    dom.aiKeyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = dom.inputAiKey.value.trim();
      const res = await window.mybk.saveAiKey(key);
      if (res.ok) {
        studio.aiKey = res.aiKey;
        dom.inputAiKey.value = '';
        updateAiKeyUI();
        dom.aiKeyPanel.classList.add('hidden');
        showToast('Đã mã hóa và lưu Gemini API Key thành công!', 'success');
      } else {
        showToast(res.error || 'Không thể lưu API Key.', 'error');
      }
    });

    dom.btnClearAiKey.addEventListener('click', async () => {
      const res = await window.mybk.clearAiKey();
      studio.aiKey = res.aiKey;
      updateAiKeyUI();
      showToast('Đã xóa Gemini API Key.', 'info');
    });

    if (dom.inputSubjectSearch) {
      dom.inputSubjectSearch.addEventListener('input', () => {
        studio.searchQuery = dom.inputSubjectSearch.value;
        renderSemesters();
        renderSubjects();
        renderExamLibrary();
      });
    }

    dom.addSubjectForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = dom.inputNewSubject.value.trim();
      if (!name) return;
      const targetSem = studio.activeSemester === 'ALL' ? 'ELECTIVE' : studio.activeSemester;
      const res = await window.mybk.addSubject(name, targetSem);
      if (res.ok) {
        studio.semesters = res.db.semesters || studio.semesters;
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        studio.activeSubjectId = res.subject.id;
        dom.inputNewSubject.value = '';
        renderSemesters();
        renderSubjects();
        renderExamLibrary();
        showToast(`Đã tạo tab môn "${res.subject.name}"`, 'success');
      } else {
        showToast(res.error || 'Không thể thêm môn học.', 'error');
      }
    });

    dom.btnPickFiles.addEventListener('click', async () => {
      const res = await window.mybk.pickExamFiles();
      if (!res.canceled && res.files.length > 0) {
        const existingPaths = new Set(studio.selectedFiles.map((f) => f.path));
        for (const f of res.files) {
          if (!existingPaths.has(f.path)) {
            studio.selectedFiles.push(f);
          }
        }
        renderSelectedFiles();
      }
    });

    dom.btnCreateExam.addEventListener('click', async () => {
      if (studio.busy) return;
      if (!studio.aiKey.hasApiKey) {
        dom.aiKeyPanel.classList.remove('hidden');
        showToast('Hãy nhập Gemini API Key miễn phí trước khi phân tích đề thi nhé!', 'warning');
        return;
      }

      const pastedText = dom.inputPastedExam.value.trim();
      if (studio.selectedFiles.length === 0 && !pastedText) {
        showToast('Hãy chọn ít nhất 1 file đề thi (PDF, Word, Ảnh...) hoặc dán nội dung đề.', 'warning');
        return;
      }

      studio.busy = true;
      dom.btnCreateExam.disabled = true;
      dom.uploadStatus.textContent = '✨ AI đang đọc đề thi & tách câu hỏi (10–25 giây)...';
      dom.uploadStatus.classList.remove('hidden');

      let res = null;
      try {
        const chosenSubjectId = dom.selectUploadSubject ? dom.selectUploadSubject.value : 'AUTO';
        res = await window.mybk.importExam({
          subjectId: chosenSubjectId,
          title: dom.inputExamTitle.value.trim(),
          filePaths: studio.selectedFiles.map((f) => f.path),
          pastedText,
        });
      } catch (err) {
        res = { ok: false, error: (err && err.message) || 'Không thể phân tích đề thi.' };
      } finally {
        studio.busy = false;
        dom.btnCreateExam.disabled = false;
        dom.uploadStatus.classList.add('hidden');
      }

      if (res && res.ok) {
        studio.semesters = res.db.semesters || studio.semesters;
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        studio.selectedFiles = [];
        dom.inputExamTitle.value = '';
        dom.inputPastedExam.value = '';

        // Automatically switch semester & subject tab to the detected/assigned subject
        if (res.assignedSubject) {
          studio.activeSemester = res.assignedSubject.semester || 'ELECTIVE';
          studio.activeSubjectId = res.assignedSubject.id;
          studio.searchQuery = '';
          if (dom.inputSubjectSearch) dom.inputSubjectSearch.value = '';
        }

        renderSelectedFiles();
        renderSemesters();
        renderSubjects();
        renderExamLibrary();

        const subjLabel = res.assignedSubject
          ? (res.assignedSubject.code ? `${res.assignedSubject.code} · ${res.assignedSubject.name}` : res.assignedSubject.name)
          : '';
        const msg = res.autoDetected && subjLabel
          ? `AI đã tự nhận diện môn "${subjLabel}" & tạo đề (${res.exam.questions.length} câu)!`
          : `Đã tạo đề "${res.exam.title}" (${res.exam.questions.length} câu)!`;
        showToast(msg, 'success');
        startExam(res.exam, true);
      } else {
        showToast((res && res.error) || 'Không thể phân tích đề thi.', 'error');
      }
    });

    // Copy button & Flashcard save delegation inside Exam Studio
    dom.root.addEventListener('click', async (e) => {
      const fcBtn = e.target && e.target.closest ? e.target.closest('.btn-sol-flashcard') : null;
      if (fcBtn && studio.activeExam && studio.currentResultAttempt) {
        const idx = Number(fcBtn.dataset.fcRidx);
        const results = Array.isArray(studio.currentResultAttempt.results) ? studio.currentResultAttempt.results : [];
        const r = results[idx];
        if (!r || !window.mybk || typeof window.mybk.upsertFlashcard !== 'function') return;
        const q = (studio.activeExam.questions || []).find((item) => item.id === r.id) || { id: r.id, number: idx + 1, prompt: '' };
        const payload = buildExamFlashcardItem(studio.activeExam, q, r, idx);
        fcBtn.disabled = true;
        const res = await window.mybk.upsertFlashcard(payload);
        fcBtn.disabled = false;
        if (res && res.ok) {
          fcBtn.textContent = '✓ Đã lưu thẻ';
          showToast(
            res.isNew
              ? `Đã lưu Câu ${q.number || idx + 1} vào hộp Flashcards SM-2 (${payload.courseCode})!`
              : `Đã cập nhật thẻ Câu ${q.number || idx + 1} trong hộp SM-2!`,
            'success'
          );
        } else {
          showToast((res && res.error) || 'Không thể lưu Flashcard.', 'error');
        }
        return;
      }

      const copyBtn = e.target && e.target.closest ? e.target.closest('.vscode-copy-btn') : null;
      if (!copyBtn) return;
      const block = copyBtn.closest('.vscode-block');
      if (!block) return;
      try {
        const raw = decodeURIComponent(block.dataset.rawCode || '');
        await navigator.clipboard.writeText(raw);
        copyBtn.textContent = '✓ Đã copy';
        setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 1600);
      } catch {
        showToast('Không thể sao chép code.', 'warning');
      }
    });

    if (dom.btnSaveMistakesFlashcards) {
      dom.btnSaveMistakesFlashcards.addEventListener('click', async () => {
        if (!studio.activeExam || !studio.currentResultAttempt || !window.mybk || typeof window.mybk.upsertFlashcardsBatch !== 'function') return;
        const results = Array.isArray(studio.currentResultAttempt.results) ? studio.currentResultAttempt.results : [];
        const qMap = new Map((studio.activeExam.questions || []).map((q) => [q.id, q]));
        const items = [];
        results.forEach((r, idx) => {
          if (r.status === 'correct') return;
          const q = qMap.get(r.id) || { id: r.id, number: idx + 1, prompt: '' };
          items.push(buildExamFlashcardItem(studio.activeExam, q, r, idx));
        });
        if (items.length === 0) {
          showToast('Bài làm này không có câu sai nào!', 'info');
          return;
        }
        dom.btnSaveMistakesFlashcards.disabled = true;
        const res = await window.mybk.upsertFlashcardsBatch(items);
        if (res && res.ok) {
          dom.btnSaveMistakesFlashcards.textContent = `✓ Đã lưu ${items.length} thẻ SM-2`;
          showToast(
            `Đã chuyển ${res.addedCount} câu mới${res.updatedCount ? ` (+${res.updatedCount} cập nhật)` : ''} vào hộp Flashcards SM-2!`,
            'success'
          );
        } else {
          dom.btnSaveMistakesFlashcards.disabled = false;
          showToast((res && res.error) || 'Không thể lưu danh sách Flashcard.', 'error');
        }
      });
    }

    dom.btnExitRunner.addEventListener('click', () => {
      const answeredCount = Object.values(studio.userAnswers || {}).filter((v) => v && String(v).trim()).length;
      if (answeredCount > 0) {
        saveExamDraftNow();
        if (!window.confirm('Thoát bài thi hiện tại? Bài làm của bạn đã được tự lưu để làm tiếp sau.')) {
          return;
        }
      }
      stopTimer();
      if (typeof onToggleCalc === 'function') onToggleCalc(false);
      showSubView('library');
      renderExamLibrary();
    });

    dom.btnSubmitExam.addEventListener('click', async () => {
      if (studio.busy || !studio.activeExam) return;
      if (!studio.aiKey.hasApiKey) {
        dom.aiKeyPanel.classList.remove('hidden');
        showToast('Cần có Gemini API Key để AI chấm điểm và giải chi tiết.', 'warning');
        return;
      }

      studio.busy = true;
      stopTimer();
      dom.btnSubmitExam.disabled = true;
      dom.btnSubmitExam.textContent = '✨ AI đang chấm & giải từng câu...';

      let res = null;
      try {
        res = await window.mybk.submitExam({
          examId: studio.activeExam.id,
          userAnswers: studio.userAnswers,
          elapsedSeconds: studio.elapsedSeconds,
        });
      } catch (err) {
        res = { ok: false, error: (err && err.message) || 'AI không thể chấm bài lúc này.' };
      } finally {
        studio.busy = false;
        dom.btnSubmitExam.disabled = false;
        dom.btnSubmitExam.textContent = '✨ Nộp bài & AI Tự Giải';
      }

      if (res && res.ok) {
        clearExamDraft(studio.activeExam.id);
        if (typeof onToggleCalc === 'function') onToggleCalc(false);
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        renderSubjects();
        renderExamLibrary();
        openResultView(res.exam, res.attempt);
        showToast(`Đã chấm xong! Điểm của bạn: ${res.attempt.score10}/10`, 'success');
      } else {
        // Restart countdown so the student can retry submitting
        if (studio.remainingSeconds > 0 && !dom.runnerView.classList.contains('hidden')) {
          startTimer();
        }
        showToast((res && res.error) || 'AI không thể chấm bài lúc này.', 'error');
      }
    });

    // Exam Runner keyboard shortcuts are dispatched centrally by main.js via handleShortcutAction

    // Drag & Drop exam files directly into upload card (Electron 35 webUtils-compatible)
    if (dom.uploadCard) {
      const stop = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      dom.uploadCard.addEventListener('dragenter', (e) => {
        stop(e);
        dom.uploadCard.classList.add('drag-over');
      });
      dom.uploadCard.addEventListener('dragover', (e) => {
        stop(e);
        dom.uploadCard.classList.add('drag-over');
      });
      dom.uploadCard.addEventListener('dragleave', (e) => {
        stop(e);
        if (!dom.uploadCard.contains(e.relatedTarget)) {
          dom.uploadCard.classList.remove('drag-over');
        }
      });
      dom.uploadCard.addEventListener('drop', (e) => {
        stop(e);
        dom.uploadCard.classList.remove('drag-over');
        const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
        const existingPaths = new Set(studio.selectedFiles.map((x) => x.path));
        let added = 0;
        for (const f of files) {
          const p = (window.mybk && typeof window.mybk.getFilePath === 'function')
            ? window.mybk.getFilePath(f)
            : (f.path || '');
          if (p && !existingPaths.has(p)) {
            existingPaths.add(p);
            const fallbackName = p.split(/[\\/]/).pop() || 'file';
            studio.selectedFiles.push({ path: p, name: f.name || fallbackName });
            added += 1;
          }
        }
        if (added > 0) {
          renderSelectedFiles();
          showToast(`Đã thêm ${added} file đề thi!`, 'info');
        } else if (files.length > 0) {
          showToast('Không đọc được đường dẫn file kéo thả (hãy bấm "Chọn file").', 'warning');
        }
      });
    }

    // Wrong-Answer Review Exam
    if (dom.btnReviewMistakes) {
      dom.btnReviewMistakes.addEventListener('click', async () => {
        const res = await window.mybk.createMistakeExam(studio.activeSubjectId);
        if (!res.ok) {
          showToast(res.error || 'Chưa có câu sai để ôn lại.', 'warning');
          return;
        }
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        renderSubjects();
        renderExamLibrary();
        showToast(`Đã tạo bài ôn ${res.exam.questions.length} câu làm sai!`, 'success');
        startExam(res.exam, true);
      });
    }

    if (dom.btnToggleCalc) {
      dom.btnToggleCalc.addEventListener('click', () => {
        if (typeof onToggleCalc === 'function') onToggleCalc();
      });
    }

    if (dom.btnExportPdf) {
      dom.btnExportPdf.addEventListener('click', async () => {
        if (!studio.activeExam) return;
        dom.btnExportPdf.disabled = true;
        const origText = dom.btnExportPdf.textContent;
        dom.btnExportPdf.textContent = 'Đang xuất PDF...';
        let res = null;
        try {
          const html = `${dom.resultBanner ? dom.resultBanner.innerHTML : ''}\n${dom.solutionsList ? dom.solutionsList.innerHTML : ''}`;
          res = await window.mybk.exportExamPdf({
            title: studio.activeExam.title,
            html,
          });
        } catch (err) {
          res = { ok: false, error: (err && err.message) || 'Xuất PDF thất bại.' };
        } finally {
          dom.btnExportPdf.disabled = false;
          dom.btnExportPdf.textContent = origText;
        }
        if (res && res.ok) {
          showToast('Đã xuất bài giải ra file PDF!', 'success');
        } else if (res && !res.canceled) {
          showToast((res && res.error) || 'Xuất PDF thất bại.', 'error');
        }
      });
    }

    dom.btnRetakeExam.addEventListener('click', () => {
      if (studio.activeExam) startExam(studio.activeExam, true);
    });

    dom.btnBackLibrary.addEventListener('click', () => {
      showSubView('library');
      renderExamLibrary();
    });
  }

  async function refresh() {
    const data = await window.mybk.getExamState();
    studio.semesters = data.semesters || [];
    studio.subjects = data.subjects || [];
    studio.exams = data.exams || [];
    studio.aiKey = data.aiKey || { hasApiKey: false, maskedKey: '' };
    updateAiKeyUI();
    renderSemesters();
    renderSubjects();
    renderExamLibrary();
  }

  function setVisible(visible) {
    dom.root.classList.toggle('hidden', !visible);
    if (visible) {
      refresh();
      // Resume exam countdown if student switched away mid-exam and came back
      if (studio.activeExam && !dom.runnerView.classList.contains('hidden') && studio.remainingSeconds > 0 && !studio.busy) {
        startTimer();
      }
    } else {
      if (studio.activeExam && !dom.runnerView.classList.contains('hidden')) {
        saveExamDraftNow();
        stopTimer();
      }
      if (typeof onToggleCalc === 'function') onToggleCalc(false);
    }
  }

  function closePanels() {
    if (dom.aiKeyPanel && !dom.aiKeyPanel.classList.contains('hidden')) {
      dom.aiKeyPanel.classList.add('hidden');
      return true;
    }
    return false;
  }

  function setKeybindings(kb) {
    const flagKey = (kb && kb.examFlagQuestion) || 'Alt+F';
    if (dom.questionsColumn) {
      dom.questionsColumn.querySelectorAll('.flag-btn').forEach((btn) => {
        btn.title = `Đánh dấu câu chưa chắc (${flagKey})`;
      });
    }
  }

  function handleShortcutAction(actionId) {
    if (!studio.activeExam || dom.root.classList.contains('hidden') || dom.runnerView.classList.contains('hidden')) {
      return false;
    }
    const visibleCards = Array.from(dom.questionsColumn.querySelectorAll('.question-card:not(.hidden)'));
    if (visibleCards.length === 0) return false;
    const curIdx = Math.max(0, visibleCards.findIndex((c) => c.dataset.qid === focusedQuestionId));
    if (actionId === 'examNextQuestion') {
      const nextCard = visibleCards[(curIdx + 1) % visibleCards.length];
      if (nextCard) scrollToQuestionCard(nextCard.dataset.qid);
      return true;
    }
    if (actionId === 'examPrevQuestion') {
      const prevCard = visibleCards[(curIdx - 1 + visibleCards.length) % visibleCards.length];
      if (prevCard) scrollToQuestionCard(prevCard.dataset.qid);
      return true;
    }
    if (actionId === 'examFlagQuestion') {
      const card = visibleCards[curIdx];
      const btn = card && card.querySelector('.flag-btn');
      if (btn) btn.click();
      return true;
    }
    return false;
  }

  async function openSubject(courseCode, courseName = '', semester = 'ELECTIVE') {
    const code = String(courseCode || '').trim().toUpperCase();
    if (studio.subjects.length === 0) {
      await refresh();
    }
    let found = studio.subjects.find(
      (s) =>
        (s.code && s.code.toUpperCase() === code) ||
        (s.id && String(s.id).toUpperCase() === code)
    );
    if (!found && code && typeof window.mybk.addSubject === 'function') {
      const label = courseName ? `${code} - ${courseName}` : code;
      const added = await window.mybk.addSubject(label, semester || 'ELECTIVE');
      if (added && added.ok && added.state) {
        studio.subjects = added.state.subjects || studio.subjects;
        studio.exams = added.state.exams || studio.exams;
        found = added.subject || studio.subjects.find((s) => s.name === label);
      }
    }
    if (found) {
      studio.activeSemester = found.semester || 'ALL';
      studio.searchQuery = '';
      if (dom.inputSubjectSearch) dom.inputSubjectSearch.value = '';
      studio.activeSubjectId = found.id;
      renderSemesters();
      renderSubjects();
      renderExamLibrary();
    }
  }

  bindEvents();

  return {
    refresh,
    setVisible,
    closePanels,
    setKeybindings,
    handleShortcutAction,
    openSubject,
  };
};
