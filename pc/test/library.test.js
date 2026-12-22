'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { arrange, latest, sortReminders } = require('../src/library')

const catalog = {
  categories: ['1', '2', '3', '4'].map(id => ({ id, name: `C${id}` })),
  items: [{ id: 'a', category: '1', added: 5 }, { id: 'b', category: '2', added: 9 }, { id: 'c', category: '3' }, { id: 'd', category: '', added: 7 }],
}

test('catégories épinglées en tête, masquées retirées avec leurs titres', () => {
  const r = arrange(catalog, { pinned: ['4', '3', 'disparue'], hidden: ['2'] })
  assert.deepEqual(r.categories.map(c => c.id), ['4', '3', '1'])
  assert.deepEqual(r.items.map(i => i.id), ['a', 'c', 'd'])
  assert.equal(r.all.length, 4)
  assert.deepEqual(arrange(catalog).categories, catalog.categories)
})

test('derniers ajouts, sans les titres non datés', () => {
  assert.deepEqual(latest(catalog.items, 2).map(i => i.id), ['b', 'd'])
  assert.deepEqual(latest([{ id: 'x' }], 5), [])
})

test('rappels : à venir gardés, en cours annoncés, finis oubliés', () => {
  const r = sortReminders([{ start: 1, end: 5 }, { start: 8, end: 20 }, { start: 11, end: 20 }], 10)
  assert.deepEqual(r, { due: [{ start: 8, end: 20 }], left: [{ start: 11, end: 20 }] })
})
