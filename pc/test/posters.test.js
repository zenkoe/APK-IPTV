'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { POSTER_COLORS, posterOf } = require('../src/ui/posters')

test('la même affiche pour toutes les versions d\'un titre, sur PC et sur la télé', () => {
  // Mêmes valeurs dans PosterTest.kt.
  const colors = { 'Dune (2021)': 2, 'DUNE': 2, 'Les Falaises': 5, 'Série démo': 8, 'Horizon lointain (2016)': 2, 'Fast & Furious': 6, 'Fast and Furious': 6, 'مسلسل': 2, '…': 6, '': 0 }
  assert.deepEqual(Object.fromEntries(Object.keys(colors).map(n => [n, posterOf(n).color])), colors)
  assert.equal(POSTER_COLORS.length, 10)
})

test('titre et année séparés, taille selon la longueur', () => {
  const read = name => { const { title, year, size } = posterOf(name); return [title, year, Math.round(size * 10) / 10] }
  assert.deepEqual(read('Dune (2021)'), ['Dune', '2021', 18])
  assert.deepEqual(read('2012'), ['2012', '', 18])
  assert.deepEqual(read('(2008)'), ['(2008)', '', 18])
  assert.deepEqual(read('Horizon lointain (2016)'), ['Horizon lointain', '2016', 14])
  assert.deepEqual(read("Avatar : La Voie de l'eau"), ["Avatar : La Voie de l'eau", '', 11.5])
  assert.deepEqual(read('Le Seigneur des anneaux : Le Retour du roi (2003)'), ['Le Seigneur des anneaux : Le Retour du roi', '2003', 10])
  assert.deepEqual(read('Anticonstitutionnellement'), ['Anticonstitutionnellement', '', 6.5]) // le mot entier tient en largeur
  assert.deepEqual(read('INTERSTELLAR'), ['INTERSTELLAR', '', 10.7])
})
