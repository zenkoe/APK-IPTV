'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { knownChannels } = require('../src/welcome')

const channel = (name, category = '1') => ({ kind: 'live', id: name, key: `live:${name}`, name, category })
const categories = [{ id: '1', name: '|FR| GÉNÉRALISTES' }, { id: '2', name: '|PL| POLSKA' }]
const pick = (names, favorites) => knownChannels(names.map(n => (Array.isArray(n) ? channel(...n) : channel(n))), categories, favorites).map(c => [c.label, c.item.name])

test('premier démarrage : une seule version de chaque chaîne connue, dans l\'ordre habituel', () => {
  assert.deepEqual(pick(['##### TF1 #####', '|FR| M6 SD', '|FR|4K|= TF1', '|FR|FHD|= TF1', 'FR: TF1 HD', '|FR| M6 HD', 'FR - CANAL+ FHD HEVC', '|FR| CANAL+ HD', "|FR| L'EQUIPE FHD", 'TF1 +1', 'M6 MUSIC']),
    [['TF1', '|FR|FHD|= TF1'], ['Canal+', 'FR - CANAL+ FHD HEVC'], ['M6', '|FR| M6 HD'], ["L'Équipe", "|FR| L'EQUIPE FHD"]])
})

test('premier démarrage : ni chaîne d\'un autre pays, ni flux de secours s\'il y a mieux', () => {
  assert.deepEqual(pick([['CANAL+ HD', '2'], '|PL| ARTE', '|FR| ARTE FHD BACKUP', '|FR| ARTE SD']), [['Arte', '|FR| ARTE SD']])
})

test('premier démarrage : la version déjà préférée est gardée', () => {
  assert.deepEqual(pick(['|FR| TF1 FHD', '|FR| TF1 4K'], new Set(['live:|FR| TF1 4K'])), [['TF1', '|FR| TF1 4K']])
})

test('premier démarrage : sans chaîne connue, les premières de la liste', () => {
  const names = Array.from({ length: 40 }, (_, i) => `Radio ${i}`)
  assert.deepEqual(pick(['=== RADIOS ===', ...names]), names.slice(0, 24).map(n => [null, n]))
  assert.deepEqual(pick([]), [])
})
