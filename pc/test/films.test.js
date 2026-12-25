'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFilm, filmIndex, oneEach, versions, posterTags, shownName, saga } = require('../src/ui/films')

let n = 0
const film = (name, year = 0, category = 'a') => ({ key: `movie:${++n}`, name, year, category })
const read = (name, year) => { const r = readFilm(name, year); return [r.title, r.year, r.tags.join(' ')] }

test('titre d\'un film sans ses étiquettes ni son année', () => {
  assert.deepEqual(read('|FR| 4K Fast & Furious X (2023)'), ['Fast & Furious X', 2023, 'FR 4K'])
  assert.deepEqual(read('Fast & Furious X - 2023 VOSTFR'), ['Fast & Furious X', 2023, 'VOSTFR'])
  assert.deepEqual(read('FR - Le Prénom [HD]'), ['Le Prénom', 0, 'FR HD'])
  assert.deepEqual(read('Dune (MULTI 1080p) (2021)'), ['Dune', 2021, 'MULTI 1080P'])
  assert.deepEqual(read('Oppenheimer |VOSTFR|'), ['Oppenheimer', 0, 'VOSTFR'])
  assert.deepEqual(read('|FR| HD VOSTFR Alien'), ['Alien', 0, 'FR HD VOSTFR'])
  // Un nombre qui fait partie du titre y reste.
  assert.deepEqual(read('Blade Runner 2049', 2017), ['Blade Runner 2049', 2017, ''])
  assert.deepEqual(read('1917 (2019)'), ['1917', 2019, ''])
  assert.deepEqual(read('2012'), ['2012', 0, ''])
  assert.deepEqual(read('Oblivion 2013', 2013), ['Oblivion', 2013, ''])
  assert.deepEqual(read('IT - Chapter Two'), ['IT - Chapter Two', 0, ''])
  assert.deepEqual(read('Cam'), ['Cam', 0, ''])
  assert.deepEqual(read('Alien (Director\'s Cut)'), ["Alien (Director's Cut)", 0, ''])
})

test('une seule affiche par film, dans la version qui convient', () => {
  const list = [film('|FR| 4K Dune (2021)'), film('|FR| Seul'), film('|FR| FHD Dune', 2021), film('Dune VOSTFR (2021)'), film('|FR| Dune (1984)'), film('|PL| Dune (2021)')]
  const index = filmIndex(list)
  const names = (items, options) => oneEach(items, index, options).map(i => i.name)
  assert.deepEqual(names(list), ['|FR| FHD Dune', '|FR| Seul', '|FR| Dune (1984)'])
  assert.deepEqual(names(list, { quality: '4K' })[0], '|FR| 4K Dune (2021)')
  assert.deepEqual(names([list[3], list[0]], { first: true }), ['Dune VOSTFR (2021)'])
  assert.deepEqual(names([list[5], list[3]]), ['Dune VOSTFR (2021)'])
  assert.deepEqual(versions(list[0], index).map(v => v.label), ['VF Full HD', 'VF 4K', 'VOSTFR', 'PL'])
  assert.deepEqual(versions(list[1], index), [])
  assert.deepEqual(posterTags([list[0], list[2], list[3]]), ['VF', '4K'])
  assert.deepEqual(posterTags([list[3]]), ['VOSTFR'])
  assert.deepEqual(posterTags([list[1]]), ['VF'])
  assert.deepEqual(posterTags([list[5]]), ['PL'])
  assert.deepEqual(posterTags([film('Seul')]), [])
  assert.deepEqual(posterTags([film('|VIP| Seul TS')]), [])
})

test('nom propre d\'une affiche ; l\'année reste quand le fournisseur l\'écrit', () => {
  const shown = (...names) => shownName(names.map(n => film(...[n].flat())))
  assert.equal(shown('|FR| Dune : Deuxième partie'), 'Dune : Deuxième partie')
  assert.equal(shown('|FR| 4K Dune (1984) VOSTFR'), 'Dune (1984)')
  assert.equal(shown(['|FR| Seul', 2019]), 'Seul')
  assert.equal(shown(['|FR| FHD Dune', 2021], '|FR| Dune (2021)'), 'Dune (2021)')
  assert.equal(shown('1917 (2019)'), '1917 (2019)')
  assert.equal(shown('2012'), '2012')
  assert.equal(shown('[VF] Ma série'), 'Ma série')
})

