const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mybk', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  setAppMode: (mode) => ipcRenderer.invoke('app:set-mode', mode),
  switchPortal: (portalId) => ipcRenderer.invoke('portal:switch', portalId),
  navigateAction: (action) => ipcRenderer.invoke('nav:action', action),
  openExternal: () => ipcRenderer.invoke('nav:open-external'),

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
  adjustZoom: (delta) => ipcRenderer.invoke('settings:adjust-zoom', delta),

  saveCredentials: (username, password) => ipcRenderer.invoke('credentials:save', { username, password }),
  clearCredentials: () => ipcRenderer.invoke('credentials:clear'),
  clearSession: () => ipcRenderer.invoke('session:clear'),

  // Exam Studio APIs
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

  setModalOpen: (isOpen) => ipcRenderer.invoke('ui:set-modal-open', isOpen),
  windowControl: (action) => ipcRenderer.invoke('window:control', action),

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
});
