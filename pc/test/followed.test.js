'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { episodesOf, start, update, needsCheck, codesOf } = require('../src/followed')
const seasons = (...counts) => counts.map((n, i) => ({ number: i + 1, episodes: Array.from({ length: n }, (_, j) => ({ id: `${Math.random()}`, number: j + 1, title: 't' })) }))
const item = added => ({ id: '9', added })

test('seuls les épisodes ajoutés depuis sont nouveaux', () => {
  let e = start(item(1), episodesOf(seasons(3)), 0)
  assert.equal(needsCheck(e, item(1), 1000), false)
  assert.equal(needsCheck(e, item(2), 1000), true)
  assert.equal(needsCheck(e, item(1), 7 * 3600_000), true)
  assert.equal(needsCheck({ ...e, off: true }, item(2), 1000), false)
  e = update(e, episodesOf(seasons(3)), item(2), 1000) // fichiers remplacés, mêmes épisodes
  assert.deepEqual(e.pending, [])
  e = update(e, episodesOf(seasons(4, 1)), item(3), 2000)
  assert.deepEqual(e.pending.map(p => p.code), ['1-4', '2-1'])
  assert.deepEqual(e.fresh, ['1-4', '2-1'])
  assert.deepEqual(e.unopened, ['1-4', '2-1'])
  e = update({ ...e, pending: [] }, episodesOf(seasons(4, 1)), item(3), 3000)
  assert.deepEqual(e.pending, []) // annoncés une seule fois
  assert.deepEqual(e.unopened, ['1-4', '2-1']) // mais comptés tant que la fiche n'est pas ouverte
  assert.equal(e.ids.length, 5) // la liste à jour, sans les fichiers remplacés
  const { ids, ...old } = e // série suivie par une version d'avant : ses épisodes manquent
  assert.equal(needsCheck(old, item(3), 3001), true)
  assert.equal(needsCheck({ ...old, off: true }, item(3), 3001), true)
})

test('avant la 1.38, les numéros des épisodes se retrouvent, sauf si un épisode a disparu', () => {
  const { codes, ...old } = start(item(1), episodesOf(seasons(2, 11)), 0)
  assert.deepEqual(codesOf(old), codes)
  assert.deepEqual(codesOf({ ...old, known: ['2-10', ...old.known.filter(k => k !== '2-10')] }), codes)
  assert.equal(needsCheck(old, item(1), 1000), false)
  assert.equal(codesOf({ ...old, ids: old.ids.slice(1) }), null)
  assert.equal(needsCheck({ ...old, ids: old.ids.slice(1) }, item(1), 1000), true)
})
