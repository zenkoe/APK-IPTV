'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Player } = require('../src/player')

function setup(type = 'live') {
  const sent = [], answers = []
  const store = { data: { format: 'ts' }, user: () => ({ positions: {} }), numbers: () => [], addRecent() {}, set() {}, setPosition() {}, setWatched() {} }
  const player = new Player({ binary: 'mpv', store })
  player.mpv = { alive: true, send: (...c) => sent.push(c), command: async () => ({ playlist_entry_id: 1 }) }
  player.on('update', now => answers.push(now))
  const media = i => ({ type, id: String(i), key: `k:${i}`, title: `Titre ${i}`, label: `É${i}`, item: {} })
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: () => 'http://s/1.ts' }, epg: async () => [] }
  player.open(session, [media(1), media(2)], 0)
  player.handle({ event: 'property-change', name: 'osd-dimensions', data: { w: 1280, h: 720 } })
  const drawn = () => sent.findLast(c => c[0] === 'osd-overlay' && c[1] === 9)
  const end = async () => { await new Promise(r => setImmediate(r)); player.stopTimers(); player.controls.reset() }
  return { player, sent, answers, drawn, end }
}

test('une chaîne annonce la nouvelle version, au clavier comme à la souris', async () => {
  const { player, sent, answers, drawn, end } = setup()
  assert.equal(drawn(), undefined)
  player.announce('2.0.0')
  assert.match(drawn()[3], /Iptv-Zko 2\.0\.0 est prête/)
  player.key('suivant')
  player.key('echap')
  assert.deepEqual(answers, [true, false])
  player.handle({ event: 'property-change', name: 'mouse-pos', data: { x: 900, y: 570 } })
  assert.match(sent.findLast(c => c[0] === 'define-section')[2], /iptv maj\n/)
  player.handle({ event: 'property-change', name: 'mouse-pos', data: { x: 1100, y: 570 } })
  assert.match(sent.findLast(c => c[0] === 'define-section')[2], /iptv plus-tard\n/)
  player.key('plus-tard')
  player.key('maj')
  assert.deepEqual(answers, [true, false, false, true])
  player.announce(null)
  assert.equal(drawn()[2], 'none')
  assert.deepEqual(sent.findLast(c => c[0] === 'disable-section'), ['disable-section', 'iptv-maj'])
  await end()
})

test('le message attend la fin de la liste des chaînes et de la mini-fenêtre', async () => {
  const { player, drawn, end } = setup()
  player.controls.set({ mini: true })
  player.announce('2.0.0')
  assert.equal(player.notice.shown, false)
  player.controls.set({ mini: false })
  player.placeNotice()
  assert.equal(player.notice.shown, true)
  player.panel.opened = true
  player.placeNotice()
  assert.equal(drawn()[2], 'none')
  await end()
})

test("un film n'est jamais dérangé", async () => {
  const { player, answers, drawn, end } = setup('movie')
  player.announce('2.0.0')
  assert.equal(drawn(), undefined)
  player.key('suivant')
  assert.deepEqual(answers, [])
  await end()
})
