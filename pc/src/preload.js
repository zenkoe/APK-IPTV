'use strict'
const { contextBridge, ipcRenderer } = require('electron')

const names = ['start', 'parseServer', 'login', 'connect', 'disconnect', 'deleteAccount', 'overview', 'catalog',
  'details', 'epg', 'guide', 'toggleFavorite', 'clearPosition', 'setFormat', 'play']

contextBridge.exposeInMainWorld('iptv', {
  ...Object.fromEntries(names.map(name => [name, async (...args) => {
    const { ok, error } = await ipcRenderer.invoke(name, ...args)
    if (error) throw new Error(error)
    return ok
  }])),
  onState: f => ipcRenderer.on('player-state', (_e, s) => f(s)),
  onProblem: f => ipcRenderer.on('player-problem', (_e, m) => f(m)),
})
