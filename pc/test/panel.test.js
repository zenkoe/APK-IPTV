'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { channelLists } = require('../src/library')
const { ChannelPanel, ROWS, HEAD, ROW } = require('../src/panel')

const item = (id, category = 'a') => ({ kind: 'live', id: String(id), key: `live:${id}`, name: `Chaîne ${id}`, category })
const catalog = { categories: [{ id: 'a', name: 'Info' }, { id: 'b', name: 'Sport' }, { id: 'c', name: 'Vide' }], items: [item(1), item(2), item(3, 'b')] }

test('listes : préférées, tout, puis catégories non vides, ouvertes sur celle qu\'on regarde', () => {
  const film = { ...item(9), kind: 'movie' }
  const sport = channelLists([item(3, 'b')], item(3, 'b'), [film, item(2)], catalog)
  assert.deepEqual(sport.lists.map(l => [l.title, l.items.length]), [['Mes chaînes', 1], ['Toutes les chaînes', 3], ['Info', 2], ['Sport', 1]])
  assert.equal(sport.index, 3)
  // Chaîne ouverte seule : on montre sa catégorie.
  assert.equal(channelLists([item(1)], item(1), [], catalog).index, 1)
  // Résultats d'une recherche : ils restent proposés en premier.
  const search = channelLists([item(3), item(1)], item(1), [], catalog)
  assert.deepEqual([search.lists[0].title, search.index], ['Liste en cours', 0])
  // Chaîne absente du catalogue.
  assert.equal(channelLists([item(77)], item(77), [], catalog).lists[0].items[0].id, '77')
})

function opened(count = 40, playing = 'live:20') {
  const sent = [], chosen = []
  const panel = new ChannelPanel({ send: (...c) => sent.push(c), epg: async () => [], choose: (items, i) => chosen.push(items[i].id) })
  panel.resize({ w: 1280, h: 720 })
  panel.open([{ title: 'A', items: Array.from({ length: count }, (_, i) => item(i)) }, { title: 'B {\\b1}', items: [item(500)] }], 0, playing)
  return { panel, sent, chosen }
}

test('la liste s\'ouvre sur la chaîne en cours et la garde visible', t => {
  const { panel } = opened()
  t.after(() => panel.close())
  assert.equal(panel.selected, 20)
  assert.ok(panel.top <= 20 && panel.top + ROWS > 20)
  panel.key('end')
  assert.deepEqual([panel.selected, panel.top], [39, 40 - ROWS])
  panel.key('down')
  assert.deepEqual([panel.selected, panel.top], [0, 0])
})

test('clic sur une ligne, sur l\'en-tête et à côté', t => {
  const { panel, chosen, sent } = opened()
  t.after(() => panel.close())
  panel.key('home')
  panel.move({ x: 1000, y: HEAD + ROW * 2 + 5 })
  panel.key('click')
  assert.deepEqual(chosen, ['2'])
  panel.move({ x: 1270, y: 20 })
  panel.key('click')
  assert.equal(panel.list.items[0].id, '500')
  panel.move({ x: 1000, y: HEAD + ROW * 3 }) // sous la dernière chaîne
  panel.key('click')
  assert.equal(chosen.length, 1)
  panel.move({ x: 100, y: 300 })
  panel.key('click')
  assert.equal(panel.opened, false)
  assert.deepEqual(sent.at(-1), ['osd-overlay', 7, 'none', ''])
})

test('choisir la chaîne en cours referme la liste ; les noms ne changent pas la mise en forme', () => {
  const { panel, chosen } = opened()
  panel.key('right')
  assert.ok(!panel.render(Date.now()).includes('B {'))
  panel.key('left')
  panel.key('enter')
  assert.deepEqual([panel.opened, chosen], [false, []])
})
