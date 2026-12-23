'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Player } = require('../src/player')

function failing(order, { text = 'HTTP error 403 Forbidden', type = 'live', loads = [] } = {}) {
  const store = { data: { format: 'ts', volume: 100 }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {} }
  const player = new Player({ binary: 'mpv', store, retryDelay: 0, busyWaits: [0, 0, 0, 0] })
  let id = 0
  player.mpv = {
    alive: true, send() {},
    async command() {
      const entry = ++id
      loads.push(entry)
      const events = { log: { event: 'log-message', text }, end: { event: 'end-file', reason: 'error', playlist_entry_id: entry } }
      setImmediate(() => order.forEach(k => player.handle(events[k])))
      return { playlist_entry_id: entry }
    },
  }
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: () => 'http://s/1.ts' }, epg: async () => [] }
  return new Promise(resolve => {
    player.on('problem', message => { player.stopTimers(); resolve(message) })
    player.open(session, [{ type, id: '1', title: 'Une', key: 'k', item: {} }], 0)
  })
}

test('refus 403 signalé, que le code arrive avant ou après la fin du fichier', { timeout: 5000 }, async () => {
  assert.match(await failing(['log', 'end']), /refusée par le serveur \(403\)/)
  assert.match(await failing(['end', 'log']), /refusée par le serveur \(403\)/)
})

test('film refusé pour un moment : on insiste, puis on dit pourquoi', { timeout: 5000 }, async () => {
  const busy = { text: 'HTTP error 503 Service Unavailable', type: 'movie', loads: [] }
  assert.match(await failing(['log', 'end'], busy), /débordé.*503/)
  assert.equal(busy.loads.length, 5)
  const gone = { text: 'HTTP error 404 Not Found', type: 'movie', loads: [] }
  assert.match(await failing(['log', 'end'], gone), /plus disponible/)
  assert.equal(gone.loads.length, 3)
})

function watching(time, duration = 1000) {
  const calls = []
  const store = { data: {}, set() {}, setPosition: (...a) => calls.push(['position', ...a.slice(1)]), setWatched: (...a) => calls.push(['vu', ...a.slice(1)]) }
  const player = new Player({ binary: 'mpv', store })
  Object.assign(player, { session: { accountId: 'a' }, queue: [{ type: 'movie', key: 'k' }], index: 0, time, duration })
  player.savePosition()
  return calls
}

test('position gardée avec la durée, film vu quand il ne reste que le générique', () => {
  assert.deepEqual(watching(300), [['position', 'k', 300, 1000]])
  assert.deepEqual(watching(10), [['position', 'k', 0, 1000]])
  assert.deepEqual(watching(960), [['vu', 'k', true]])
})
