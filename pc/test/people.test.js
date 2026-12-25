'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { People, photoOf, parseNames, parseCast, parseSearch, parseWorks } = require('../src/people')
const { filmIndex } = require('../src/ui/films')
const { titleTable, filmography, castNames, initials, otherPhoto, samePerson, toggleActor, renewActor, newWorks } = require('../src/ui/actors')

const row = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { value: String(v) }]))
const entity = id => `http://www.wikidata.org/entity/${id}`

test('noms des acteurs donnés par le fournisseur', () => {
  assert.deepEqual(castNames('Vin Diesel, Jason Momoa (Dante) ,  vin diesel, , 12'), ['Vin Diesel', 'Jason Momoa'])
  assert.deepEqual(castNames(null), [])
  assert.deepEqual(castNames('Omar Sy / Ludivine Sagnier'), ['Omar Sy', 'Ludivine Sagnier'])
})

test('photo de Wikimedia, à la bonne taille', () => {
  // Adresses relevées sur Wikimedia.
  const direct = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f3/Vin_Diesel_2013.jpg/250px-Vin_Diesel_2013.jpg'
  assert.equal(photoOf('http://commons.wikimedia.org/wiki/Special:FilePath/Vin%20Diesel%202013.jpg'), direct)
  assert.equal(otherPhoto(direct), 'https://commons.wikimedia.org/wiki/Special:FilePath/Vin_Diesel_2013.jpg?width=250')
  assert.equal(photoOf('http://commons.wikimedia.org/wiki/Special:FilePath/Signature.svg'), null)
  assert.equal(photoOf(undefined), null)
})

test('chaque nom retrouve la personne la plus connue, dans l\'ordre du fournisseur', () => {
  const rows = [row({ name: 'Chris Evans', p: entity('Q1'), known: 12 }), row({ name: 'Chris Evans', p: entity('Q2'), known: 90, photo: 'http://commons.wikimedia.org/wiki/Special:FilePath/C.jpg' })]
  assert.deepEqual(parseNames(rows, ['Inconnu Total', 'Chris Evans']).map(p => [p.id, p.name, Boolean(p.photo)]), [[null, 'Inconnu Total', false], ['Q2', 'Chris Evans', true]])
  assert.deepEqual(parseCast([row({ p: entity('Q3'), pLabel: 'Q3', known: 9 }), row({ p: entity('Q4'), pLabel: 'B', known: 5 }), row({ p: entity('Q5'), pLabel: 'A', known: 1, rank: 1 })]).map(p => p.name), ['A', 'B'])
})

test('recherche : les plus connus d\'abord, par le nom, le surnom ou le nom de famille', async () => {
  const start = [row({ p: entity('Q1'), pLabel: 'Bebel Gilberto', known: 20 }), row({ p: entity('Q2'), pLabel: 'Jean-Paul Belmondo', known: 70 })]
  assert.deepEqual(parseSearch(start, [], 'bebel').map(p => p.name), ['Jean-Paul Belmondo', 'Bebel Gilberto'])
  const text = [row({ p: entity('Q3'), pLabel: 'Georges Méliès', known: 90 }), row({ p: entity('Q2'), pLabel: 'Jean-Paul Belmondo', known: 70 })]
  assert.deepEqual(parseSearch(start.slice(1), text, 'belmon').map(p => p.name), ['Jean-Paul Belmondo'])
  // L'une des deux questions peut échouer.
  const people = new People(async (url, { body }) => { const start = body.includes('EntitySearch'); return { ok: start, status: 500, json: async () => ({ results: { bindings: [row({ p: entity('Q2'), pLabel: 'Omar Sy', known: 9 })] } }) } })
  assert.deepEqual((await people.search('Omar  SY')).map(p => p.id), ['Q2'])
  // Et l'une peut traîner : on n'attend pas sans fin.
  const slow = new People((url, options) => (options.body.includes('EntitySearch') ? people.fetch(url, options) : new Promise(() => {})))
  assert.deepEqual((await slow.search('omar sy')).map(p => p.id), ['Q2'])
})

test('filmographie, du plus récent au plus ancien, sans les épisodes seuls', () => {
  const works = parseWorks([
    row({ w: entity('Q10'), fr: 'Riddick', year: 2013, types: entity('Q11424') }),
    row({ w: entity('Q11'), fr: 'Fast & Furious X', en: 'Fast X', year: 2023, movie: 385687, types: entity('Q11424') }),
    row({ w: entity('Q12'), en: 'Une série', year: 2016, show: 5, types: `${entity('Q5398426')} ${entity('Q1')}` }),
    row({ w: entity('Q13'), fr: 'Un épisode', year: 2020, types: entity('Q21191270') }),
    row({ w: entity('Q14'), types: entity('Q11424') }),
    row({ w: entity('Q15'), fr: 'Un sketch', year: 2011, types: entity('Q110039749') }),
    row({ w: entity('Q16'), fr: 'Projet sans date', types: entity('Q11424') }),
    row({ w: entity('Q17'), fr: 'Riddick', year: 2013, movie: 87421, types: entity('Q11424') }),
    row({ w: entity('Q18'), fr: 'Projet annoncé', movie: 9, types: entity('Q18011172') }),
  ])
  assert.deepEqual(works.map(w => [w.title, w.year, w.series, w.tmdb]), [['Fast & Furious X', 2023, false, '385687'], ['Une série', 2016, true, '5'], ['Riddick', 2013, false, null], ['Projet annoncé', 0, false, '9']])
  assert.deepEqual(works[0].titles, ['Fast & Furious X', 'Fast X'])
})

