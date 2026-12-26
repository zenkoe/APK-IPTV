'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { airing, named, sayStatus, inWords } = require('../src/airing')

const row = values => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { value: String(v) }]))
const at = (name, when) => (when ? { [name]: `${when}-01-01`.slice(0, 10) + 'T00:00:00Z', [`${name}p`]: { 4: 9, 7: 10, 10: 11 }[when.length] } : {})
/** Une série : sa fin, puis [numéro, début, fin] de chaque saison. */
const series = (end, ...seasons) => (seasons.length ? seasons : [[]]).map(([number, from, to]) => row({ w: 'http://www.wikidata.org/entity/Q1', ...at('end', end), ...(number && { number }), ...at('from', from), ...at('to', to) }))
const today = '2026-12-26'
const say = (rows, owned = 1) => sayStatus(rows, owned, today)

test('série terminée', () => {
  assert.equal(say(series('2013-09-29', [1, '2008-01-20'], [5, '2012-07-15', '2013-09-29']), 5), 'Terminée en 2013')
  assert.equal(say(series('2019')), 'Terminée en 2019')
  assert.equal(say(series('2024-12-15', [1, '2018'], [2], [3], [4])), 'Terminée en 2024') // des dates manquent souvent aux saisons
  assert.equal(say(series('2026')), null) // cette année : peut-être pas encore
  assert.equal(say(series('2027-03-01')), null)
})

test('une série revenue après sa fin n\'est plus terminée', () => {
  assert.equal(say(series('2023-05-31', [1, '2020-08-14'], [3, '2023-03-15'], [4, '2026-08-05'])), null)
  assert.equal(say(series('2023-05-31', [3, '2023-03-15'], [4, '2027-08-05'])), 'Saison 4 prévue le 5 août 2027')
})

test('saison à venir', () => {
  assert.equal(say(series(null, [8, '2026-01-06', '2026-05-13'], [9, '2027-01-06'])), 'Saison 9 prévue le 6 janvier 2027')
  assert.equal(say(series(null, [1, '2026-01-18', '2026-02-22'], [2, '2027'])), 'Saison 2 prévue en 2027')
  assert.equal(say(series(null, [1, '2026-01-18', '2026-02-22'], [2, '2027-03'])), 'Saison 2 prévue en mars 2027')
  assert.equal(say(series(null, [2, '2025-04-13', '2025-05-25'], [3])), 'Saison 3 annoncée')
  assert.equal(say(series(null, [2, '2025-04-13', '2025-05-25'], [3]), 3), null) // le fournisseur l'a déjà
  assert.equal(say(series(null, [3, '2026-12-01', '2027-01-20'])), 'Saison 3 en diffusion')
})

test('dans le doute, rien', () => {
  assert.equal(say(series(null, [5, '2026-04-08', '2026-05-20'])), null) // ni fin ni suite connue
  assert.equal(say(series(null, [12, '2024-01-17'], [13], [14], [15])), null) // des dates qui manquent, pas des annonces
  assert.equal(say(series(null, [2, '2022-01-09'], [3])), null) // trop vieux pour une annonce
  assert.equal(say(series(null, [1], [2])), null)
  assert.equal(say(series(null)), null)
  assert.equal(say([]), null)
})

test('dates en toutes lettres', () => {
  assert.equal(inWords('2027-02-01'), 'le 1er février 2027')
  assert.equal(inWords('2027-02'), 'en février 2027')
  assert.equal(inWords('2027'), 'en 2027')
})

const found = (id, names, start) => row({ w: `http://www.wikidata.org/entity/${id}`, ...names, start: `${start}T00:00:00Z` })
test('la bonne série parmi celles du même nom', () => {
  const offices = [found('Q1', { fr: 'The Office' }, '2001-07-09'), found('Q2', { en: 'The Office' }, '2005-03-24'), found('Q3', { en: 'The Office: Superfan' }, '2005-01-01')]
  assert.equal(named(offices, 'the office', 2005), 'Q2')
  assert.equal(named(offices, 'The Office', 2002), 'Q1') // à un an près
  assert.equal(named(offices, 'The Office', 2012), null)
  assert.equal(named(offices, 'The Office', 0), null) // laquelle ?
  assert.equal(named(offices.slice(0, 1), 'The Office', 0), 'Q1')
  assert.equal(named(offices, 'The Off', 2005), null)
})

test('par le numéro du fournisseur, sinon par le nom', async () => {
  const asked = []
  const ask = answers => async question => { asked.push(question); return answers.shift() }
  assert.equal(await airing(ask([series('2013')]), { title: 'Breaking Bad', tmdb: '1396' }, today), 'Terminée en 2013')
  assert.match(asked.pop(), /wdt:P4983 "1396"/)
  assert.equal(await airing(ask([[], [found('Q9', { fr: 'Lost' }, '2004-09-22')], series('2010')]), { title: 'LOST', year: 2004, tmdb: '7' }, today), 'Terminée en 2010')
  assert.match(asked.pop(), /wd:Q9/)
  assert.equal(await airing(ask([[]]), { title: 'Inconnue "au" bataillon', year: 2004 }, today), null)
  assert.match(asked.pop(), /"Inconnue \\"au\\" bataillon"/)
  assert.equal(await airing(ask([]), { title: ' !! ' }, today), null)
})
