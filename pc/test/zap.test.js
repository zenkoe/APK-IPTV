'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Zap } = require('../src/zap')
const { Player } = require('../src/player')

const reminder = (start, auto = true) => ({ key: `live:${start}`, item: { key: 'live:1', name: 'TF1' }, title: 'Le film', start, end: start + 6000_000, auto })

test('zap automatique : dix secondes pour dire non, puis la chaîne s\'ouvre', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const said = [], opened = []
  const zap = new Zap({ tell: now => said.push(now?.left ?? null), open: r => opened.push(r.start) })
  zap.start(reminder(1))
  t.mock.timers.tick(3000)
  assert.deepEqual(said, [10, 9, 8, 7])
  zap.end(false)
  t.mock.timers.tick(20_000)
  assert.deepEqual([said.at(-1), opened], [null, []])
  zap.start(reminder(2))
  t.mock.timers.tick(10_000)
  assert.deepEqual([said.at(-1), opened], [null, [2]])
  zap.start(reminder(3))
  zap.end(true) // « Maintenant »
  zap.end(true)
  assert.deepEqual(opened, [2, 3])
})

test('un simple rappel, ou une émission commencée depuis longtemps, ne change pas de chaîne', () => {
  assert.deepEqual([Zap.wanted(reminder(0), 5000), Zap.wanted(reminder(0, false), 5000), Zap.wanted({ ...reminder(0), auto: undefined }, 5000), Zap.wanted(reminder(0), 600_000)], [true, false, false, false])
})

test('pendant un film aussi, le compte à rebours s\'affiche et répond au clavier', () => {
  const sent = [], answers = []
  const player = new Player({ binary: 'mpv', store: { data: {} } })
  player.mpv = { alive: true, send: (...c) => sent.push(c) }
  Object.assign(player, { queue: [{ type: 'movie', key: 'm' }], index: 0 })
  player.on('zap', open => answers.push(open))
  player.on('update', now => answers.push(`maj ${now}`))
  const drawn = () => sent.findLast(c => c[0] === 'osd-overlay' && c[1] === 9)
  player.announce('2.0.0')
  assert.equal(drawn(), undefined) // jamais pendant un film
  player.zapping({ reminder: reminder(0), left: 10 })
  player.zapping({ reminder: reminder(0), left: 9 })
  assert.match(drawn()[3], /Le film[^]*TF1 s'ouvre dans 9 s/)
  player.key('suivant')
  player.key('echap')
  player.zapping(null)
  assert.equal(drawn()[2], 'none')
  assert.deepEqual(answers, [true, false])
})