test('une question n\'est posée qu\'une fois, sauf après une panne', async () => {
  let asked = 0, down = true
  const people = new People(async (url, { body }) => { asked++; assert.match(new URLSearchParams(body).get('query'), /wd:Q42/); return { ok: !down, status: 500, json: async () => ({ results: { bindings: [] } }) } })
  await assert.rejects(people.works('Q42'))
  down = false
  assert.deepEqual(await people.works('Q42'), [])
  await people.works('Q42')
  assert.equal(asked, 2)
  assert.deepEqual(await people.works('Q42 } DROP'), [])
  assert.deepEqual(await people.search('ab'), [])
})

let n = 0
const item = (kind, name, more = {}) => ({ kind, key: `${kind}:${++n}`, name, year: 0, category: 'a', ...more })
const catalog = items => { const index = filmIndex(items); return { index, table: titleTable(index) } }

test('les titres d\'un acteur sont retrouvés dans le catalogue', () => {
  const movies = [item('movie', '|FR| 4K Fast & Furious X (2023)'), item('movie', '|FR| HD Fast & Furious X'), item('movie', '|FR| Dune : Première partie (2021)'), item('movie', '|FR| Dune (1984)'),
    item('movie', 'Autre titre', { tmdb: '77' }), item('movie', '|FR| Petit film', { people: 'Jean Dupont, Vin Diesel' }), item('movie', '|FR| Rien à voir', { people: 'Gavin Dieselin' })]
  const series = [item('series', '|FR| Fast & Furious : Les Espions (2019)'), item('series', '|FR| Dune (2021)')]
  const work = (title, year, more = {}) => ({ title, titles: [title], year, series: false, tmdb: null, ...more })
  const found = filmography([work('Fast X', 2023, { titles: ['Fast X', 'Fast and Furious X'] }), work('Dune', 2021), work('Exact', 2001, { tmdb: '77' }), work('Absent', 1999)], 'Vin Diesel', { movie: catalog(movies), series: catalog(series) })
  assert.deepEqual(found.movie.map(f => f.title), ['Fast & Furious X', 'Dune : Première partie', 'Autre titre', 'Petit film'])
  assert.deepEqual(found.series, [])
  assert.deepEqual(found.missing.map(w => w.title), ['Absent'])
})

test('initiales à la place d\'une photo', () => {
  assert.equal(initials('Vin Diesel'), 'VD')
  assert.equal(initials('Louis de Funès'), 'LF')
  assert.equal(initials('Zendaya'), 'Z')
})

test('acteurs préférés : ajouter, retirer, et compléter celui dont on n\'avait que le nom', () => {
  const vin = { id: 'Q178166', name: 'Vin Diesel', photo: 'v.jpg' }, omar = { id: null, name: 'Omar Sy', photo: null }
  let mine = toggleActor(toggleActor([], vin), omar)
  assert.deepEqual(mine, [vin, omar])
  assert.ok(samePerson({ id: null, name: 'VIN DIESEL' }, vin))
  assert.ok(!samePerson({ id: 'Q1', name: 'Vin Diesel' }, vin)) // un homonyme
  mine = renewActor(mine, { id: 'Q357387', name: 'Omar Sy', photo: 'o.jpg', autre: 1 })
  assert.deepEqual(mine[1], { id: 'Q357387', name: 'Omar Sy', photo: 'o.jpg' })
  assert.deepEqual(renewActor(mine, omar), mine) // une panne n'efface rien
  assert.deepEqual(toggleActor(mine, { id: null, name: 'Vin Diesel' }).map(a => a.name), ['Omar Sy'])
})

test('nouveaux titres d\'un acteur : ni la première fois, ni pour une version de plus, ni pour un vieux titre', () => {
  const of = (...items) => ({ movie: filmIndex(items.map(([name, added], i) => ({ key: `movie:${name}${i}`, name, added }))).films, series: [] })
  const first = newWorks(undefined, of(['|FR| Fast X', 100], ['|FR| Dune', 100]), 0)
  assert.deepEqual(first, { known: ['movie:fast x', 'movie:dune'], fresh: [] })
  const next = newWorks(first.known, of(['|FR| Fast X', 100], ['4K Fast X VOSTFR', 900], ['|FR| Riddick', 950], ['Vieux film', 100], ['Sans date', 0]), 800)
  assert.deepEqual(next.fresh.map(w => [w.kind, w.film.title]), [['movie', 'Riddick'], ['movie', 'Sans date']])
  assert.deepEqual(next.known, ['movie:fast x', 'movie:dune', 'movie:riddick', 'movie:vieux film', 'movie:sans date'])
  // Un titre retiré puis remis n'est pas annoncé une seconde fois.
  assert.deepEqual(newWorks(next.known, of(['Dune', 2000]), 1000).fresh, [])
})
