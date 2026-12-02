'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('zhixun', {
  getState: () => ipcRenderer.invoke('zx:state'),
  openExternal: (url) => ipcRenderer.send('zx:open-external', url)
})
