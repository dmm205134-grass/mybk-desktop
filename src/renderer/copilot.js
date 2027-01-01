/**
 * MyBK Desktop v6.0 — Stage 3: Always-On AI Copilot Side Drawer & Highlight-to-Ask
 * CSP-safe Markdown + KaTeX rendering, SSE streaming, rAF drag resize, per-course history,
 * and one-click Copy / Save to Split Notes.
 */

function escapeCopilotHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.renderCopilotMarkdown = function renderCopilotMarkdown(rawText) {
  const raw = String(rawText || '');
  if (!raw.trim()) return '';

  const stashed = [];
  const stash = (content) => {
    const idx = stashed.length;
    stashed.push(content);
    return `@@COPILOT_STASH_${idx}@@`;
  };

  let html = escapeCopilotHtml(raw);

  // Stash fenced code blocks & display math before line-break/list transforms
  html = html.replace(/```([a-zA-Z0-9_+#-]*)\r?\n([\s\S]*?)```/g, (_m, lang, code) => {
    const langAttr = lang ? ` data-lang="${escapeCopilotHtml(lang)}"` : '';
    return stash(`<pre class="note-code-block"${langAttr}><code>${code.trimEnd()}</code></pre>`);
  });
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => stash(m));
  html = html.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code class="inline-code">${code}</code>`));

  // Headings
  html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');

  // Bullet list items
  html = html.replace(/^(?:[-*•]\s+.+(?:\r?\n|$))+/gm, (block) => {
    const items = block
      .trim()
      .split(/\r?\n/)
      .map((line) => `<li>${line.replace(/^[-*•]\s+/, '').trim()}</li>`)
      .join('');
    return `<ul>${items}</ul>`;
  });

  // Bold & italic
  html = html.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // Paragraph / line breaks
  html = html.replace(/\r?\n/g, '<br />');
  html = html.replace(/<\/(h[2-4]|ul|pre)><br \/>/g, '</$1>');
  html = html.replace(/<br \/><ul>/g, '<ul>');

  html = html.replace(/@@COPILOT_STASH_(\d+)@@/g, (_m, idx) => stashed[Number(idx)] || '');
  return html;
};

window.createCopilotController = function createCopilotController({
  showToast = () => {},
  onCloseSplit = async () => {},
  onNotesUpdated = async () => {},
  onOpenApiKeySettings = () => {},
} = {}) {
  const dom = {
    btnToggle: document.getElementById('btn-copilot-toggle'),
    resizer: document.getElementById('copilot-resizer'),
    drawer: document.getElementById('copilot-drawer'),
    courseSelect: document.getElementById('copilot-course-select'),
    btnAskSel: document.getElementById('btn-copilot-ask-sel'),
    btnClear: document.getElementById('btn-copilot-clear'),
    btnClose: document.getElementById('btn-close-copilot'),
    contextBar: document.getElementById('copilot-context-bar'),
    contextText: document.getElementById('copilot-context-text'),
    btnClearContext: document.getElementById('btn-copilot-clear-context'),
    messages: document.getElementById('copilot-messages'),
    quickActions: document.getElementById('copilot-quick-actions'),
    input: document.getElementById('copilot-input'),
    btnSend: document.getElementById('btn-copilot-send'),
    btnStop: document.getElementById('btn-copilot-stop'),
    contentHost: document.getElementById('content-host'),
  };

  const state = {
    open: false,
    ratio: 0.68,
    courseId: 'GENERAL',
    threads: {},
    activeThread: { courseId: 'GENERAL', courseTitle: 'Trợ lý chung MyBK', messages: [] },
    streaming: false,
    streamingText: '',
    pendingContext: null,
    subjectsCache: [],
  };

  let streamRenderRaf = 0;

  function applyKatex(container) {
    if (!container || typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(container, {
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

  function syncLayoutCss() {
    const rightPct = Math.round((1 - state.ratio) * 100);
    document.body.classList.toggle('copilot-active', state.open);
    document.documentElement.style.setProperty('--copilot-pane-width', state.open ? `${rightPct}%` : '0px');
    if (dom.btnToggle) dom.btnToggle.classList.toggle('active', state.open);
    if (dom.drawer) {
      dom.drawer.classList.toggle('hidden', !state.open);
      dom.drawer.style.width = `${rightPct}%`;
    }
    if (dom.resizer) {
      dom.resizer.classList.toggle('hidden', !state.open);
      dom.resizer.style.left = `${Math.round(state.ratio * 100)}%`;
    }
  }

  function renderContextBar() {
    if (!dom.contextBar || !dom.contextText) return;
    const ctx = state.pendingContext;
    if (!ctx || (!ctx.selection && !ctx.pageTitle)) {
      dom.contextBar.classList.add('hidden');
      dom.contextText.textContent = '';
      return;
    }
    const label = ctx.selection
      ? `📌 "${ctx.selection.slice(0, 72)}${ctx.selection.length > 72 ? '…' : ''}"`
      : `🌐 ${ctx.pageTitle}`;
    dom.contextText.textContent = label;
    dom.contextText.title = ctx.selection || ctx.pageTitle || '';
    dom.contextBar.classList.remove('hidden');
  }

  function updateStreamingButtons() {
    if (dom.btnSend) dom.btnSend.classList.toggle('hidden', state.streaming);
    if (dom.btnStop) dom.btnStop.classList.toggle('hidden', !state.streaming);
    if (dom.input) dom.input.disabled = state.streaming;
  }

  function getSelectedCourseLabel() {
    if (!dom.courseSelect) return state.courseId;
    const opt = dom.courseSelect.options[dom.courseSelect.selectedIndex];
    return opt ? opt.textContent : state.courseId;
  }

  async function populateCourseSelect() {
    if (!dom.courseSelect) return;
    try {
      if (state.subjectsCache.length === 0 && typeof window.mybk.getExamState === 'function') {
        const examState = await window.mybk.getExamState();
        state.subjectsCache = (examState && Array.isArray(examState.subjects)) ? examState.subjects : [];
      }
    } catch {
      // Ignore
    }

    const seen = new Set(['GENERAL']);
    const options = [{ value: 'GENERAL', label: '✨ Trợ lý chung MyBK' }];

    for (const s of state.subjectsCache) {
      const code = String(s.code || s.id || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      options.push({
        value: code,
        label: s.code ? `${s.code} · ${s.name}` : s.name,
      });
    }

    for (const [cid, th] of Object.entries(state.threads || {})) {
      const norm = String(cid || '').trim().toUpperCase();
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      options.push({
        value: norm,
        label: (th && th.courseTitle) || norm,
      });
    }

    if (state.courseId && !seen.has(state.courseId)) {
      options.push({ value: state.courseId, label: state.courseId });
    }

    dom.courseSelect.innerHTML = options
      .map((o) => `<option value="${escapeCopilotHtml(o.value)}">${escapeCopilotHtml(o.label)}</option>`)
      .join('');
    dom.courseSelect.value = state.courseId;
  }

  function renderMessages({ scrollToBottom = true } = {}) {
    if (!dom.messages) return;
    const msgs = (state.activeThread && Array.isArray(state.activeThread.messages))
      ? state.activeThread.messages
      : [];

    if (msgs.length === 0 && !state.streaming) {
      dom.messages.innerHTML = `
        <div class="copilot-empty">
          <strong>Xin chào! Mình là MyBK AI Copilot</strong>
          Bôi đen bất kỳ đoạn văn bản nào trên BK-LMS / StInfo rồi bấm chuột phải hoặc nhấn <kbd>Alt+Q</kbd> để hỏi, giải thích, tóm tắt hoặc lưu thẳng vào Ghi chú.
        </div>
      `;
      return;
    }

    dom.messages.innerHTML = '';
    for (const m of msgs) {
      const bubble = document.createElement('div');
      bubble.className = `copilot-msg ${m.role === 'assistant' ? 'assistant' : 'user'}`;

      if (m.role === 'user' && m.context && m.context.selection) {
        const quote = document.createElement('div');
        quote.className = 'copilot-msg-quote';
        quote.textContent = `"${m.context.selection.slice(0, 220)}${m.context.selection.length > 220 ? '…' : ''}"`;
        bubble.appendChild(quote);
      }

      const body = document.createElement('div');
      body.className = 'copilot-msg-body';
      if (m.role === 'assistant') {
        body.innerHTML = window.renderCopilotMarkdown(m.content);
        applyKatex(body);
      } else {
        body.textContent = m.content;
      }
      bubble.appendChild(body);

      if (m.role === 'assistant') {
        const meta = document.createElement('div');
        meta.className = 'copilot-msg-meta';
        const modelLabel = document.createElement('span');
        modelLabel.textContent = m.model ? `Gemini · ${m.model}` : 'Gemini';

        const actions = document.createElement('div');
        actions.className = 'copilot-msg-actions';

        const btnCopy = document.createElement('button');
        btnCopy.type = 'button';
        btnCopy.className = 'copilot-msg-btn';
        btnCopy.textContent = '📋 Sao chép';
        btnCopy.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(m.content);
            showToast('Đã sao chép phản hồi AI.', 'success');
          } catch {
            showToast('Không thể sao chép vào clipboard.', 'error');
          }
        });

        const btnSaveNote = document.createElement('button');
        btnSaveNote.type = 'button';
        btnSaveNote.className = 'copilot-msg-btn';
        btnSaveNote.textContent = '📝 Lưu Ghi chú';
        btnSaveNote.addEventListener('click', async () => {
          const res = await window.mybk.appendToNote({
            subjectId: state.courseId || 'GENERAL',
            text: m.content,
            title: `AI Copilot (${state.courseId || 'GENERAL'})`,
          });
          if (res && res.ok) {
            await onNotesUpdated();
            showToast(`Đã lưu vào Ghi chú (${res.subjectId})!`, 'success');
          } else {
            showToast((res && res.error) || 'Không thể lưu vào Ghi chú.', 'error');
          }
        });

        actions.appendChild(btnCopy);
        actions.appendChild(btnSaveNote);
        meta.appendChild(modelLabel);
        meta.appendChild(actions);
        bubble.appendChild(meta);
      }

      dom.messages.appendChild(bubble);
    }

    if (state.streaming) {
      const streamBubble = document.createElement('div');
      streamBubble.className = 'copilot-msg assistant';
      streamBubble.id = 'copilot-streaming-bubble';
      const body = document.createElement('div');
      body.className = 'copilot-msg-body';
      if (state.streamingText) {
        body.innerHTML = `${window.renderCopilotMarkdown(state.streamingText)}<span class="copilot-streaming-dot"></span>`;
        applyKatex(body);
      } else {
        body.innerHTML = '<span class="muted">Đang suy nghĩ...</span><span class="copilot-streaming-dot"></span>';
      }
      streamBubble.appendChild(body);
      dom.messages.appendChild(streamBubble);
    }

    if (scrollToBottom) {
      dom.messages.scrollTop = dom.messages.scrollHeight;
    }
  }

  function scheduleStreamingBubbleUpdate() {
    if (streamRenderRaf) return;
    streamRenderRaf = requestAnimationFrame(() => {
      streamRenderRaf = 0;
      const bubble = document.getElementById('copilot-streaming-bubble');
      if (!bubble) {
        renderMessages({ scrollToBottom: true });
        return;
      }
      const body = bubble.querySelector('.copilot-msg-body');
      if (body) {
        body.innerHTML = `${window.renderCopilotMarkdown(state.streamingText)}<span class="copilot-streaming-dot"></span>`;
        applyKatex(body);
      }
      if (dom.messages) {
        dom.messages.scrollTop = dom.messages.scrollHeight;
      }
    });
  }

  async function loadHistory(courseId = state.courseId) {
    state.courseId = String(courseId || 'GENERAL').trim().toUpperCase() || 'GENERAL';
    if (typeof window.mybk.getCopilotHistory !== 'function') return;
    try {
      const res = await window.mybk.getCopilotHistory(state.courseId);
      if (res && res.ok) {
        state.threads = res.threads || {};
        state.activeThread = res.activeThread || { courseId: state.courseId, messages: [] };
        await populateCourseSelect();
        renderMessages({ scrollToBottom: true });
      }
    } catch {
      // Ignore
    }
  }

  async function setOpen(forceOpen) {
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !state.open;
    if (nextOpen) {
      await onCloseSplit();
    }
    state.open = nextOpen;
    syncLayoutCss();
    if (typeof window.mybk.setCopilotState === 'function') {
      const res = await window.mybk.setCopilotState({ open: state.open, ratio: state.ratio });
      if (res && typeof res.ratio === 'number') {
        state.ratio = res.ratio;
        syncLayoutCss();
      }
    }
    if (state.open) {
      await loadHistory(state.courseId);
      requestAnimationFrame(() => {
        if (dom.input) dom.input.focus();
      });
    }
  }

  async function sendPrompt({ text = '', action = 'chat', context = null, courseId = null } = {}) {
    if (state.streaming) {
      showToast('AI Copilot đang phản hồi câu hỏi trước. Bạn có thể bấm Dừng nếu muốn.', 'info');
      return;
    }
    const targetCourseId = courseId ? String(courseId).trim().toUpperCase() : state.courseId;
    if (targetCourseId && targetCourseId !== state.courseId) {
      await loadHistory(targetCourseId);
    }

    const effectiveContext = context || state.pendingContext;
    const cleanText = String(text || '').trim();
    if (!cleanText && (!effectiveContext || !effectiveContext.selection)) {
      return;
    }

    if (!state.open) {
      await setOpen(true);
    }

    const displayUserText = cleanText || (action === 'explain'
      ? 'Giải thích chi tiết đoạn đã chọn'
      : action === 'summarize'
        ? 'Tóm tắt ý chính đoạn đã chọn'
        : 'Hỏi AI về đoạn đã chọn');

    // Optimistic local user bubble + streaming indicator
    state.activeThread = {
      ...(state.activeThread || { courseId: state.courseId, messages: [] }),
      messages: [
        ...((state.activeThread && state.activeThread.messages) || []),
        {
          id: `local_${Date.now()}`,
          role: 'user',
          content: displayUserText,
          action: action === 'chat' ? null : action,
          context: effectiveContext,
        },
      ],
    };
    state.pendingContext = null;
    renderContextBar();
    if (dom.input) dom.input.value = '';
    state.streaming = true;
    state.streamingText = '';
    updateStreamingButtons();
    renderMessages({ scrollToBottom: true });

    try {
      const res = await window.mybk.sendCopilotMessage({
        courseId: state.courseId,
        courseTitle: getSelectedCourseLabel(),
        text: cleanText,
        action,
        context: effectiveContext,
      });

      state.streaming = false;
      state.streamingText = '';
      updateStreamingButtons();

      if (!res || !res.ok) {
        if (res && res.thread) {
          state.activeThread = res.thread;
        }
        renderMessages({ scrollToBottom: true });
        if (res && res.needsApiKey) {
          showToast(res.error, 'warning');
          onOpenApiKeySettings();
        } else {
          showToast((res && res.error) || 'Không thể gửi câu hỏi tới AI Copilot.', 'error');
        }
        return;
      }

      if (res.thread) {
        state.activeThread = res.thread;
        state.threads[state.courseId] = res.thread;
      }
      renderMessages({ scrollToBottom: true });
    } catch (err) {
      state.streaming = false;
      state.streamingText = '';
      updateStreamingButtons();
      renderMessages({ scrollToBottom: true });
      showToast((err && err.message) || 'Lỗi kết nối AI Copilot.', 'error');
    }
  }

  async function handleSelectionAction(payload = {}) {
    const action = payload.action || 'ask';
    const text = String(payload.text || '').trim();
    const courseId = String(payload.courseId || 'GENERAL').trim().toUpperCase() || 'GENERAL';
    const pageTitle = String(payload.pageTitle || '').trim();
    const pageUrl = String(payload.pageUrl || '').trim();

    if (!text) {
      await setOpen(true);
      showToast('Hãy bôi đen một đoạn văn bản rồi nhấn Alt+Q (hoặc chuột phải) để hỏi AI.', 'info');
      return;
    }

    if (action === 'save-note') {
      const noteSnippet = pageTitle
        ? `> ${text.replace(/\r?\n/g, '\n> ')}\n\n*Nguồn: ${pageTitle}${pageUrl ? ` (${pageUrl})` : ''}*`
        : `> ${text.replace(/\r?\n/g, '\n> ')}`;
      const res = await window.mybk.appendToNote({
        subjectId: courseId,
        text: noteSnippet,
        title: pageTitle || `Trích dẫn (${courseId})`,
      });
      if (res && res.ok) {
        await onNotesUpdated();
        showToast(`Đã lưu đoạn bôi đen vào Ghi chú (${res.subjectId})!`, 'success');
      } else {
        showToast((res && res.error) || 'Không thể lưu vào Ghi chú.', 'error');
      }
      return;
    }

    await setOpen(true);
    await sendPrompt({
      text: '',
      action,
      courseId,
      context: { selection: text, pageTitle, pageUrl },
    });
  }

  function bindEvents() {
    if (dom.btnToggle) {
      dom.btnToggle.addEventListener('click', () => setOpen());
    }
    if (dom.btnClose) {
      dom.btnClose.addEventListener('click', () => setOpen(false));
    }
    if (dom.courseSelect) {
      dom.courseSelect.addEventListener('change', () => loadHistory(dom.courseSelect.value));
    }
    if (dom.btnAskSel) {
      dom.btnAskSel.addEventListener('click', () => {
        if (typeof window.mybk.askSelectionInCopilot === 'function') {
          window.mybk.askSelectionInCopilot('ask');
        }
      });
    }
    if (dom.btnClear) {
      dom.btnClear.addEventListener('click', async () => {
        if (state.streaming) return;
        const res = await window.mybk.clearCopilotHistory(state.courseId);
        if (res && res.ok) {
          state.activeThread = res.thread;
          state.threads[state.courseId] = res.thread;
          renderMessages({ scrollToBottom: false });
          showToast('Đã xóa lịch sử trò chuyện của môn hiện tại.', 'info');
        }
      });
    }
    if (dom.btnClearContext) {
      dom.btnClearContext.addEventListener('click', () => {
        state.pendingContext = null;
        renderContextBar();
      });
    }
    if (dom.btnSend) {
      dom.btnSend.addEventListener('click', () => {
        sendPrompt({ text: dom.input ? dom.input.value : '', action: 'chat' });
      });
    }
    if (dom.btnStop) {
      dom.btnStop.addEventListener('click', async () => {
        if (typeof window.mybk.stopCopilotStream === 'function') {
          await window.mybk.stopCopilotStream();
        }
      });
    }
    if (dom.input) {
      dom.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendPrompt({ text: dom.input.value, action: 'chat' });
        }
      });
    }
    if (dom.quickActions) {
      dom.quickActions.addEventListener('click', (e) => {
        const chip = e.target.closest('.copilot-chip[data-copilot-prompt]');
        if (!chip) return;
        sendPrompt({ text: chip.dataset.copilotPrompt || '', action: 'chat' });
      });
    }

    // rAF-throttled horizontal drag resizer (never overlays HTML over WebContentsView)
    if (dom.resizer && dom.contentHost) {
      let dragging = false;
      let dragRaf = 0;
      let latestClientX = 0;

      const applyDrag = () => {
        dragRaf = 0;
        if (!dragging) return;
        const rect = dom.contentHost.getBoundingClientRect();
        if (rect.width <= 0) return;
        const nextRatio = Math.min(0.8, Math.max(0.5, (latestClientX - rect.left) / rect.width));
        state.ratio = Math.round(nextRatio * 100) / 100;
        syncLayoutCss();
        if (typeof window.mybk.setCopilotState === 'function') {
          window.mybk.setCopilotState({ open: true, ratio: state.ratio });
        }
      };

      dom.resizer.addEventListener('pointerdown', (e) => {
        dragging = true;
        latestClientX = e.clientX;
        dom.resizer.classList.add('dragging');
        if (typeof dom.resizer.setPointerCapture === 'function') {
          try { dom.resizer.setPointerCapture(e.pointerId); } catch {}
        }
      });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        latestClientX = e.clientX;
        if (!dragRaf) dragRaf = requestAnimationFrame(applyDrag);
      });
      window.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        dom.resizer.classList.remove('dragging');
      });
    }

    // Main Process event subscriptions
    if (typeof window.mybk.onCopilotStateChanged === 'function') {
      window.mybk.onCopilotStateChanged((next) => {
        if (!next) return;
        state.open = Boolean(next.open);
        if (typeof next.ratio === 'number') state.ratio = next.ratio;
        syncLayoutCss();
      });
    }
    if (typeof window.mybk.onCopilotStreamChunk === 'function') {
      window.mybk.onCopilotStreamChunk((chunk) => {
        if (!chunk || !state.streaming) return;
        if (chunk.courseId && chunk.courseId !== state.courseId) return;
        if (typeof chunk.fullText === 'string' && chunk.fullText) {
          state.streamingText = chunk.fullText;
          scheduleStreamingBubbleUpdate();
        }
      });
    }
    if (typeof window.mybk.onCopilotSelectionAction === 'function') {
      window.mybk.onCopilotSelectionAction((payload) => {
        handleSelectionAction(payload);
      });
    }
  }

  function init(settings) {
    if (settings && typeof settings.copilotRatio === 'number') {
      state.ratio = Math.min(0.8, Math.max(0.5, settings.copilotRatio));
    }
    bindEvents();
    syncLayoutCss();
  }

  return {
    init,
    toggle: (forceOpen) => setOpen(forceOpen),
    isOpen: () => state.open,
    refreshHistory: () => loadHistory(state.courseId),
    askSelection: (action = 'ask') => {
      if (typeof window.mybk.askSelectionInCopilot === 'function') {
        return window.mybk.askSelectionInCopilot(action);
      }
      return null;
    },
    askCoursePrompt: async ({ courseId, text, action = 'chat', context = null } = {}) => {
      await setOpen(true);
      await sendPrompt({ courseId, text, action, context });
    },
  };
};
