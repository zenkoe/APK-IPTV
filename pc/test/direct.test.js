'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { LiveWatch, Cushion } = require('../src/direct')
const { Player } = require('../src/player')

/** Fait vivre une chaîne une demi-seconde après l'autre ; `at(s)` donne ce que dit le lecteur. Rend les décrochages. */
function live(seconds, at, watch = new LiveWatch(), from = 0) {
  const found = []
  watch.start(from * 1000)
  for (let s = from; s < from + seconds; s += 0.5) {
    const wrong = watch.tick(s * 1000, at(s))
    if (wrong) { found.push([s, wrong]); watch.start(s * 1000) }
  }
  return found
}

test('direct : une chaîne saine ou en pause n\'est jamais relancée', () => {
  assert.deepEqual(live(120, s => ({ image: s, sound: s, data: s + 5 })), [])
  assert.deepEqual(live(60, s => ({ image: Math.min(s, 10), sound: Math.min(s, 10), data: 15, paused: s >= 10 })), [])
})

test('direct : image figée pendant que le son continue', () => {
  assert.deepEqual(live(13, s => ({ image: Math.min(s, 10), sound: s, data: s + 2 })), [])
  assert.deepEqual(live(14, s => ({ image: Math.min(s, 10), sound: s, data: s + 2 })), [[13, 'image']])
})

test('direct : un ordinateur à la peine n\'est pas pris pour une image figée', () => {
  assert.deepEqual(live(60, s => ({ image: Math.floor(s / 4), sound: s / 7, data: 20 })), [])
})

test('direct : une image fixe pour de bon n\'est relancée que deux fois, puis à nouveau si la chaîne a remarché', () => {
  const watch = new LiveWatch(), radio = from => s => ({ image: Math.min(s, from + 2), sound: s, data: s + 2 })
  watch.open(0)
  assert.equal(live(10, radio(0), watch, 0).length + live(10, radio(10), watch, 10).length + live(60, radio(20), watch, 20).length, 2)
  live(40, s => ({ image: s, sound: s, data: s + 2 }), watch, 80)
  assert.equal(live(10, radio(120), watch, 120).length, 1)
})

test('direct : serveur muet relancé cinq secondes après sa dernière donnée, pas pendant un simple ralentissement', () => {
  const stop = s => ({ image: Math.min(s, 12), sound: Math.min(s, 12), data: Math.min(s + 2, 12), waiting: s >= 12 })
  assert.deepEqual(live(16, stop), [[15, 'serveur']])
  const slow = s => ({ image: Math.min(s, 12), sound: Math.min(s, 12), data: 12 + (s - 12) / 3, waiting: s >= 12 })
  assert.deepEqual(live(25, slow), [])
  assert.deepEqual(live(30, slow), [[27, 'serveur']])
})

test('direct : la réserve grandit avec les arrêts de la chaîne, puis on oublie', () => {
  const cushion = new Cushion()
  assert.equal(cushion.opening('a', 0), 0)
  assert.deepEqual([1, 2, 3, 4].map(m => cushion.stalled('a', m * 60_000)), [1, 3, 6, 6])
  assert.equal(cushion.opening('a', 5 * 60_000), 3)
  assert.equal(cushion.opening('b', 5 * 60_000), 0)
  assert.equal(cushion.opening('a', 60 * 60_000), 0)
  assert.equal(cushion.stalled('a', 60 * 60_000), 1)
  assert.equal(cushion.opening('c', 0, true), 5)
  assert.equal(cushion.opening('c', 0, true, true), 3)
  assert.deepEqual([1, 2, 3, 4].map(m => cushion.stalled('c', m * 60_000, true)), [5, 7, 9, 9])
})

test('direct : une chaîne qui marchait est rouverte dans le même format, une nouvelle essaie l\'autre', async () => {
  const urls = []
  const store = { data: { format: 'ts', volume: 100 }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {} }
  const player = new Player({ binary: 'mpv', store, retryDelay: 0 })
  player.mpv = { alive: true, send() {}, command: async (name, url) => { if (name === 'loadfile') urls.push(url.split('.').at(-1)); return {} } }
  const session = { accountId: 'a', info: { formats: ['ts', 'm3u8'] }, api: { streamUrl: (t, id, f) => `http://s/${id}.${f}` }, epg: async () => [] }
  const again = async () => { player.recover(); await new Promise(r => setTimeout(r, 5)) }
  player.open(session, [{ type: 'live', id: '1', title: 'Une', key: 'k', item: {} }], 0)
  await again(); await again()
  assert.deepEqual(urls, ['ts', 'm3u8', 'ts'])
  player.progress(1); player.playedSince = Date.now() - 11_000; player.progress(12)
  urls.length = 0
  await again(); await again(); await again()
  assert.deepEqual(urls, ['ts', 'm3u8', 'ts'])
  await new Promise(r => setTimeout(r, 5))
  player.mpv = null
  player.controls.reset()
  player.stopTimers()
})