test('sans année, un film rejoint son homonyme, sauf s\'il y en a plusieurs', () => {
  const list = [film('Heat'), film('|FR| Heat (1995)'), film('Le Roi Lion (1994)'), film('Le Roi Lion (2019)'), film('Le Roi lion')]
  const index = filmIndex(list)
  assert.equal(index.films.length, 4)
  assert.equal(index.of.get(list[0].key), index.of.get(list[1].key))
  // Deux versions de même nom gardent chacune leur bouton.
  const twins = [film('|FR| Taxi'), film('|FR| Taxi')]
  assert.deepEqual(versions(twins[0], filmIndex(twins)).map(v => v.label), ['VF', 'VF (2)'])
})

test('toute la saga, du plus ancien au plus récent', () => {
  const list = [
    ['Fast & Furious X', 2023], ['Fast and Furious 9', 2021], ['Fast & Furious : Tokyo Drift', 2006], ['|FR| 4K Fast & Furious X', 2023],
    ['Harry Potter à l\'école des sorciers', 2001], ['Harry Potter et la Chambre des secrets', 2002], ['Harry Potter et le Prisonnier d\'Azkaban', 2004],
    ['Taxi', 1998], ['Taxi 2', 2000], ['Taxi Driver', 1976], ['Mission : Impossible - Fallout', 2018], ['Mission : Impossible', 1996], ['Mission: Impossible 2', 2000], ['Mission', 1986],
    ['Very Bad Trip', 2009], ['Very Bad Cops', 2010], ['Dune : Deuxième partie', 2024], ['Dune', 2021], ['Le Parrain, 2e partie', 1974], ['Le Parrain', 1972],
    ['Rocky II', 1979], ['Rocky', 1976], ['300', 2006], ["300 : La naissance d'un empire", 2014], ['|PL| Rocky III', 1982], ['Moi, moche et méchant 2', 2013], ['Moi, moche et méchant', 2010], ['Moi, Daniel Blake', 2016],
    ['New York 1997', 1981], ['New York Melody', 2013], ['Spider-Man : No Way Home', 2021], ['Spider-Man 2', 2004],
  ].map(([name, year]) => film(name, year))
  const index = filmIndex(list)
  const of = name => saga(list.find(i => i.name === name), index).map(i => i.name)
  assert.deepEqual(of('Fast & Furious X'), ['Fast & Furious : Tokyo Drift', 'Fast and Furious 9'])
  assert.deepEqual(of('Harry Potter et la Chambre des secrets'), ['Harry Potter à l\'école des sorciers', 'Harry Potter et le Prisonnier d\'Azkaban'])
  assert.deepEqual(of('Taxi'), ['Taxi 2'])
  assert.deepEqual(of('Mission : Impossible'), ['Mission: Impossible 2', 'Mission : Impossible - Fallout'])
  assert.deepEqual(of('Very Bad Trip'), [])
  assert.deepEqual(of('Dune'), ['Dune : Deuxième partie'])
  assert.deepEqual(of('Le Parrain'), ['Le Parrain, 2e partie'])
  assert.deepEqual(of('Rocky'), ['Rocky II'])
  assert.deepEqual(of('300'), ["300 : La naissance d'un empire"])
  assert.deepEqual(of('Moi, moche et méchant'), ['Moi, moche et méchant 2'])
  assert.deepEqual(of('New York 1997'), [])
  assert.deepEqual(of('Spider-Man 2'), ['Spider-Man : No Way Home'])
  // Sans toutes les années, l'ordre des numéros.
  const taxis = [film('Taxi 10'), film('Taxi 2', 2000), film('Taxi'), film('Taxi 3')]
  assert.deepEqual(saga(taxis[2], filmIndex(taxis)).map(i => i.name), ['Taxi 2', 'Taxi 3', 'Taxi 10'])
})
