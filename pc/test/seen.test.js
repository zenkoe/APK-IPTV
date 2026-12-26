'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { seenFilms, seenSeries, seenElsewhere, oneVersion, finished, upNext, newCount, toResume, unfinished } = require('../src/ui/seen')

test('films déjà vus : le dernier vu en premier, même sans date', () => {
  const films = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, key: `movie:${id}` }))
  const watched = { 'movie:d': true, 'episode:1': true, 'movie:b': true, 'movie:e': 1766000000000, 'movie:a': 1767000000000, 'movie:parti': 1767000000001 }
  assert.deepEqual(seenFilms(films, watched).map(f => f.id), ['a', 'e', 'b', 'd'])
  assert.deepEqual(seenFilms(films, {}), [])
})

test('séries déjà vues : dès un épisode vu, et finies quand tous le sont', () => {
  const series = ['x', 'y', 'z', 'jamais'].map(id => ({ id, key: `series:${id}` }))
  const episodes = { x: { ids: ['1', '2'] }, y: { ids: ['3', '4'] }, z: { ids: ['5'] } }
  const watched = { 'episode:1': 1767000000000, 'episode:3': 1766000000000, 'episode:4': 1768000000000, 'movie:5': true }
  assert.deepEqual(seenSeries(series, episodes, watched).map(s => s.id), ['y', 'x'])
  assert.deepEqual(['x', 'y', 'z', 'jamais'].map(id => finished(episodes[id], watched)), [false, true, false, false])
  assert.equal(finished({ ids: [] }, watched), false)
})

/** Avancement d'après les épisodes vus, et ceux en cours. */
const progressOf = (watched, positions = {}) => key => ({ position: positions[key] ?? 0, watched: !positions[key] && Boolean(watched[key]) })

test('petit chiffre : les nouveaux épisodes pas encore vus d\'une série à finir', () => {
  const serie = { ids: ['1', '2', '3', '4'], codes: ['1-1', '1-2', '2-1', '2-2'], unopened: ['2-1', '2-2'] }
  const count = (watched, positions, more) => newCount({ ...serie, ...more }, progressOf(Object.fromEntries(watched.map(e => [`episode:${e}`, 1])), positions))
  assert.equal(count([1, 2]), 2)
  assert.equal(count([1, 2, 3]), 1)
  assert.equal(count([1, 2], { 'episode:3': 60 }), 1) // commencé : on l'a trouvé
  assert.equal(count([1, 2, 3, 4]), 0)
  assert.equal(count([]), 0) // jamais regardée
  assert.equal(count([1, 2], {}, { off: true }), 0)
  assert.equal(count([1, 2], {}, { unopened: [] }), 0)
  assert.equal(count([1, 2], {}, { unopened: ['2-2', '9-9'] }), 1) // épisode disparu depuis
  assert.equal(count([1, 2], {}, { also: new Map([['2-1', ['episode:80']]]) }), 1) // vu dans une autre version
  assert.equal(newCount(undefined, progressOf({})), 0)
})

test('prochain épisode : celui en cours, sinon celui qui suit le dernier vu', () => {
  const serie = { ids: ['1', '2', '3', '4'], codes: ['1-1', '1-2', '2-1', '2-2'] }
  const next = (watched, positions, more) => upNext({ ...serie, ...more }, progressOf(Object.fromEntries(watched.map(e => [`episode:${e}`, 1])), positions))
  assert.deepEqual(next([1, 2]), { season: 2, number: 1, left: 2, ratio: 0.5 })
  assert.deepEqual(next([1], { 'episode:3': 60 }), { season: 2, number: 1, left: 2, ratio: 0.25 })
  assert.deepEqual(next([3]), { season: 2, number: 2, left: 1, ratio: 0.25 }) // commencée à la saison 2 : on continue de là
  assert.deepEqual([next([]), next([1, 2, 3, 4]), next([4]), next([1], {}, { off: true }), next([1], {}, { codes: null }), upNext(undefined, () => {})], [null, null, null, null, null, null])
})

