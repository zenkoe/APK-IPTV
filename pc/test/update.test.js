'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const Module = require('node:module')

// electron-updater a besoin d'Electron pour se charger ; les tests lui donnent un remplaçant.
const load = Module._load
Module._load = (name, ...rest) => (name === 'electron-updater' ? { autoUpdater: null } : load(name, ...rest))
const { Updates } = require('../src/update')
Module._load = load

function setup(check) {
  const updater = new EventEmitter()
  const calls = []
  updater.checkForUpdates = async () => { calls.push('check'); check?.(updater) }
  updater.quitAndInstall = (...a) => calls.push(a)
  const seen = []
  return { updater, calls, seen, updates: new Updates(s => seen.push(s), updater) }
}

test('télécharge puis installe seulement quand tout est prêt', async () => {
  const { updater, calls, seen, updates } = setup(u => u.emit('update-available', { version: '2.0.0' }))
  assert.deepEqual(await updates.check(), { step: 'loading', version: '2.0.0', percent: 0 })
  updates.install()
  updater.emit('download-progress', { percent: 41.7 })
  updater.emit('download-progress', { percent: 41.9 })
  updater.emit('update-downloaded', { version: '2.0.0' })
  assert.equal(seen.length, 3)
  assert.deepEqual(await updates.check(), { step: 'ready', version: '2.0.0' })
  updates.install()
  assert.deepEqual(calls, ['check', [true, true]])
})

test("à jour : rien n'est annoncé ; un téléchargement coupé peut être repris", async () => {
  const { updater, calls, seen, updates } = setup()
  assert.equal(await updates.check(), null)
  assert.deepEqual(seen, [])
  console.error = () => {}
  updater.emit('update-available', { version: '2.0.0' })
  updater.emit('error', new Error('coupure'))
  assert.equal(updates.state, null)
  await updates.check()
  assert.deepEqual(calls, ['check', 'check'])
})
