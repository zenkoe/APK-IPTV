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
  assert.equal(seen.length, 3) // retrouvée par la recherche suivante, mais pas annoncée deux fois
  assert.deepEqual(calls, ['check', 'check', [true, true]])
})

test('cherche toutes les heures et prévient une seule fois par version', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] })
  let version = null
  const { updater, calls, seen, updates } = setup(u => {
    if (!version) return
    u.emit('update-available', { version })
    u.emit('update-downloaded', { version })
  })
  const hours = async n => { for (let i = 0; i < n; i++) { t.mock.timers.tick(3600_000); await new Promise(r => setImmediate(r)) } }
  const ready = () => seen.filter(s => s?.step === 'ready').map(s => s.version)
  updates.watch()
  await hours(2)
  assert.deepEqual([calls.length, seen.length], [3, 0])
  version = '2.0.0'
  await hours(5)
  assert.deepEqual(ready(), ['2.0.0'])
  version = '2.1.0' // une version encore plus récente remplace celle qui attendait
  await hours(3)
  assert.deepEqual(ready(), ['2.0.0', '2.1.0'])
  await hours(24)
  assert.deepEqual(ready(), ['2.0.0', '2.1.0', '2.1.0'])
  assert.equal(updater.autoInstallOnAppQuit, false)
  assert.ok(calls.every(c => c === 'check'))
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

test("une version déjà téléchargée n'est annoncée que 15 secondes après l'ouverture", async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] })
  const updater = new EventEmitter()
  updater.checkForUpdates = async () => { updater.emit('update-available', { version: '2.0.0' }); updater.emit('update-downloaded', { version: '2.0.0' }) }
  const announced = []
  const updates = new Updates((state, announce) => { if (announce) announced.push(state.version) }, updater)
  updates.watch()
  await new Promise(r => setImmediate(r))
  t.mock.timers.tick(14_900)
  assert.deepEqual([updates.state.step, announced], ['ready', []])
  t.mock.timers.tick(200)
  assert.deepEqual(announced, ['2.0.0'])
})
