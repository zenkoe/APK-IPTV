'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { Catalogs } = require('../src/catalogs')

const HOUR = 3600_000
/** Faux serveur : `state.names` est ce qu'il propose, `state.asked` le nombre de téléchargements. */
function server(folder = fs.mkdtempSync(path.join(os.tmpdir(), 'zko-'))) {
  const state = { names: ['A'], asked: 0, down: false, time: 1e12, news: [] }
  const open = (accountId = 'x') => new Catalogs({
    folder, accountId, now: () => state.time, changed: kind => state.news.push(kind),
    fetch: async () => { state.asked++; if (state.down) throw new Error('panne'); return { categories: [], items: state.names.map(name => ({ name })) } },
  })
  return { state, open, folder }
}
const names = async promise => (await promise).items.map(i => i.name).join()
const idle = async catalogs => { await Promise.all(Object.values(catalogs.updating)); await catalogs.saving }

test('à la réouverture, le catalogue gardé s\'affiche sans rien télécharger', async () => {
  const { state, open } = server()
  const first = open()
  assert.equal(await names(first.get('movie')), 'A')
  await idle(first)
  const second = open()
  assert.equal(await names(second.get('movie')), 'A')
  await idle(second)
  assert.equal(state.asked, 1)
  assert.equal(await names(open('autre compte').get('movie')), 'A')
  assert.equal(state.asked, 2)
})

test('au bout d\'une heure, il se met à jour derrière et prévient seulement s\'il a changé', async () => {
  const { state, open } = server()
  await idle(await open().get('movie').then(() => open()))
  state.time += 2 * HOUR
  const catalogs = open()
  await catalogs.get('movie')
  await idle(catalogs)
  assert.deepEqual([state.asked, state.news], [2, []])
  state.time += 2 * HOUR
  state.names = ['B', 'A']
  assert.equal(await names(catalogs.get('movie')), 'A') // l'ancien tout de suite
  await catalogs.updated('movie') // la vérification des acteurs attend le nouveau
  assert.equal(await names(catalogs.get('movie')), 'B,A')
  await catalogs.updated('movie') // rien en cours : rien à attendre
  await idle(catalogs)
  assert.deepEqual(state.news, ['movie'])
  assert.equal(await names(catalogs.get('movie')), 'B,A')
  assert.equal(await names(open().get('movie')), 'B,A')
})

test('serveur en panne : le catalogue gardé reste, sans insister', async () => {
  const { state, open } = server()
  const first = open()
  await first.get('movie')
  await idle(first)
  state.time += 2 * HOUR
  state.down = true
  const catalogs = open()
  for (let i = 0; i < 3; i++) { assert.equal(await names(catalogs.get('movie')), 'A'); await idle(catalogs) }
  assert.equal(state.asked, 2)
  await assert.rejects(catalogs.get('movie', true)) // demandé par l'utilisateur : l'échec se dit
  assert.equal(await names(catalogs.get('movie')), 'A') // et la liste reste
  await assert.rejects(open('nouveau').get('movie'))
  state.down = false
  state.time += 2 * HOUR
  state.names = [] // une liste vide n'écrase pas la bonne
  assert.equal(await names(catalogs.get('movie')), 'A')
  await idle(catalogs)
  assert.equal(await names(catalogs.get('movie')), 'A')
  assert.equal(await names(open().get('movie')), 'A')
  state.names = ['C']
  assert.equal(await names(catalogs.get('movie', true)), 'C')
})

test('fichier abîmé ignoré, compte supprimé effacé', async () => {
  const { state, open, folder } = server()
  const first = open()
  await first.get('movie')
  await idle(first)
  fs.writeFileSync(first.file('movie'), '{"format":1,"cata')
  const second = open()
  assert.equal(await names(second.get('movie')), 'A')
  await idle(second)
  assert.equal(state.asked, 2)
  const other = open('y')
  await other.get('movie')
  await idle(other)
  await Catalogs.forget(folder, 'x')
  assert.deepEqual(fs.readdirSync(folder), [path.basename(other.file('movie'))])
})
