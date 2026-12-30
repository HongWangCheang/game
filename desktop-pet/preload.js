const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pet', {
  ignoreMouse: ignore => ipcRenderer.send('pet:ignore-mouse', ignore),
  dragStart: () => ipcRenderer.send('pet:drag-start'),
  dragMove: () => ipcRenderer.send('pet:drag-move'),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  menu: () => ipcRenderer.send('pet:menu'),
  onSeason: callback => ipcRenderer.on('pet:season', (_event, season) => callback(season)),
  onStudy: callback => ipcRenderer.on('pet:study', (_event, status) => callback(status)),
  onReminder: callback => ipcRenderer.on('pet:reminder', (_event, detail) => callback(detail)),
  replyReminder: (id, action) => ipcRenderer.send('pet:reminder-action', id, action),
  getFaceSetting: () => ipcRenderer.invoke('pet:face-setting'),
  onFaceSetting: callback => ipcRenderer.on('pet:face-setting', (_event, value) => callback(value)),
  cameraAccess: () => ipcRenderer.invoke('pet:camera-access'),
  onMode: callback => ipcRenderer.on('pet:mode', (_event, mode) => callback(mode)),
});
