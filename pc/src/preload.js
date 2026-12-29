'use strict'
const { contextBridge, ipcRenderer } = require('electron')

const names = ['start', 'parseServer', 'login', 'connect', 'disconnect', 'deleteAccount', 'overview', 'catalog',
  'details', 'epg', 'guide', 'guideStatus', 'toggleFavorite', 'setNumber', 'setWatched', 'setSeasonWatched', 'reach', 'unreach', 'setFormat', 'setStable', 'setInfos', 'setKey', 'setSeparate', 'setOriginalSound', 'setMenuSounds', 'setFolded', 'quit', 'play',
  'latest', 'setCategories', 'toggleReminder', 'endZap',
  'newEpisodes', 'announced', 'opened', 'unfollow', 'refollow', 'forget', 'restore',
  'version', 'checkUpdate', 'installUpdate', 'postponeUpdate', 'versions', 'news', 'newsRead',
  'setStartLast', 'setAtLogin', 'setSenior', 'knownChannels', 'welcomed', 'lastChannel', 'expiryRead', 'trailer',
  'cast', 'people', 'works', 'airing', 'sagas', 'setStoryOrder', 'toggleActor', 'renewActor', 'actorNews', 'updated', 'setActorNews', 'openedWorks', 'setGrouped', 'setQuality', 'setTaste', 'setRest', 'setIntro', 'canRest', 'openPhone', 'closePhone']

contextBridge.exposeInMainWorld('iptv', {
  ...Object.fromEntries(names.map(name => [name, async (...args) => {
    const { ok, error } = await ipcRenderer.invoke(name, ...args)
    if (error) throw new Error(error)
    return ok
  }])),
  onCatalog: f => ipcRenderer.on('catalog', (_e, kind) => f(kind)),
  onState: f => ipcRenderer.on('player-state', (_e, s) => f(s)),
  onHome: f => ipcRenderer.on('home', () => f()),
  onReminder: f => ipcRenderer.on('reminder', (_e, r) => f(r)),
  onZap: f => ipcRenderer.on('zap', (_e, z) => f(z)),
  onUpdate: f => ipcRenderer.on('update', (_e, s) => f(s)),
  onPhone: f => ipcRenderer.on('phone', (_e, m) => f(m)),
  onProblem: f => ipcRenderer.on('player-problem', (_e, m) => f(m)),
})
