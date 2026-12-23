'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Player } = require('../src/player')
const { nearEnd } = require('../src/next')
const { parseItems } = require('../src/xtream')

test('le bouton arrive avec le générique', () => {
  assert.equal(nearEnd(2500, 2700), false)
  assert.equal(nearEnd(2600, 2700), true)
  assert.equal(nearEnd(35, 60), false)
  assert.equal(nearEnd(41, 60), true)
  assert.equal(nearEnd(10_600, 10_800), false) // 3 minutes au plus
  assert.equal(nearEnd(10, 0), false)
})

test('épisode suivant : bouton, clic, épisode quitté marqué vu', () => {
  const calls = [], sent = []
  const store = { data: { format: 'ts' }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {}, setWatched: (...a) => calls.push(a) }
  const player = new Player({ binary: 'mpv', store })
  player.mpv = { alive: true, send: (...c) => sent.push(c), command: async () => ({ playlist_entry_id: 1 }) }
  const episode = i => ({ type: 'series', id: String(i), key: `episode:${i}`, title: `Série · ${i}`, label: `S1 É${i}`, item: {} })
  player.open({ accountId: 'a', api: { streamUrl: () => 'http://s/1.mkv' } }, [episode(1), episode(2)], 0)
  player.duration = 1000
  player.progress(500)
  assert.equal(player.next.shown, false)
  player.key('suivant') // sans bouton, Entrée ne fait rien
  assert.equal(player.index, 0)
  player.progress(970)
  assert.equal(player.next.label, 'S1 É2')
  player.handle({ event: 'property-change', name: 'osd-dimensions', data: { w: 1280, h: 720 } })
  player.handle({ event: 'property-change', name: 'mouse-pos', data: { x: 1100, y: 590 } })
  assert.ok(sent.some(c => c[0] === 'enable-section' && c[1] === 'iptv-suivant'))
  player.key('suivant')
  assert.equal(player.index, 1)
  assert.deepEqual(calls.at(-1), ['a', 'episode:1', true])
  assert.equal(player.next.shown, false)
  assert.ok(sent.some(c => c[0] === 'disable-section' && c[1] === 'iptv-suivant'))
  player.duration = 1000
  player.progress(990) // dernier épisode
  assert.equal(player.next.shown, false)
  player.stopTimers()
})

test('replay annoncé par le serveur', () => {
  const items = parseItems([{ stream_id: 1, tv_archive: 1, tv_archive_duration: '7' }, { stream_id: 2, tv_archive: '1' }, { stream_id: 3, tv_archive: 0, tv_archive_duration: 7 }, { stream_id: 4 }], 'live')
  assert.deepEqual(items.map(i => i.replay), [7, 1, 0, 0])
})
