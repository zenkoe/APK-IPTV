'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { assignNumber, freeNumber, myChannels, Dial, digitOf } = require('../src/ui/numbers')
const { mpvKey } = require('../src/keys')
const { Store } = require('../src/store')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')

const channel = (name, kind = 'live') => ({ kind, key: `${kind}:${name}`, name })
const [m6, tf1, arte, bfm] = ['M6', 'TF1', 'Arte', 'BFM'].map(n => channel(n))
const text = numbers => numbers.map(n => `${n.number}=${n.item.name}`).join(' ')

test('un numéro par chaîne, une chaîne par numéro', () => {
  let n = assignNumber([], tf1, 2)
  n = assignNumber(n, m6, 1)
  assert.equal(text(n), '1=M6 2=TF1')
  assert.equal(freeNumber(n), 3)
  assert.equal(text(assignNumber(n, m6, 12)), '2=TF1 12=M6')
  assert.equal(freeNumber(assignNumber(n, m6, 12)), 1)
  assert.equal(text(assignNumber(n, arte, 1)), '1=Arte 2=TF1') // pris : il change de chaîne
  assert.equal(text(assignNumber(n, m6, null)), '2=TF1')
})

test('mes chaînes : les numéros dans l\'ordre, puis les autres favorites', () => {
  const numbers = assignNumber(assignNumber([], tf1, 2), m6, 1)
  const list = myChannels(numbers, [bfm, tf1, channel('Film', 'movie')])
  assert.deepEqual(list.map(i => i.name), ['M6', 'TF1', 'BFM'])
})

function dial(numbers) {
  const said = [], gone = []
  const d = new Dial({ numbers: () => numbers, show: s => said.push(s && `${s.typed}${s.name ? ` ${s.name}` : ''}${s.missing ? ' ?' : ''}`), go: (items, i) => gone.push(items[i].name) })
  return { d, said, gone }
}

test('le numéro tapé lance la chaîne, en laissant le temps d\'en taper un plus long', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const numbers = [[1, m6], [2, tf1], [12, arte]].map(([number, item]) => ({ number, item }))
  const { d, said, gone } = dial(numbers)
  d.type('2'); t.mock.timers.tick(800)
  assert.deepEqual([said, gone], [['2 TF1', null], ['TF1']])
  d.type('1'); t.mock.timers.tick(1000)
  assert.deepEqual(gone, ['TF1']) // 12 existe : on attend
  d.type('2'); t.mock.timers.tick(800)
  assert.deepEqual(gone, ['TF1', 'Arte'])
  d.type('1'); t.mock.timers.tick(1600)
  assert.deepEqual(gone, ['TF1', 'Arte', 'M6'])
  d.type('1'); assert.equal(d.confirm(), true) // Entrée n'attend pas
  assert.deepEqual(gone, ['TF1', 'Arte', 'M6', 'M6'])
  assert.equal(d.confirm(), false)
})

test('numéro sans chaîne : on le dit, puis on oublie', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { d, said, gone } = dial([{ number: 12, item: arte }])
  d.type('0'); assert.deepEqual(said, [])
  d.type('7'); t.mock.timers.tick(4000)
  assert.deepEqual(said, ['7 ?', null])
  d.type('1'); t.mock.timers.tick(1600)
  assert.deepEqual(said.slice(2), ['1', '1 ?'])
  assert.equal(d.cancel(), true)
  assert.equal(d.cancel(), false)
  t.mock.timers.tick(9000)
  assert.deepEqual(gone, [])
})

test('chiffres lus sur un clavier AZERTY sans Maj', () => {
  assert.equal(digitOf({ key: '&', code: 'Digit1' }), '1')
  assert.equal(digitOf({ key: 'à', code: 'Digit0' }), '0')
  assert.equal(digitOf({ key: '5', code: 'Numpad5' }), '5')
  assert.equal(digitOf({ key: 'End', code: 'Numpad1' }), null)
  assert.equal(digitOf({ key: 'a', code: 'KeyQ' }), null)
  assert.equal(mpvKey({ type: 'keyDown', key: 'é', code: 'Digit2' }), '2')
  assert.equal(mpvKey({ type: 'keyDown', key: 'é', code: 'Digit2', control: true }), null)
})

test('les numéros sont gardés pour chaque compte, et suivent le catalogue', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zko-')), 'donnees.json')
  const crypt = { encrypt: t => t, decrypt: t => t }
  const store = new Store(file, crypt)
  store.setNumber('a', m6, 1)
  store.setNumber('a', tf1, 2)
  assert.equal(text(store.numbers('b')), '')
  store.refresh('a', [{ ...m6, name: 'M6 4K' }])
  assert.equal(text(new Store(file, crypt).numbers('a')), '1=M6 4K 2=TF1')
})
