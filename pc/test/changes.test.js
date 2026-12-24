'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { compare, forSide, unseen } = require('../src/changes')
const all = require('../src/nouveautes.json')
const { version } = require('../package.json')

const sample = [
  { version: '1.26', changes: ['f'] }, { version: '1.25.1', changes: [{ pc: 'e' }] }, { version: '1.25', changes: [{ android: 'd' }] },
  { version: '1.24', changes: ['c', { pc: 'souris', android: 'télécommande' }] }, { version: '1.23', changes: ['b'] }, { version: '1.9', changes: ['a'] },
]
const pc = forSide(sample, 'pc'), android = forSide(sample, 'android')
const names = list => list.map(v => v.version)

test('chacun voit ce qui a changé depuis sa version, pas plus', () => {
  assert.deepEqual(names(unseen(pc, '1.26.0', '1.25.1', true)), ['1.26'])
  assert.deepEqual(names(unseen(pc, '1.26.0', '1.23.0', true)), ['1.26', '1.25.1', '1.24']) // versions sautées
  assert.deepEqual(names(unseen(android, '1.26', '1.23', true)), ['1.26', '1.25', '1.24'])
  assert.deepEqual(unseen(pc, '1.26.0', '1.26.0', true), [])
  assert.deepEqual(names(unseen(pc, '1.24.0', '1.23.0', true)), ['1.24']) // jamais une version pas encore installée
  assert.deepEqual(unseen(pc, '1.24.0', '1.26.0', true), [])
})

test('première installation : rien ; version d\'avant inconnue : les dernières', () => {
  assert.deepEqual(unseen(pc, '1.26.0', undefined, false), [])
  assert.deepEqual(names(unseen(pc, '1.26.0', undefined, true)), ['1.26', '1.25.1', '1.24'])
})

test('un texte propre à un côté ne se voit que là', () => {
  assert.deepEqual(pc.find(v => v.version === '1.24').changes, ['c', 'souris'])
  assert.deepEqual(android.find(v => v.version === '1.24').changes, ['c', 'télécommande'])
  assert.ok(compare('1.9', '1.10') < 0 && compare('1.24', '1.24.0') === 0)
})

test('la version à publier a son résumé, et les versions sont dans l\'ordre', () => {
  assert.equal(compare(all[0].version, version), 0)
  for (const side of ['pc', 'android']) assert.ok(forSide(all, side).length)
  all.slice(1).forEach((v, i) => assert.ok(compare(all[i].version, v.version) > 0, v.version))
  for (const text of all.flatMap(v => v.changes).flatMap(c => (typeof c === 'string' ? c : Object.values(c)))) assert.ok(text.length > 10 && text.length < 220, text)
  for (const c of all.flatMap(v => v.changes)) if (typeof c !== 'string') assert.ok(Object.keys(c).every(k => ['pc', 'android'].includes(k)))
})
