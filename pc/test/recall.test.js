'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Recall } = require('../src/recall')
const { keyLabel, pageKey, chosenKeys, isTaken, cases } = require('../src/keys')
const { Player, liveEntry } = require('../src/player')

/** Chaînes ouvertes à la suite : « M6 600 » reste dix minutes sur M6. Renvoie la chaîne d'avant à la fin. */
function after(...steps) {
  let now = 0
  const recall = new Recall(() => now)
  for (const step of steps) {
    const [name, seconds = 0] = step.split(' ')
    const key = name === '<' ? recall.before.entry.key : name
    recall.open({ key }, [])
    now += seconds * 1000
  }
  return recall.before?.entry.key ?? null
}

test("chaîne d'avant : celle qu'on regardait, pas celles à peine vues en zappant", () => {
  assert.equal(after('TF1 600'), null)
  assert.equal(after('M6 600', 'TF1 600'), 'M6')
  assert.equal(after('M6 600', 'F2 2', 'F3 3', 'TF1 600'), 'M6')
  assert.equal(after('F2 2', 'F3 2', 'TF1 2'), 'F2') // rien n'a encore été regardé : la première
  assert.equal(after('M6 600', 'F2 30', 'TF1 5'), 'F2')
  assert.equal(after('M6 600', 'M6 1', 'M6 1'), null) // la même, rouverte après une coupure
})

test("chaîne d'avant : on va et vient entre deux chaînes, même vite", () => {
  assert.equal(after('M6 600', 'TF1 600', '< 1'), 'TF1')
  assert.equal(after('M6 600', 'TF1 600', '< 1', '< 1'), 'M6')
  assert.equal(after('M6 600', 'TF1 2', '< 1'), 'TF1')
  assert.equal(after('M6 600', 'F2 2', 'M6 1'), 'F2') // revenu à la main sur la chaîne d'avant
  assert.equal(after('M6 600', 'TF1 600', '< 1', '< 1', 'F2 1', 'F3 1'), 'TF1') // regardée avant le va-et-vient
})

test('touches : leur nom en français, et celles du lecteur refusées', () => {
  assert.deepEqual(['BS', 'b', 'F9', 'HOME', 'SHARP'].map(keyLabel), ['Retour arrière', 'B', 'F9', 'Début', '#'])
  // Une touche refusée est nommée à l'écran : toutes celles du lecteur ont un nom français.
  assert.deepEqual(['UP', 'SPACE', 'PGDWN'].map(keyLabel), ['Flèche haut', 'Espace', 'Page bas'])
  assert.deepEqual(['ESC', 'ENTER', 'UP', 'm', 'M', '1', 'é', 'SPACE'].map(isTaken), Array(8).fill(true))
  assert.deepEqual(['BS', 'b', 'B', 'F9', 'HOME', 'INS'].map(isTaken), Array(6).fill(false))
  assert.deepEqual([cases('b'), cases('F9'), cases('*')], [['b', 'B'], ['F9'], ['*']])
})

function playing(data = {}) {
  const sent = []
  const store = { data: { format: 'ts', volume: 100, ...data }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {}, numbers: () => [] }
  const player = new Player({ binary: 'mpv', store })
  player.mpv = { alive: true, send: (...a) => sent.push(a), command: async () => ({ playlist_entry_id: 1 }) }
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: () => 'http://s/1.ts' }, epg: async () => [] }
  const list = (...names) => names.map(n => liveEntry({ id: n, key: n, name: n, kind: 'live' }))
  return { player, sent, session, list, done: async () => { await new Promise(setImmediate); player.stopTimers(); player.controls.reset() } }
}

test("lecteur : la touche ramène à la chaîne d'avant, dans la liste où elle était", async () => {
  const { player, session, list, done } = playing()
  const [news, all] = [list('BFM', 'LCI'), list('TF1', 'F2', 'M6')]
  player.open(session, news, 1)
  player.key('avant') // rien d'ouvert avant : on ne bouge pas
  assert.equal(player.current.key, 'LCI')
  assert.equal(player.controls.state.before, null)
  player.open(session, all, 2)
  assert.equal(player.controls.state.before, 'LCI')
  player.key('avant')
  assert.deepEqual([player.current.key, player.queue === news], ['LCI', true])
  player.key('1') // chaîne suivante : dans la liste des infos
  assert.equal(player.current.key, 'BFM')
  player.open(session, [{ type: 'movie', id: '9', title: 'Un film', key: 'film', item: {} }], 0)
  player.key('avant') // pas pendant un film
  assert.equal(player.current.key, 'film')
  assert.equal(player.controls.state.before, null)
  player.open({ ...session }, all, 0) // autre compte
  player.key('avant')
  assert.equal(player.current.key, 'TF1')
  await done()
})

test('lecteur : la touche choisie est donnée à mpv, ou retirée', () => {
  const bound = data => { const { player, sent } = playing(data); player.bindKeys(); return sent.find(s => s[0] === 'define-section')?.[2] }
  assert.equal(bound(), 'BS script-message iptv avant\nHOME script-message iptv accueil')
  assert.equal(bound({ recall: 'b', home: '' }), 'b script-message iptv avant\nB script-message iptv avant')
  assert.equal(bound({ recall: '', home: 'F9' }), 'F9 script-message iptv accueil')
  assert.equal(bound({ recall: '', home: '' }), undefined)
})

test("touche de l'accueil : Début, sauf si elle servait déjà à la chaîne d'avant", () => {
  assert.deepEqual(chosenKeys({}), { recall: 'BS', home: 'HOME' })
  assert.deepEqual(chosenKeys({ recall: 'HOME' }), { recall: 'HOME', home: '' })
  assert.deepEqual(chosenKeys({ recall: '', home: 'h' }), { recall: '', home: 'h' })
  assert.deepEqual(['HOME', 'BS', 'SHARP', 'h', 'F9'].map(pageKey), ['Home', 'Backspace', '#', 'h', 'F9'])
})

test("lecteur : la touche de l'accueil quitte une chaîne ou un film, même en mini-fenêtre", async () => {
  const { player, sent, session, list, done } = playing()
  const said = []
  for (const name of ['home', 'mini']) player.on(name, on => said.push([name, on]))
  const quits = () => sent.filter(s => s[0] === 'quit').length
  player.open(session, list('TF1'), 0)
  player.panel.opened = true // Début remonte alors en haut de la liste des chaînes
  player.key('accueil')
  assert.deepEqual([said, quits()], [[], 0])
  player.panel.opened = false
  player.key('accueil')
  assert.deepEqual([said, quits()], [[['home', undefined]], 1])
  player.open(session, [{ type: 'movie', id: '9', title: 'Un film', key: 'film', item: {} }], 0)
  Object.assign(player, { embedded: true })
  player.controls.set({ mini: true })
  player.key('accueil')
  assert.deepEqual([said.slice(1), quits()], [[['mini', false], ['home', undefined]], 2])
  await done()
})
