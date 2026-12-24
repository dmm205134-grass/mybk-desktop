/**
 * Interactive "Thi thử AI" (Exam Studio) frontend controller.
 * Supports:
 * - Subject tabs (add / switch / delete / move exams between subjects)
 * - Multi-format exam upload (PDF, Word .docx, multiple images, text, or pasted text)
 * - Interactive mock exam runner with countdown timer, question navigator, and flagging
 * - AI auto-solve & grading with step-by-step KaTeX math explanations
 */

window.createExamStudio = function createExamStudio({ showToast }) {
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
    uploadSubjectBadge: document.getElementById('upload-subject-badge'),
    inputExamTitle: document.getElementById('input-exam-title'),
    btnPickFiles: document.getElementById('btn-pick-files'),
    selectedFilesList: document.getElementById('selected-files-list'),
    inputPastedExam: document.getElementById('input-pasted-exam'),
    btnCreateExam: document.getElementById('btn-create-exam'),
    uploadStatus: document.getElementById('upload-status'),
    examListHeading: document.getElementById('exam-list-heading'),
    examListCount: document.getElementById('exam-list-count'),
    examGrid: document.getElementById('exam-grid'),

    runnerView: document.getElementById('exam-runner-view'),
    runnerTitle: document.getElementById('runner-title'),
    runnerMeta: document.getElementById('runner-meta'),
    runnerTimer: document.getElementById('runner-timer'),
    btnSubmitExam: document.getElementById('btn-submit-exam'),
    btnExitRunner: document.getElementById('btn-exit-runner'),
    questionsColumn: document.getElementById('questions-column'),
    questionNavGrid: document.getElementById('question-nav-grid'),

    resultView: document.getElementById('exam-result-view'),
    resultBanner: document.getElementById('result-banner'),
    btnRetakeExam: document.getElementById('btn-retake-exam'),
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

  function formatRichText(str) {
    return escapeHtml(str).replace(/\n/g, '<br />');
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
      dom.uploadSubjectBadge.textContent = `Lưu vào môn: ${label}`;
      dom.examListHeading.textContent = `Đề thi môn ${label}`;
    }
  }

  function renderExamLibrary() {
    const filtered = studio.exams.filter((e) => e.subjectId === studio.activeSubjectId);
    dom.examListCount.textContent = `${filtered.length} đề thi`;

    if (filtered.length === 0) {
      dom.examGrid.innerHTML = `
        <div class="exam-empty">
          <div class="exam-empty-icon">📝</div>
          <p>Chưa có đề thi nào trong môn này.</p>
          <p class="muted">Hãy chọn file PDF / Word / Ảnh chụp đề thi ở khung trên để AI biến nó thành bài thi thử ngay!</p>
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
          <button type="button" class="primary-btn btn-start-exam">▶ Làm bài</button>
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

      card.querySelector('.btn-start-exam').addEventListener('click', () => startExam(exam));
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

  function updateNavigatorGrid() {
    if (!studio.activeExam) return;
    dom.questionNavGrid.innerHTML = '';
    let answeredCount = 0;

    studio.activeExam.questions.forEach((q, idx) => {
      const val = studio.userAnswers[q.id];
      const isAnswered = val != null && String(val).trim().length > 0;
      if (isAnswered) answeredCount++;
      const isFlagged = studio.flaggedIds.has(q.id);

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `q-nav-cell${isAnswered ? ' answered' : ''}${isFlagged ? ' flagged' : ''}`;
      cell.textContent = String(q.number || idx + 1);
      cell.addEventListener('click', () => {
        const target = document.getElementById(`question-card-${q.id}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      dom.questionNavGrid.appendChild(cell);
    });

    dom.runnerMeta.textContent = `Đã làm ${answeredCount}/${studio.activeExam.questions.length} câu · ${studio.activeExam.durationMinutes} phút`;
  }

  function startExam(exam) {
    studio.activeExam = exam;
    studio.userAnswers = {};
    studio.flaggedIds = new Set();
    studio.remainingSeconds = (Number(exam.durationMinutes) || 60) * 60;
    studio.elapsedSeconds = 0;

    dom.runnerTitle.textContent = exam.title;
    dom.runnerTimer.textContent = formatTime(studio.remainingSeconds);
    dom.runnerTimer.classList.remove('warning');

    dom.questionsColumn.innerHTML = '';
    exam.questions.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'question-card';
      card.id = `question-card-${q.id}`;

      const typeLabel = q.type === 'mcq' ? 'Trắc nghiệm' : q.type === 'short' ? 'Điền đáp số' : 'Tự luận';
      let inputHtml = '';

      if (q.type === 'mcq' && q.options.length > 0) {
        inputHtml = `
          <div class="mcq-options">
            ${q.options
              .map(
                (opt) => `
                  <label class="mcq-option">
                    <input type="radio" name="ans-${q.id}" value="${escapeHtml(opt.key)}" />
                    <span class="mcq-key">${escapeHtml(opt.key)}</span>
                    <span class="mcq-text">${formatRichText(opt.text)}</span>
                  </label>
                `
              )
              .join('')}
          </div>
        `;
      } else if (q.type === 'short') {
        inputHtml = `<input type="text" class="short-answer-input" data-qid="${q.id}" placeholder="Nhập đáp số của bạn..." />`;
      } else {
        inputHtml = `<textarea class="essay-answer-input" rows="4" data-qid="${q.id}" placeholder="Trình bày lời giải hoặc hướng làm của bạn (có thể bỏ trống để AI tự giải hoàn chỉnh)..."></textarea>`;
      }

      card.innerHTML = `
        <div class="question-header">
          <div class="question-title-wrap">
            <span class="q-num-badge">Câu ${q.number || idx + 1}</span>
            <span class="q-type-badge">${typeLabel} · ${q.points}đ</span>
          </div>
          <button type="button" class="flag-btn" data-qid="${q.id}" title="Đánh dấu câu chưa chắc">🚩 Đánh dấu</button>
        </div>
        <div class="question-prompt">${formatRichText(q.prompt)}</div>
        ${inputHtml}
      `;

      // Bind answer listeners
      for (const radio of card.querySelectorAll(`input[name="ans-${q.id}"]`)) {
        radio.addEventListener('change', () => {
          studio.userAnswers[q.id] = radio.value;
          for (const lbl of card.querySelectorAll('.mcq-option')) {
            lbl.classList.toggle('selected', lbl.querySelector('input').checked);
          }
          updateNavigatorGrid();
        });
      }

      const textInput = card.querySelector('.short-answer-input, .essay-answer-input');
      if (textInput) {
        textInput.addEventListener('input', () => {
          studio.userAnswers[q.id] = textInput.value;
          updateNavigatorGrid();
        });
      }

      const flagBtn = card.querySelector('.flag-btn');
      flagBtn.addEventListener('click', () => {
        if (studio.flaggedIds.has(q.id)) studio.flaggedIds.delete(q.id);
        else studio.flaggedIds.add(q.id);
        flagBtn.classList.toggle('active', studio.flaggedIds.has(q.id));
        updateNavigatorGrid();
      });

      dom.questionsColumn.appendChild(card);
    });

    renderMathIn(dom.questionsColumn);
    updateNavigatorGrid();
    showSubView('runner');

    stopTimer();
    studio.timerInterval = setInterval(() => {
      studio.elapsedSeconds++;
      if (studio.remainingSeconds > 0) {
        studio.remainingSeconds--;
        dom.runnerTimer.textContent = formatTime(studio.remainingSeconds);
        dom.runnerTimer.classList.toggle('warning', studio.remainingSeconds <= 300);
      }
    }, 1000);
  }

  function openResultView(exam, attempt) {
    studio.activeExam = exam;
    studio.currentResultAttempt = attempt;

    const results = Array.isArray(attempt.results) ? attempt.results : [];
    const correctCount = results.filter((r) => r.status === 'correct').length;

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
        const q = qMap.get(r.id) || { number: idx + 1, prompt: '', options: [] };
        const statusMeta = {
          correct: { cls: 'correct', label: 'Đúng ✓' },
          partial: { cls: 'partial', label: 'Đúng một phần' },
          incorrect: { cls: 'incorrect', label: 'Chưa đúng ✗' },
          unanswered: { cls: 'unanswered', label: 'Bỏ trống' },
        }[r.status] || { cls: 'unanswered', label: 'Đã chấm' };

        return `
          <div class="solution-card ${statusMeta.cls}">
            <div class="solution-header">
              <span class="q-num-badge">Câu ${q.number || idx + 1}</span>
              <span class="status-pill ${statusMeta.cls}">${statusMeta.label} (${r.earnedPoints}/${r.maxPoints}đ)</span>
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

      const res = await window.mybk.importExam({
        subjectId: studio.activeSubjectId,
        title: dom.inputExamTitle.value.trim(),
        filePaths: studio.selectedFiles.map((f) => f.path),
        pastedText,
      });

      studio.busy = false;
      dom.btnCreateExam.disabled = false;
      dom.uploadStatus.classList.add('hidden');

      if (res.ok) {
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        studio.selectedFiles = [];
        dom.inputExamTitle.value = '';
        dom.inputPastedExam.value = '';
        renderSelectedFiles();
        renderSubjects();
        renderExamLibrary();
        showToast(`Đã tạo đề "${res.exam.title}" (${res.exam.questions.length} câu)!`, 'success');
        startExam(res.exam);
      } else {
        showToast(res.error || 'Không thể phân tích đề thi.', 'error');
      }
    });

    dom.btnExitRunner.addEventListener('click', () => {
      stopTimer();
      showSubView('library');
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

      const res = await window.mybk.submitExam({
        examId: studio.activeExam.id,
        userAnswers: studio.userAnswers,
        elapsedSeconds: studio.elapsedSeconds,
      });

      studio.busy = false;
      dom.btnSubmitExam.disabled = false;
      dom.btnSubmitExam.textContent = '✨ Nộp bài & AI Tự Giải';

      if (res.ok) {
        studio.subjects = res.db.subjects;
        studio.exams = res.db.exams;
        renderSubjects();
        renderExamLibrary();
        openResultView(res.exam, res.attempt);
        showToast(`Đã chấm xong! Điểm của bạn: ${res.attempt.score10}/10`, 'success');
      } else {
        showToast(res.error || 'AI không thể chấm bài lúc này.', 'error');
      }
    });

    dom.btnRetakeExam.addEventListener('click', () => {
      if (studio.activeExam) startExam(studio.activeExam);
    });

    dom.btnBackLibrary.addEventListener('click', () => {
      showSubView('library');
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
    }
  }

  bindEvents();

  return {
    refresh,
    setVisible,
  };
};
