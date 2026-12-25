'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { seenFilms, seenSeries, finished } = require('../src/ui/seen')

test('films déjà vus : le dernier vu en premier, même sans date', () => {
  const films = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, key: `movie:${id}` }))
  const watched = { 'movie:d': true, 'episode:1': true, 'movie:b': true, 'movie:e': 1766000000000, 'movie:a': 1767000000000, 'movie:parti': 1767000000001 }
  assert.deepEqual(seenFilms(films, watched).map(f => f.id), ['a', 'e', 'b', 'd'])
  assert.deepEqual(seenFilms(films, {}), [])
})

test('séries déjà vues : dès un épisode vu, et finies quand tous le sont', () => {
  const series = ['x', 'y', 'z', 'jamais'].map(id => ({ id, key: `series:${id}` }))
  const episodes = { x: ['1', '2'], y: ['3', '4'], z: ['5'] }
  const watched = { 'episode:1': 1767000000000, 'episode:3': 1766000000000, 'episode:4': 1768000000000, 'movie:5': true }
  assert.deepEqual(seenSeries(series, episodes, watched).map(s => s.id), ['y', 'x'])
  assert.deepEqual(['x', 'y', 'z', 'jamais'].map(id => finished(episodes[id], watched)), [false, true, false, false])
  assert.equal(finished([], watched), false)
})
