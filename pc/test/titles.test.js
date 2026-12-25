'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cleanName, readableDuration, secondsOf, episodeTitle, nextEpisode, nextSpot } = require('../src/ui/titles')

test('les étiquettes du fournisseur sortent du titre', () => {
  const clean = name => { const { tags, title } = cleanName(name); return `${tags}/${title}` }
  assert.equal(clean('|FR| 4k Fast & Furious X'), 'FR,4K/Fast & Furious X')
  assert.equal(clean('|FR| Mustapha El Atrassi - Game Over'), 'FR/Mustapha El Atrassi - Game Over')
  assert.equal(clean('|FR|FHD|= TF1'), 'FR,FHD/TF1')
  assert.equal(clean('[VF] Rhino'), 'VF/Rhino')
  assert.equal(clean('FR | Rédemption'), 'FR/Rédemption')
  for (const name of ['300', 'RHINO', "Avatar : la voie de l'eau", 'It', '4K', '|FR|', 'Up', '300 | Director', 'HDR', 'Se7en']) assert.equal(clean(name), `/${name}`)
})

test('durée et titre d\'épisode lisibles', () => {
  assert.equal(readableDuration('02:20:56'), '2 h 20')
  assert.equal(readableDuration('00:45:10'), '45 min')
  assert.equal(readableDuration('120 min'), '120 min')
  assert.deepEqual(['02:20:56', '0:45:10', '120 min', null].map(secondsOf), [8456, 2710, 0, 0])
  assert.equal(episodeTitle('Ma série - S01E03 - Le retour', 3), 'Le retour')
  assert.equal(episodeTitle('|FR| Ma série (2024) S01 E03', 3), 'Épisode 3')
  assert.equal(episodeTitle('Le retour', 3), 'Le retour')
})

test('épisode proposé', () => {
  const seasons = [{ number: 1, episodes: [{ id: 1 }, { id: 2 }] }, { number: 2, episodes: [{ id: 3 }] }]
  const next = states => { const n = nextEpisode(seasons, e => states[e.id] ?? { position: 0, watched: false }); return `${n.season}/${n.episode.id}` }
  const seen = { position: 0, watched: true }, started = { position: 5, watched: false }
  assert.equal(next({}), '1/1')
  assert.equal(next({ 1: seen }), '1/2')
  assert.equal(next({ 1: seen, 2: seen }), '2/3')
  assert.equal(next({ 1: seen, 2: started }), '1/2')
  assert.equal(next({ 3: seen }), '2/3')
  assert.equal(nextEpisode([], () => seen), null)
})

test('flèches : même ligne de côté, élément le plus proche de haut en bas', () => {
  const box = (left, top, width = 100, height = 100) => ({ left, top, right: left + width, bottom: top + height })
  const grid = [box(0, 0), box(110, 0), box(0, 110), box(110, 110), box(110, 400)]
  const go = (i, key) => nextSpot(grid[i], grid.map((s, j) => (j === i ? box(-9999, -9999, 0, 0) : s)), key)
  assert.equal(go(0, 'ArrowRight'), 1)
  assert.equal(go(0, 'ArrowDown'), 2)
  assert.equal(go(3, 'ArrowLeft'), 2)
  assert.equal(go(1, 'ArrowRight'), -1)
  assert.equal(go(2, 'ArrowDown'), 4) // décalé, mais seul en dessous
  assert.equal(nextSpot(grid[0], [box(70, 5, 20, 20), box(110, 0)], 'ArrowRight'), 1) // l'étoile posée sur l'affiche ne compte pas
  assert.equal(nextSpot(box(0, 0, 100, 300), [box(120, 0, 100, 160), box(120, 170, 100, 60)], 'ArrowRight'), 0) // grande tuile : la première à côté
})
