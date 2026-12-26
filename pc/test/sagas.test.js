'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { filmIndex } = require('../src/ui/films')
const { sagaKey, readSagas, placeOf, storyline } = require('../src/ui/sagas')
const list = require('../src/sagas.json')

const table = readSagas(list)
let n = 0
const film = (name, year = 0, tmdb) => ({ key: `movie:${++n}`, name, year, category: 'a', tmdb })
const place = (name, year, tmdb) => { const p = placeOf(filmIndex([film(name, year, tmdb)]).films[0], table); return p ? `${p.saga.name} ${p.rank + 1}` : '-' }

test('les façons d\'écrire un numéro ou un épisode se valent', () => {
  assert.equal(sagaKey('Star Wars, épisode IV : Un nouvel espoir'), 'star wars 4 un nouvel espoir')
  assert.equal(sagaKey('Hunger Games : La Révolte, 1re partie'), 'hunger games la revolte 1')
  assert.equal(sagaKey('Hunger Games - La Révolte : Partie 1'), 'hunger games la revolte 1')
  assert.equal(sagaKey('Les Gardiens de la Galaxie Vol. 2'), 'gardiens de la galaxie 2')
  assert.equal(sagaKey('X'), '10')
})

test('chaque film est reconnu comme les fournisseurs l\'écrivent, et pas un autre du même nom', () => {
  const lines = fs.readFileSync(path.join(__dirname, 'titres-sagas.txt'), 'utf8').trim().split(/\r?\n/).map(l => l.split(';'))
  assert.ok(lines.length > 500)
  assert.deepEqual(lines.map(([name, year]) => `${name};${year};${place(name, Number(year))}`), lines.map(l => l.join(';')))
  // Avec son année, chacun des films connus.
  const found = new Set(lines.filter(l => Number(l[1])).map(l => l[2]))
  assert.deepEqual(list.flatMap(s => s.films.map((_, i) => `${s.name} ${i + 1}`)).filter(p => !found.has(p)), [])
})

test('le numéro TMDB du fournisseur suffit, et passe avant le nom', () => {
  assert.equal(place('Gwiezdne wojny', 0, '11'), 'Star Wars 7')
  assert.equal(place('La Guerre des étoiles', 0, '999999'), '-')
  assert.equal(place('Un titre quelconque', 0, '140607'), 'Star Wars 11')
})

test('une saga dans l\'ordre des sorties et dans celui de l\'histoire', () => {
  const films = [film('|FR| Star Wars : Episode IV - Un nouvel espoir (1977)'), film('|FR| 4K Star Wars : Episode I - La Menace fantôme', 1999), film('|FR| Rogue One: A Star Wars Story (2016)'), film('|FR| Star Wars : Les Ewoks'),
    film('|FR| HD Star Wars : Episode I - La Menace fantôme', 1999), film('|PL| Star Wars : Episode V - The Empire Strikes Back (1980)'), film('|EN| Star Wars 4 (1977)'), film('|FR| Mission : Impossible', 1996)]
  const index = filmIndex(films, {})
  const places = items => items.map(i => films.indexOf(i))
  const line = storyline(films[2], index, table, null)
  assert.equal(line.name, 'Star Wars')
  // En français, dans la meilleure version, et sans celui qui n'est qu'en polonais ni le même film sous un autre titre.
  assert.deepEqual(places(line.story), [4, 2, 0])
  assert.deepEqual(places(line.released), [0, 4, 2])
  assert.deepEqual(places(line.loose), [])
  // Le film affiché reste dans la version ouverte, et ceux dont on ignore la place suivent.
  const other = storyline(films[1], index, table, null)
  assert.deepEqual([other.story, other.loose, other.released].map(places), [[1, 2, 0], [3], [0, 1, 2, 3]])
  assert.equal(storyline(films[7], index, table, null), null)
  assert.equal(storyline(film('Ailleurs'), index, table, null), null)
})

test('pas de choix quand l\'histoire suit les sorties', () => {
  const films = [film('Iron Man (2008)'), film('Iron Man 2 (2010)'), film('Avengers (2012)'), film('Predator (1987)')]
  const index = filmIndex(films)
  const line = storyline(films[1], index, table)
  assert.deepEqual([line.name, line.story, line.released], ['Univers Marvel', null, films.slice(0, 3)])
  assert.deepEqual(storyline(films[3], index, table).released, [films[3]])
})
