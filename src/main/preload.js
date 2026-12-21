const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mybk', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  switchPortal: (portalId) => ipcRenderer.invoke('portal:switch', portalId),
  navigateAction: (action) => ipcRenderer.invoke('nav:action', action),
  openExternal: () => ipcRenderer.invoke('nav:open-external'),

  setTheme: (theme) => ipcRenderer.invoke('settings:set-theme', theme),
  setSidebarCollapsed: (collapsed) => ipcRenderer.invoke('settings:set-sidebar-collapsed', collapsed),
  setSidebarHidden: (hidden) => ipcRenderer.invoke('settings:set-sidebar-hidden', hidden),
  setAutoLogin: (enabled) => ipcRenderer.invoke('settings:set-auto-login', enabled),
  adjustZoom: (delta) => ipcRenderer.invoke('settings:adjust-zoom', delta),

  saveCredentials: (username, password) => ipcRenderer.invoke('credentials:save', { username, password }),
  clearCredentials: () => ipcRenderer.invoke('credentials:clear'),
  clearSession: () => ipcRenderer.invoke('session:clear'),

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
});
