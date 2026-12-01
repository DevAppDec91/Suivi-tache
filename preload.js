'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getData: () => ipcRenderer.invoke('data:get'),
  save: (payload) => ipcRenderer.invoke('data:save', payload),
  info: () => ipcRenderer.invoke('info'),
  onData: (cb) => ipcRenderer.on('data-changed', (_e, d) => cb(d)),
  onNavigate: (cb) => ipcRenderer.on('navigate', (_e, v) => cb(v)),
  onFocusTask: (cb) => ipcRenderer.on('focus-task', (_e, id) => cb(id)),
  pickExcel: () => ipcRenderer.invoke('excel:pick'),
  saveTemplate: () => ipcRenderer.invoke('excel:template'),
  exportExcel: () => ipcRenderer.invoke('excel:export'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  syncOutlook: () => ipcRenderer.invoke('outlook:sync'),
  openLink: (link) => ipcRenderer.invoke('link:open', link),
  pickPath: (type) => ipcRenderer.invoke('link:pick', type),
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return ''; } },
  isDirectory: (p) => ipcRenderer.invoke('path:isdir', p),
  pickContacts: () => ipcRenderer.invoke('contacts:pick'),
  searchContacts: (q) => ipcRenderer.invoke('contacts:search', q),
  sendMail: (job) => ipcRenderer.invoke('mail:send', job),
  docStore: (p) => ipcRenderer.invoke('doc:store', p),
  docInfo: (p) => ipcRenderer.invoke('doc:info', p),
  docShow: (p) => ipcRenderer.invoke('doc:show', p),
  resolveShortcut: (p) => ipcRenderer.invoke('path:resolve', p),
  createShortcut: (where) => ipcRenderer.invoke('shortcut:create', where),
  openDataDir: () => ipcRenderer.invoke('open:datadir'),
  testReminder: () => ipcRenderer.invoke('reminders:test'),
  checkReminders: () => ipcRenderer.invoke('reminders:check'),
  openMail: (id) => ipcRenderer.invoke('outlook:openmail', id),
  pushOutlook: () => ipcRenderer.invoke('outlook:push'),
  exportICS: () => ipcRenderer.invoke('ics:export'),
  exportGantt: (job) => ipcRenderer.invoke('gantt:export', job),
  pickFiles: (folder) => ipcRenderer.invoke('file:pick', folder),
  shortcutStatus: () => ipcRenderer.invoke('shortcut:status'),
  // aide
  openHelp: (page) => ipcRenderer.send('help:open', page),
  helpPdf: () => ipcRenderer.invoke('help:pdf'),
  helpClose: () => ipcRenderer.send('help:close'),
  onHelpPage: (cb) => ipcRenderer.on('help:page', (_e, id) => cb(id)),
  // ajout rapide
  quickAdd: (task) => ipcRenderer.invoke('quick:add', task),
  quickHide: () => ipcRenderer.send('quick:hide'),
  onQuickReset: (cb) => ipcRenderer.on('quick:reset', (_e, s) => cb(s)),
  // fenêtre de rappel
  onReminderItems: (cb) => ipcRenderer.on('reminder-items', (_e, items, sound) => cb(items, sound)),
  popupAction: (a) => ipcRenderer.send('popup:action', a),
  // widget
  widgetOpen: (view) => ipcRenderer.send('widget:open', view),
  widgetClose: () => ipcRenderer.send('widget:close')
});
