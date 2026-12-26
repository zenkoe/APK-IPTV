'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { genreMask, similar } = require('../src/ui/similar')

const title = (id, genre, more) => ({ id, key: `movie:${id}`, name: id, genre, category: 'c', ...more })
const ids = list => list.map(f => f.item.id).sort()

test('genres reconnus en français, en anglais, et dans le nom de la catégorie', () => {
  assert.equal(genreMask('Science-Fiction & Fantastique'), genreMask('Sci-Fi, Fantasy'))
  assert.equal(genreMask('|FR| COMÉDIE'), genreMask('Comedy'))
  assert.equal(genreMask('Policier'), genreMask('Crime'))
  assert.notEqual(genreMask('Horreur'), genreMask('Drame'))
  assert.deepEqual([genreMask('|FR| NOUVEAUTE 2026'), genreMask(null), genreMask('STAR WARS')], [0, 0, 0])
})

test('titres du même genre, jamais ceux qu\'on a vus, avec le titre auquel ils ressemblent', () => {
  const seen = [title('Alien', 'Horreur, Science-Fiction'), title('Django', 'Western')]
  const pool = [title('The Thing', 'Horreur, Science-Fiction'), title('Impitoyable', 'Western'), title('Amour', 'Romance'), title('Django', 'Western', { key: 'movie:autre', id: 'Django HD' }), title('Sans genre', null, { category: 'z' })]
  const found = similar(pool, seen)
  assert.deepEqual(ids(found), ['Impitoyable', 'The Thing'])
  assert.deepEqual(Object.fromEntries(found.map(f => [f.item.id, f.because])), { 'The Thing': 'Alien', Impitoyable: 'Django' })
  assert.ok(found.every(f => f.sure))
  assert.deepEqual([similar(pool, []), similar([], seen)], [[], []])
})

test('la saga d\'abord, puis les mêmes acteurs, puis les mieux notés', () => {
  const seen = [title('Heat', 'Policier', { people: 'Al Pacino, Robert De Niro', year: 1995 })]
  const others = Array.from({ length: 400 }, (_, i) => title(`Autre ${i}`, 'Policier', { rating: '4', year: 1950 }))
  const pool = [...others, title('Heat 2', null, { category: 'z' }), title('Insomnia', 'Policier', { people: 'Al Pacino, Robin Williams', rating: '7', year: 2002 }), title('Zodiac', 'Policier', { rating: '8', year: 1995 })]
  for (let i = 0; i < 20; i++) {
    const found = similar(pool, seen, { sagaOf: () => [pool[400]] })
    assert.equal(found.length, 60)
    assert.ok(['Heat 2', 'Insomnia', 'Zodiac'].every(id => found.slice(0, 3).some(f => f.item.id === id)))
  }
  const sheet = () => similar(pool, seen, { random: () => 0 }).map(f => f.item.id)
  assert.deepEqual(sheet(), sheet()) // sur une fiche, toujours les mêmes
  assert.notDeepEqual(similar(pool, seen).map(f => f.item.id), similar(pool, seen).map(f => f.item.id)) // d'autres idées à chaque fois
})

test('idées variées : autant pour chaque titre vu, même sur un gros catalogue', () => {
  const kinds = ['Horreur', 'Western', 'Comédie', 'Guerre', 'Romance', 'Animation']
  const pool = Array.from({ length: 60_000 }, (_, i) => title(`Film ${i}`, `${kinds[i % 6]}, Drame`, { rating: String(i % 10), year: 1960 + i % 60, people: `Acteur ${i % 900}, Actrice ${i % 700}` }))
  const seen = kinds.map((k, i) => title(`Vu ${i}`, k, { people: `Acteur ${i}`, year: 2000 }))
  const found = similar(pool, seen)
  assert.deepEqual(kinds.map((_, i) => found.filter(f => f.because === `Vu ${i}`).length), [10, 10, 10, 10, 10, 10])
})

test('un genre lu dans le nom des catégories compte moins que le vrai genre', () => {
  const names = { a: '|FR| ACTION', n: '|FR| NOUVEAUTE' }
  const pool = [title('Deviné', null, { category: 'a' }), title('Certain', 'Action', { category: 'n' }), title('Seule catégorie', null, { category: 'n' })]
  assert.deepEqual(similar(pool, [title('Vu', 'Action', { category: 'n' })], { names }).map(f => [f.item.id, f.sure]), [['Certain', true], ['Deviné', false]])
})

test('sans genre au catalogue : la catégorie, puis ce que disent les fiches', () => {
  const seen = [title('Vu', null)]
  const pool = [title('Même catégorie', null), title('Ailleurs', null, { category: 'z' })]
  assert.deepEqual(similar(pool, seen).map(f => [f.item.id, f.sure]), [['Même catégorie', false]])
  const known = new Map([['movie:Vu', { genre: 'Thriller', people: null }], ['movie:Ailleurs', { genre: 'Thriller', people: null }]])
  assert.deepEqual(similar(pool, seen, { known }).map(f => [f.item.id, f.sure]), [['Ailleurs', true], ['Même catégorie', false]]) // rien de mieux à proposer
})

test('« J\'aime » et « J\'aime pas » : les genres et les acteurs qui plaisent passent devant, les autres reculent', () => {
  const seen = [title('Vu', 'Action, Comédie, Horreur')]
  const pool = [title('Drôle', 'Action, Comédie'), title('Effrayant', 'Action, Horreur'), title('Avec elle', 'Action, Comédie, Horreur', { people: 'Marion Dupont' }), title('Sans elle', 'Action, Comédie, Horreur', { people: 'Paul Martin' })]
  const order = options => similar(pool, seen, { random: () => 0, ...options }).map(f => f.item.id)
  const funny = title('Rire', 'Comédie', { people: 'Marion Dupont' }), scary = title('Peur', 'Horreur')
  const first = order({ liked: [funny], disliked: [scary], start: [] })
  assert.ok(first.indexOf('Drôle') < first.indexOf('Effrayant'))
  assert.equal(first[0], 'Avec elle')
  const other = order({ liked: [scary], disliked: [funny], start: [] })
  assert.ok(other.indexOf('Effrayant') < other.indexOf('Drôle'))
  assert.ok(other.indexOf('Sans elle') < other.indexOf('Avec elle'))
})

test('« J\'aime » : on en part même sans l\'avoir vu ici ; un titre refusé disparaît, avec sa saga', () => {
  const liked = title('Alien', 'Horreur, Science-Fiction'), refused = title('Rapide 9', 'Action')
  const pool = [title('The Thing', 'Horreur, Science-Fiction'), title('Rapide 10', 'Action'), title('Speed', 'Action')]
  const sagaOf = i => (i === refused ? [pool[1]] : [])
  assert.deepEqual(similar(pool, [], { liked: [liked], sagaOf }).map(f => [f.item.id, f.because, f.loved]), [['The Thing', 'Alien', true]])
  assert.deepEqual(ids(similar(pool, [refused, title('Taxi', 'Action')], { disliked: [refused], sagaOf })), ['Speed'])
  assert.deepEqual(similar(pool, [refused], { disliked: [refused] }), []) // rien à partir d'un titre qu'on n'aime pas
})
