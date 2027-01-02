const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('mybk', {
  getFilePath: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file);
      }
      return (file && file.path) || '';
    } catch {
      return (file && file.path) || '';
    }
  },
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  setAppMode: (mode) => ipcRenderer.invoke('app:set-mode', mode),
  switchPortal: (portalId) => ipcRenderer.invoke('portal:switch', portalId),
  navigateAction: (action) => ipcRenderer.invoke('nav:action', action),
  openExternal: () => ipcRenderer.invoke('nav:open-external'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  // Split View & Notes
  setSplitState: (split) => ipcRenderer.invoke('app:set-split', split),
  getNotes: () => ipcRenderer.invoke('notes:get-all'),
  saveNote: (subjectId, content) => ipcRenderer.invoke('notes:save', { subjectId, content }),
  deleteNote: (subjectId) => ipcRenderer.invoke('notes:delete', subjectId),

  // Settings, Wallpaper, Music & Tray
  setTheme: (theme) => ipcRenderer.invoke('settings:set-theme', theme),
  setDarkPreset: (preset) => ipcRenderer.invoke('settings:set-dark-preset', preset),
  pickWallpaperFile: () => ipcRenderer.invoke('settings:pick-wallpaper'),
  setWallpaper: (wallpaper) => ipcRenderer.invoke('settings:set-wallpaper', wallpaper),
  setMusicConfig: (music) => ipcRenderer.invoke('music:set-config', music),
  setMusicVolume: (volume) => ipcRenderer.invoke('music:set-volume', volume),
  setMusicDrawer: (open) => ipcRenderer.invoke('music:set-drawer', open),
  setMusicMuted: (muted) => ipcRenderer.invoke('music:set-muted', muted),
  controlMusic: (action, value) => ipcRenderer.invoke('music:control', { action, value }),
  setSidebarCollapsed: (collapsed) => ipcRenderer.invoke('settings:set-sidebar-collapsed', collapsed),
  setSidebarHidden: (hidden) => ipcRenderer.invoke('settings:set-sidebar-hidden', hidden),
  setSidebarPeek: (peeking) => ipcRenderer.invoke('settings:set-sidebar-peek', peeking),
  setMyBkExpanded: (expanded) => ipcRenderer.invoke('settings:set-mybk-expanded', expanded),
  setAutoLogin: (enabled) => ipcRenderer.invoke('settings:set-auto-login', enabled),
  setMinimizeToTray: (enabled) => ipcRenderer.invoke('settings:set-minimize-to-tray', enabled),
  setPomodoro: (pomodoro) => ipcRenderer.invoke('settings:set-pomodoro', pomodoro),
  adjustZoom: (delta) => ipcRenderer.invoke('settings:adjust-zoom', delta),

  // Downloads Manager
  getDownloads: () => ipcRenderer.invoke('downloads:list'),
  openDownload: (savePath) => ipcRenderer.invoke('downloads:open', savePath),
  showDownloadInFolder: (savePath) => ipcRenderer.invoke('downloads:show-folder', savePath),
  clearDownloads: () => ipcRenderer.invoke('downloads:clear'),

  // Auto-Updater
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadAndInstallUpdate: () => ipcRenderer.invoke('updater:download-install'),

  // Credentials & Session
  saveCredentials: (username, password) => ipcRenderer.invoke('credentials:save', { username, password }),
  clearCredentials: () => ipcRenderer.invoke('credentials:clear'),
  clearSession: () => ipcRenderer.invoke('session:clear'),

  // Exam Studio Pro APIs
  getExamState: () => ipcRenderer.invoke('exam:get-state'),
  saveAiKey: (apiKey) => ipcRenderer.invoke('exam:save-api-key', apiKey),
  clearAiKey: () => ipcRenderer.invoke('exam:clear-api-key'),
  openAiStudio: () => ipcRenderer.invoke('exam:open-aistudio'),
  addSubject: (name, semester) => ipcRenderer.invoke('exam:add-subject', { name, semester }),
  deleteSubject: (subjectId) => ipcRenderer.invoke('exam:delete-subject', subjectId),
  pickExamFiles: () => ipcRenderer.invoke('exam:pick-files'),
  importExam: (payload) => ipcRenderer.invoke('exam:import', payload),
  moveExam: (examId, subjectId) => ipcRenderer.invoke('exam:move', { examId, subjectId }),
  deleteExam: (examId) => ipcRenderer.invoke('exam:delete', examId),
  submitExam: (payload) => ipcRenderer.invoke('exam:submit', payload),
  getMistakes: (subjectId) => ipcRenderer.invoke('exam:get-mistakes', subjectId),
  createMistakeExam: (subjectId) => ipcRenderer.invoke('exam:create-mistake-exam', subjectId),
  exportExamPdf: (payload) => ipcRenderer.invoke('exam:export-pdf', payload),

  // Study Planner, MyBK Sync, ĐKMH Scheduler & Mobile Reminders (v4.0+)
  plannerGetState: () => ipcRenderer.invoke('planner:get-state'),
  plannerUpdateCourse: (code, patch) => ipcRenderer.invoke('planner:update-course', { code, patch }),
  plannerUpdateCreditOverrides: (patch) => ipcRenderer.invoke('planner:update-credit-overrides', patch || {}),
  plannerSyncPortal: (portalId) => ipcRenderer.invoke('planner:sync-portal', portalId || 'all'),
  plannerAiExtractCurrentPage: () => ipcRenderer.invoke('planner:ai-extract-current-page'),
  plannerImportManual: (kind, text) => ipcRenderer.invoke('planner:import-manual', { kind, text }),
  plannerSummarizeCourse: (code, filePaths) => ipcRenderer.invoke('planner:summarize-course', { code, filePaths }),
  plannerGenerateRoadmap: (opts) => ipcRenderer.invoke('planner:generate-roadmap', opts || {}),
  plannerBuildDkmhSchedules: (req) => ipcRenderer.invoke('planner:build-dkmh-schedules', req || {}),
  plannerAnalyzeDkmh: (req) => ipcRenderer.invoke('planner:analyze-dkmh', req || {}),
  plannerSaveDkmhPlan: (plan) => ipcRenderer.invoke('planner:save-dkmh-plan', plan),
  plannerDeleteDkmhPlan: (id) => ipcRenderer.invoke('planner:delete-dkmh-plan', id),
  plannerHighlightDkmh: (items) => ipcRenderer.invoke('planner:highlight-dkmh', items || []),
  plannerExportIcs: (opts) => ipcRenderer.invoke('planner:export-ics', opts || {}),
  plannerUpsertReminder: (item) => ipcRenderer.invoke('planner:upsert-reminder', item),
  plannerDeleteReminder: (id) => ipcRenderer.invoke('planner:delete-reminder', id),
  plannerUpdateReminderSettings: (patch) => ipcRenderer.invoke('planner:update-reminder-settings', patch || {}),
  plannerSaveTelegram: (cfg) => ipcRenderer.invoke('planner:save-telegram', cfg || {}),
  plannerClearTelegram: () => ipcRenderer.invoke('planner:clear-telegram'),
  plannerTestMobilePush: (channel) => ipcRenderer.invoke('planner:test-mobile-push', channel || 'both'),

  setModalOpen: (isOpen) => ipcRenderer.invoke('ui:set-modal-open', isOpen),
  windowControl: (action) => ipcRenderer.invoke('window:control', action),

  // Event Listeners
  onPortalState: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('portal:state', handler);
    return () => ipcRenderer.removeListener('portal:state', handler);
  },
  onToast: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:toast', handler);
    return () => ipcRenderer.removeListener('app:toast', handler);
  },
  onWindowState: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('window:state', handler);
    return () => ipcRenderer.removeListener('window:state', handler);
  },
  onZoomChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('settings:zoom-changed', handler);
    return () => ipcRenderer.removeListener('settings:zoom-changed', handler);
  },
  onCommandPalette: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('ui:toggle-command-palette', handler);
    return () => ipcRenderer.removeListener('ui:toggle-command-palette', handler);
  },
  onToggleSplit: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('ui:toggle-split', handler);
    return () => ipcRenderer.removeListener('ui:toggle-split', handler);
  },
  onThemeChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('settings:theme-changed', handler);
    return () => ipcRenderer.removeListener('settings:theme-changed', handler);
  },
  onSidebarChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('settings:sidebar-changed', handler);
    return () => ipcRenderer.removeListener('settings:sidebar-changed', handler);
  },
  onPortalTransition: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('portal:transition', handler);
    return () => ipcRenderer.removeListener('portal:transition', handler);
  },
  onModeChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:mode-changed', handler);
    return () => ipcRenderer.removeListener('app:mode-changed', handler);
  },
  onMusicState: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('music:state', handler);
    return () => ipcRenderer.removeListener('music:state', handler);
  },
  onTrayMusicToggle: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('tray:toggle-music', handler);
    return () => ipcRenderer.removeListener('tray:toggle-music', handler);
  },
  onDownloadsUpdated: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('downloads:updated', handler);
    return () => ipcRenderer.removeListener('downloads:updated', handler);
  },
  onUpdateStatus: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:status', handler);
    return () => ipcRenderer.removeListener('updater:status', handler);
  },
  onPlannerUpdated: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('planner:updated', handler);
    return () => ipcRenderer.removeListener('planner:updated', handler);
  },
  onPlannerSyncStatus: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('planner:sync-status', handler);
    return () => ipcRenderer.removeListener('planner:sync-status', handler);
  },
  onPlannerSyncProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('planner:sync-progress', handler);
    return () => ipcRenderer.removeListener('planner:sync-progress', handler);
  },
  onPlannerAlert: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('planner:alert', handler);
    return () => ipcRenderer.removeListener('planner:alert', handler);
  },
  plannerSyncAll: (opts) => ipcRenderer.invoke('planner:sync-all', opts),
  plannerResetAndSync: (opts) => ipcRenderer.invoke('planner:reset-and-sync', opts),
  plannerCancelSync: () => ipcRenderer.invoke('planner:cancel-sync'),
  plannerToggleSyncWindow: (forceShow) => ipcRenderer.invoke('planner:toggle-sync-window', forceShow),
  plannerSetSyncPaused: (paused) => ipcRenderer.invoke('planner:set-sync-paused', paused),
  plannerCaptureSyncPage: () => ipcRenderer.invoke('planner:capture-sync-page'),
  plannerClearDeadlines: (mode) => ipcRenderer.invoke('planner:clear-deadlines', mode),
  plannerUpdateLearningProfile: (patch) => ipcRenderer.invoke('planner:update-learning-profile', patch),
  plannerUpdateRoadmapRules: (patch) => ipcRenderer.invoke('planner:update-roadmap-rules', patch),
  plannerAddCustomCourse: (course) => ipcRenderer.invoke('planner:add-custom-course', course),
  plannerRemoveCustomCourse: (code) => ipcRenderer.invoke('planner:remove-custom-course', code),
  backupExport: (opts) => ipcRenderer.invoke('backup:export', opts),
  backupInspect: () => ipcRenderer.invoke('backup:inspect'),
  backupImport: (opts) => ipcRenderer.invoke('backup:import', opts),
  getSelectorConfigStatus: () => ipcRenderer.invoke('sync:get-selector-status'),
  refreshSelectorConfig: () => ipcRenderer.invoke('sync:refresh-selectors'),
  setSelectorRemoteUrl: (url) => ipcRenderer.invoke('sync:set-selector-url', url),
  onSelectorStatusChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('sync:selector-status-changed', handler);
    return () => ipcRenderer.removeListener('sync:selector-status-changed', handler);
  },
  setKeybinding: (actionId, accelerator) => ipcRenderer.invoke('settings:set-keybinding', { actionId, accelerator }),
  resetKeybindings: () => ipcRenderer.invoke('settings:reset-keybindings'),
  setKeyRecording: (active) => ipcRenderer.invoke('settings:set-key-recording', active),
  onKeybindingsChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('settings:keybindings-changed', handler);
    return () => ipcRenderer.removeListener('settings:keybindings-changed', handler);
  },
  onShortcutTriggered: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('shortcut:triggered', handler);
    return () => ipcRenderer.removeListener('shortcut:triggered', handler);
  },

  // Stage 3: Always-On AI Copilot & Highlight-to-Ask
  setCopilotState: (next) => ipcRenderer.invoke('copilot:set-state', next),
  getCopilotHistory: (courseId) => ipcRenderer.invoke('copilot:get-history', courseId),
  sendCopilotMessage: (payload) => ipcRenderer.invoke('copilot:send-message', payload),
  stopCopilotStream: () => ipcRenderer.invoke('copilot:stop-stream'),
  clearCopilotHistory: (courseId) => ipcRenderer.invoke('copilot:clear-history', courseId),
  appendToNote: (payload) => ipcRenderer.invoke('copilot:append-to-note', payload),
  askSelectionInCopilot: (action) => ipcRenderer.invoke('copilot:ask-selection', action),
  onCopilotStateChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('copilot:state-changed', handler);
    return () => ipcRenderer.removeListener('copilot:state-changed', handler);
  },
  onCopilotStreamChunk: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('copilot:stream-chunk', handler);
    return () => ipcRenderer.removeListener('copilot:stream-chunk', handler);
  },
  onCopilotSelectionAction: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('copilot:selection-action', handler);
    return () => ipcRenderer.removeListener('copilot:selection-action', handler);
  },

  // Stage 4 + v6.1.0 + v6.2.0: LMS Deep File Reader & 1-Click Batch Course Hub
  getCourseMaterials: () => ipcRenderer.invoke('coursehub:get-all'),
  scanCurrentLmsCourse: () => ipcRenderer.invoke('coursehub:scan-current'),
  scanAllCurrentLmsCourses: () => ipcRenderer.invoke('coursehub:scan-all-current'),
  cancelCourseHubBatchScan: () => ipcRenderer.invoke('coursehub:cancel-scan-all'),
  deepClassifyCourseMaterials: (courseCode) => ipcRenderer.invoke('coursehub:deep-classify', courseCode),
  updateCourseItemCategory: (courseCode, payload) =>
    ipcRenderer.invoke('coursehub:update-item-category', { courseCode, ...(payload || {}) }),
  aiOrganizeCourseMaterials: (courseCode) => ipcRenderer.invoke('coursehub:ai-organize', courseCode),
  deleteCourseMaterials: (courseCode) => ipcRenderer.invoke('coursehub:delete-course', courseCode),
  openLmsUrlInApp: (url) => ipcRenderer.invoke('coursehub:open-url', url),
  onCourseMaterialsUpdated: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('coursehub:updated', handler);
    return () => ipcRenderer.removeListener('coursehub:updated', handler);
  },
  onCourseHubScanProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('coursehub:scan-progress', handler);
    return () => ipcRenderer.removeListener('coursehub:scan-progress', handler);
  },

  // Stage 6: Spaced Repetition Flashcards (SM-2) & Pomodoro Weekly Stats
  getFlashcards: () => ipcRenderer.invoke('flashcards:get-all'),
  upsertFlashcard: (payload) => ipcRenderer.invoke('flashcards:upsert', payload),
  upsertFlashcardsBatch: (items) => ipcRenderer.invoke('flashcards:upsert-batch', items),
  reviewFlashcard: (id, quality) => ipcRenderer.invoke('flashcards:review', { id, quality }),
  deleteFlashcard: (id) => ipcRenderer.invoke('flashcards:delete', id),
  onFlashcardsUpdated: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('flashcards:updated', handler);
    return () => ipcRenderer.removeListener('flashcards:updated', handler);
  },
  getPomodoroStats: () => ipcRenderer.invoke('pomodoro:get-stats'),
  recordPomodoroSession: (payload) => ipcRenderer.invoke('pomodoro:record-session', payload),
  onPomodoroUpdated: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('pomodoro:updated', handler);
    return () => ipcRenderer.removeListener('pomodoro:updated', handler);
  },
});
