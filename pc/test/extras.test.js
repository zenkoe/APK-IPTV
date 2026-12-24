'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { daysLeft, inDays } = require('../src/ui/expiry')
const { surprises, draw } = require('../src/ui/surprise')
const { isForeign } = require('../src/ui/titles')
const { neighbours } = require('../src/library')
const { parseDetails } = require('../src/xtream')
const { Mini, spot } = require('../src/mini')

test('jours restants de l\'abonnement, d\'un jour du calendrier à l\'autre', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime()
  assert.equal(daysLeft(null, at(24, 9)), null)
  assert.equal(daysLeft(at(24, 23), at(24, 9)), 0)
  assert.equal(daysLeft(at(25, 0, 5), at(24, 23, 55)), 1)
  assert.equal(daysLeft(at(31, 8), at(24, 20)), 7)
  assert.equal(daysLeft(at(23, 8), at(24, 20)), -1)
  assert.deepEqual([-1, 0, 1, 5].map(inDays), ['terminé', "aujourd'hui", 'demain', 'dans 5 jours'])
})

const film = (id, rating, category = 'a', name = `|FR| Film ${id}`) => ({ key: `movie:${id}`, name, rating, category })
const pick = (movies, options) => surprises(movies, { started: () => false, foreign: isForeign, ...options }).map(m => m.key.slice(6))

test('au hasard : pas déjà vus, et bien notés', () => {
  const good = [1, 2, 3, 4, 5, 6].map(i => film(i, '7.5'))
  assert.deepEqual(pick([...good, film(7, '4.0'), film(8, null)], { started: m => m.key === 'movie:2' }), ['1', '3', '4', '5', '6'])
  // Trop peu de films bien notés, ou pas de notes : on élargit.
  assert.deepEqual(pick([film(1, '8'), ...[2, 3, 4, 5].map(i => film(i, '6.1')), film(6, '3')]), ['1', '2', '3', '4', '5'])
  assert.deepEqual(pick([film(1, null), film(2, null)]), ['1', '2'])
  assert.deepEqual(pick([film(1, '8')], { started: () => true }), [])
})

test('au hasard dans tout le catalogue : ni films pour adultes, ni films d\'autres pays', () => {
  const names = { a: '|FR| ACTION', x: 'XXX', y: 'FOR ADULTS', z: 'Films +18', t: '|TR| FILMLER', v: 'VOD' }
  const movies = [film(1, null), film(2, null, 'x', 'Rien'), film(3, null, 'y', 'Rien'), film(4, null, 'z', 'Rien'), film(5, null, 't', 'Ayla'), film(6, null, 'v', '[VF] Rhino'), film(7, null, 'v', 'EN - Rhino')]
  assert.deepEqual(pick(movies, { names, everywhere: true }), ['1', '6'])
  assert.deepEqual(pick([movies[4]], { names, everywhere: true }), ['5']) // un catalogue entièrement étranger
  assert.deepEqual(pick([movies[1]], { names, everywhere: false }), ['2']) // catégorie choisie par l'utilisateur
})

test('tirage sans doublon', () => {
  const list = Array.from({ length: 50 }, (_, i) => i)
  assert.equal(new Set(draw(list, 20)).size, 20)
  assert.deepEqual(draw(list, 99).sort((a, b) => a - b), list)
  assert.deepEqual(draw([1, 2, 3], 3, () => 0), [1, 3, 2])
  assert.equal(list.length, 50)
})

test('dernière chaîne : mes chaînes, sinon sa catégorie, sinon elle seule', () => {
  const c = (id, category = 'a') => ({ key: `live:${id}`, category })
  const all = [c(1), c(2, 'b'), c(3), c(4)]
  assert.deepEqual(neighbours(c(3), [c(9), c(3)], all), { items: [c(9), c(3)], index: 1 })
  assert.deepEqual(neighbours(c(3), [c(3)], all), { items: [c(1), c(3), c(4)], index: 1 })
  assert.deepEqual(neighbours(c(7), [c(9)], all), { items: [c(7)], index: 0 })
})

test('bande-annonce : identifiant ou adresse', () => {
  const trailer = youtube_trailer => parseDetails({ info: { youtube_trailer } }).trailer
  for (const given of ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtu.be/dQw4w9WgXcQ', 'http://www.youtube.com/embed/dQw4w9WgXcQ?rel=0']) assert.equal(trailer(given), 'dQw4w9WgXcQ')
  for (const bad of ['', null, 'null', [], 'https://www.youtube.com/', 'https://exemple.fr/film.mp4']) assert.equal(trailer(bad), null)
})

test('page de la bande-annonce : comprise par les vieux boîtiers, et prête à recevoir la vidéo', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/trailer.html'), 'utf8')
  assert.equal(page.split('/*DATA*/null').length, 2)
  const script = page.slice(page.lastIndexOf('<script>') + 8, page.lastIndexOf('</script>'))
  new Function('YT', 'document', 'location', 'window', 'return () => {' + script + '}') // se lit sans erreur
  assert.doesNotMatch(script, /=>|\b(?:let|const|async)\b|`|\?\./)
})

test('mini-fenêtre : place retenue si elle est encore à l\'écran', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 }, size = { width: 496, height: 309 }
  assert.deepEqual(spot(undefined, area, size), { x: 1408, y: 715, ...size })
  const kept = { x: 20, y: 30, width: 600, height: 380 }
  assert.deepEqual(spot(kept, area, size), kept)
  assert.deepEqual(spot({ ...kept, x: 2500 }, area, size), spot(undefined, area, size)) // écran débranché
})

test('mini-fenêtre : tout revient en place', async () => {
  const calls = []
  const big = { x: 50, y: 40, width: 1280, height: 800 }
  let bounds = big, full = true, maximized = true
  const window = {
    getNormalBounds: () => (bounds === big ? big : bounds), getBounds: () => bounds, getContentBounds: () => ({ ...bounds, height: bounds.height - 30 }),
    isMaximized: () => maximized, unmaximize: () => { maximized = false }, maximize: () => { maximized = true }, isDestroyed: () => false,
    isFullScreen: () => full, setFullScreen: on => { full = on }, once: (_name, f) => f(), setBounds: b => { bounds = b },
    setMinimumSize: (...s) => calls.push(s), setMaximizable: on => calls.push(on), setAlwaysOnTop: on => calls.push(on),
  }
  let kept
  const mini = new Mini({ window, area: () => ({ x: 0, y: 0, width: 1920, height: 1040 }), saved: () => kept, keep: b => { kept = b }, minimum: [820, 520] })
  await mini.enter()
  assert.deepEqual([mini.on, full, maximized, bounds], [true, false, false, { x: 1424, y: 724, width: 480, height: 300 }])
  mini.leave()
  assert.deepEqual([mini.on, maximized, bounds, kept.width], [false, true, big, 480])
  assert.deepEqual(calls, [[320, 200], false, true, false, true, [820, 520]])
})
