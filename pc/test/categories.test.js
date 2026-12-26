'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { categoryLabels } = require('../src/ui/categories')
const { arrange, channelLists } = require('../src/library')

const labels = (...names) => [...categoryLabels(names.map((name, i) => ({ id: String(i), name }))).values()]

test('un nom lisible, quelle que soit la façon d\'écrire du fournisseur', () => {
  const lines = fs.readFileSync(path.join(__dirname, 'noms-categories.txt'), 'utf8').trimEnd().split(/\r?\n/)
  assert.ok(lines.length > 130)
  assert.deepEqual(lines.map(l => l.split(' => ')[0]).map(name => `${name} => ${labels(name)[0]}`), lines)
})

test('deux catégories différentes gardent des noms différents', () => {
  assert.deepEqual(labels('|EN| ACTION', '|FR| ACTION', '|AR| ACTION'), ['Action · EN', 'Action', 'Action · AR'])
  assert.deepEqual(labels('|FR| ACTION', 'ACTION', '|FR| DRAME'), ['|FR| ACTION', 'ACTION', 'Drame'])
  // Le même nom envoyé deux fois par le fournisseur reste lisible.
  assert.deepEqual(labels('|FR| SPORT', '|FR| SPORT'), ['Sport', 'Sport'])
  assert.deepEqual(labels('★★★', ' '), ['★★★', ''])
})

test('les listes du lecteur portent ces noms, et le catalogue garde ceux du fournisseur', () => {
  const channel = (id, category) => ({ key: `live:${id}`, id, name: `Chaîne ${id}`, category })
  const catalog = arrange({ categories: [{ id: '1', name: '|PL| SPORT' }, { id: '2', name: '|FR| GENERALISTES' }], items: [channel(1, '1'), channel(2, '2')] }, { pinned: ['2'] })
  const { lists } = channelLists([channel(2, '2')], channel(2, '2'), [], catalog)
  assert.deepEqual(lists.map(l => l.title), ['Toutes les chaînes', 'Généralistes', 'Sport · PL'])
  assert.deepEqual(catalog.categories.map(c => c.name), ['|FR| GENERALISTES', '|PL| SPORT'])
})