test('séries à finir : la dernière regardée d\'abord, sans les terminées ni celles qu\'on ne suit plus', () => {
  const series = ['a', 'b', 'c', 'finie', 'stop', 'jamais'].map(id => ({ id, key: `series:${id}` }))
  const episodes = Object.fromEntries(series.slice(0, 5).map(({ id }) => [id, { ids: [`${id}1`, `${id}2`], codes: ['1-1', '1-2'], off: id === 'stop' }]))
  const watched = { 'episode:a1': 5, 'episode:b1': 9, 'episode:finie1': 7, 'episode:finie2': 8, 'episode:stop1': 9 }
  const progress = progressOf(watched, { 'episode:c1': 120 })
  assert.deepEqual(unfinished(series, episodes, progress, watched, [{ key: 'series:c' }, { key: 'movie:x' }]).map(s => s.id), ['c', 'b', 'a'])
})

test('tuile « Reprendre » : le dernier titre qu\'on peut vraiment reprendre', () => {
  const item = (kind, id) => ({ kind, id, key: `${kind}:${id}` })
  const episodes = { x: { ids: ['1', '2', '3'], codes: ['1-1', '1-2', '1-3'] }, finie: { ids: ['9'], codes: ['1-1'] } }
  const recents = [item('live', 'tf1'), item('movie', 'vu'), item('series', 'finie'), item('series', 'inconnue'), item('series', 'x'), item('movie', 'a')]
  const at = (watched, positions) => { const p = progressOf(watched, positions); return toResume(recents, episodes, key => ({ ...p(key), ratio: (positions[key] ?? 0) / 100 })) }
  const seen = { 'movie:vu': 1, 'episode:9': 1, 'episode:1': 1 }
  const both = at(seen, { 'movie:a': 40, 'episode:2': 25 })
  assert.deepEqual([both.item.key, both.next.number, both.position, both.ratio], ['series:x', 2, 25, 0.25])
  assert.deepEqual([at(seen, {}).next.number, at(seen, {}).ratio], [2, 0]) // épisode suivant, pas encore commencé
  assert.deepEqual(at({ 'movie:vu': 1 }, { 'movie:a': 40 }), { item: recents[5], next: null, position: 40, ratio: 0.4 })
  assert.equal(at({ 'movie:vu': 1 }, {}), null)
})

test('série en VF et en VOSTFR : une seule fois, dans la dernière version regardée, sans oublier ce qu\'on a vu dans l\'autre', () => {
  const codes = ['1-1', '1-2', '1-3']
  const episodes = { vf: { ids: ['1', '2', '3'], codes }, vost: { ids: ['11', '12', '13'], codes }, autre: { ids: ['9'], codes: ['1-1'] } }
  const versionsOf = id => (id === 'autre' ? ['autre'] : ['vf', 'vost', 'jamais ouverte'])
  const series = ['vf', 'vost', 'autre'].map(id => ({ id, key: `series:${id}` }))
  const watched = { 'episode:1': 5, 'episode:2': 6, 'episode:12': 7 }
  const recents = [{ key: 'series:vost' }, { key: 'series:vf' }]
  const mine = oneVersion(episodes, versionsOf, watched, recents)
  assert.deepEqual(Object.keys(mine).sort(), ['autre', 'vost'])
  const next = more => upNext(oneVersion(episodes, versionsOf, { ...watched, ...more }, recents).vost, progressOf({ ...watched, ...more }))
  assert.deepEqual([next().number, next().left], [3, 1]) // le premier n'a été vu qu'en VF
  assert.equal(next({ 'episode:3': 8 }), null)
  assert.deepEqual([finished(mine.vost, watched), finished(mine.vost, { ...watched, 'episode:13': 8 })], [false, true])
  assert.deepEqual(unfinished(series, mine, progressOf(watched), watched, recents).map(s => s.id), ['vost'])
  assert.deepEqual(seenSeries(series, mine, watched).map(s => s.id), ['vost'])
  // Passé en VOSTFR sans y avoir encore fini d'épisode : la série reste dans « Déjà vues ».
  assert.deepEqual(seenSeries(series, oneVersion(episodes, versionsOf, { 'episode:1': 5 }, recents), { 'episode:1': 5 }).map(s => s.id), ['vost'])
  assert.deepEqual([...seenElsewhere('vf', ['vf', 'vost'], episodes, watched)], [['1-2', ['episode:12']]])
  // Celle qu'on ne suit plus laisse la place à l'autre.
  assert.deepEqual(Object.keys(oneVersion({ ...episodes, vost: { ...episodes.vost, off: true } }, versionsOf, watched, recents)).sort(), ['autre', 'vf'])
})
