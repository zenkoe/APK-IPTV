'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { find, applyFilters, filterChoices } = require('../src/ui/search')
const { parseItems } = require('../src/xtream')
const names = list => list.map(i => i.name)
const items = () => [
  { name: 'Le retour de Batman' }, { name: 'Batman Begins' }, { name: 'Superbatman' }, { name: 'Amélie' },
  { name: 'Autre film', people: 'Michael Keaton, Kim Basinger' }, { name: 'Interstellar' }, { name: 'FR - Dune (2021)' },
]

test('recherche : le plus proche d\'abord, accents, acteurs, fautes de frappe', () => {
  assert.deepEqual(names(find(items(), 'batman')), ['Batman Begins', 'Le retour de Batman', 'Superbatman'])
  assert.deepEqual(names(find(items(), 'amelie')), ['Amélie'])
  assert.deepEqual(names(find(items(), 'keaton')), ['Autre film'])
  assert.deepEqual(names(find(items(), 'intersellar')), ['Interstellar'])
  assert.deepEqual(names(find(items(), 'batmna')), ['Le retour de Batman', 'Batman Begins'])
  assert.deepEqual(names(find(items(), 'dnue')), ['FR - Dune (2021)'])
  assert.deepEqual(find(items(), 'xyz'), [])
  assert.equal(find(items(), ' - ').length, 7)
})

test('filtres et tris', () => {
  const list = parseItems([
    { series_id: 1, name: 'B', genre: 'Drame, Comédie', releaseDate: '2025-01-02', rating: '7.5', last_modified: 5, cast: 'X' },
    { series_id: 2, name: 'a (2012)', genre: 'drame / Action', rating: '8.2', last_modified: 9 },
    { series_id: 3, name: 'Blade 2049', genre: null },
  ], 'series')
  assert.deepEqual(list.map(i => i.year), [2025, 2012, null])
  assert.equal(list[0].people, 'X')
  assert.deepEqual(names(applyFilters(list, { genre: 'Drame' })), ['B', 'a (2012)'])
  assert.deepEqual(names(applyFilters(list, { year: '2010s' })), ['a (2012)'])
  assert.deepEqual(names(applyFilters(list, { year: '2025' })), ['B'])
  assert.deepEqual(names(applyFilters(list, { rating: '8' })), ['a (2012)'])
  assert.deepEqual(names(applyFilters(list, { sort: 'name' })), ['a (2012)', 'B', 'Blade 2049'])
  assert.deepEqual(names(applyFilters(list, { sort: 'added' }))[0], 'a (2012)')
  const c = filterChoices(list)
  assert.deepEqual(c.genre.map(g => g[0]), ['Action', 'Comédie', 'Drame'])
  assert.deepEqual(c.year, [['2025', '2025'], ['2010s', 'Années 2010']])
  assert.deepEqual(filterChoices([{ name: 'x', added: 0 }]), { sort: [['name', 'De A à Z']], genre: [], year: [], rating: [] })
})
