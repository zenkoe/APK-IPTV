'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { addWatch, watchedSeries, WatchTimer, retro, spent } = require('../src/ui/retro')

const item = (kind, id) => ({ kind, key: `${kind}:${id}`, name: `${kind} ${id}`, image: null })
const at = (y, m, d, h) => new Date(y, m - 1, d, h).getTime()

test('temps regardé : sans les pauses, les coupures ni le zapping', () => {
  let now = 1_000_000
  const saved = []
  const timer = new WatchTimer(e => saved.push([e.item.key, e.seconds, e.episode]), () => now)
  const watch = (item, key, from, seconds) => { for (let i = 0; i <= seconds; i++) { timer.tick(item, key, from + i); now += 1000 } }
  watch(item('live', 1), 'live:1', 0, 30) // on ne fait que passer
  watch(item('live', 2), 'live:2', 0, 90)
  now += 3_600_000 // une heure en pause
  watch(item('live', 2), 'live:2', 90, 40)
  timer.stop()
  assert.deepEqual(saved, [['live:2', 60, false], ['live:2', 60, false], ['live:2', 10, false]])
  saved.length = 0
  // L'épisode compte une fois, même repris le lendemain.
  watch(item('series', 3), 'episode:9', 0, 310)
  timer.stop()
  watch(item('series', 3), 'episode:9', 310, 70)
  timer.stop()
  assert.equal(saved.reduce((s, e) => s + e[1], 0), 380)
  assert.equal(saved.filter(e => e[2]).length, 1)
})

test('bilan de l\'année', () => {
  const stats = {}
  addWatch(stats, { item: item('movie', 1), seconds: 6000 }, at(2027, 3, 1, 21))
  addWatch(stats, { item: item('movie', 2), seconds: 300 }, at(2027, 3, 1, 22))
  addWatch(stats, { item: item('series', 1), seconds: 2400, episode: true }, at(2027, 3, 2, 20))
  addWatch(stats, { item: item('series', 1), seconds: 2400, episode: true }, at(2027, 3, 2, 21))
  addWatch(stats, { item: item('live', 7), seconds: 3000 }, at(2027, 3, 3, 1))
  addWatch(stats, { item: item('live', 7), seconds: 60 }, at(2028, 1, 1, 1))
  const r = retro(stats[2027])
  assert.deepEqual([r.total, r.live, r.movie, r.series, r.days, r.moment], [14100, 3000, 6300, 4800, 3, 'le soir'])
  assert.deepEqual([r.movies, r.episodes, r.channels], [1, 2, 1])
  assert.deepEqual(r.best, { day: '2027-03-01', seconds: 6300 })
  assert.deepEqual(r.top.movie.map(i => i.name), ['movie 1', 'movie 2'])
  assert.equal(retro(stats[2028]).total, 60)
  assert.equal(retro(undefined), null)
  assert.deepEqual([2700, 7500, 7200, 475_200].map(spent), ['45 min', '2 h 05', '2 h', '132 h'])
})

test('les titres les moins regardés laissent leur place', () => {
  const stats = {}
  for (let i = 1; i <= 401; i++) addWatch(stats, { item: item('movie', i), seconds: 60 + (i === 401 ? 0 : i) }, at(2027, 3, 1, 21))
  const { items } = stats[2027]
  assert.equal(Object.keys(items).length, 300)
  assert.ok(items['movie:401'] && items['movie:400'] && !items['movie:1'])
})

test('séries regardées, toutes années confondues', () => {
  const stats = {}
  for (const [key, kind, year] of [['series:7', 'series', 2025], ['movie:7', 'movie', 2025], ['series:9', 'series', 2026]]) addWatch(stats, { item: { key, kind, name: key }, seconds: 400, episode: true }, new Date(year, 5, 1).getTime())
  assert.deepEqual(watchedSeries(stats), ['7', '9'])
  assert.deepEqual(watchedSeries({}), [])
})
