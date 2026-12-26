'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Player, refusal } = require('../src/player')

function failing(order, { text = 'HTTP error 403 Forbidden', type = 'live', loads = [], said = {} } = {}) {
  const store = { data: { format: 'ts', volume: 100 }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {} }
  const player = new Player({ binary: 'mpv', store, retryDelay: 0, busyWaits: [0, 0, 0, 0] })
  let id = 0
  player.mpv = {
    alive: true, send() {},
    async command() {
      const entry = ++id
      loads.push(entry)
      const events = { log: { event: 'log-message', text }, end: { event: 'end-file', reason: 'error', playlist_entry_id: entry } }
      setImmediate(() => order.forEach(k => player.handle(events[k])))
      return { playlist_entry_id: entry }
    },
  }
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: () => 'http://s/1.ts', login: async () => ({ activeConnections: '1', maxConnections: '1' }) }, epg: async () => [] }
  return new Promise(resolve => {
    player.on('problem', message => { player.stopTimers(); said.player = player; resolve(message) })
    player.open(session, [{ type, id: '1', title: 'Une', key: 'k', item: {} }], 0)
  })
}

test('refus 403 signalé, que le code arrive avant ou après la fin du fichier', { timeout: 5000 }, async () => {
  assert.match(await failing(['log', 'end']), /refusée par le serveur \(403\)/)
  assert.match(await failing(['end', 'log']), /refusée par le serveur \(403\)/)
})

test('film refusé pour un moment : on insiste, puis on dit pourquoi', { timeout: 5000 }, async () => {
  const busy = { text: 'HTTP error 503 Service Unavailable', type: 'movie', loads: [] }
  assert.match(await failing(['log', 'end'], busy), /débordé.*503/)
  assert.equal(busy.loads.length, 5)
  const gone = { text: 'HTTP error 404 Not Found', type: 'movie', loads: [] }
  assert.match(await failing(['log', 'end'], gone), /plus disponible/)
  assert.equal(gone.loads.length, 3)
})

test('refus : le nombre de lectures autorisées est expliqué quand il est atteint', async () => {
  assert.match(refusal(503, 2, 2), /déjà 2 lectures en cours, pour 2 autorisées/)
  assert.match(refusal(403, 1, 1), /déjà 1 lecture en cours, pour 1 autorisée\./)
  assert.match(refusal(503, 0, 2), /débordé/)
  assert.match(refusal(404, 2, 2), /plus disponible/)
  assert.match(refusal(null), /flux interrompu/)
  const said = {}
  await failing(['log', 'end'], { said })
  await new Promise(r => setTimeout(r, 20))
  assert.match(said.player.controls.state.failed, /pour 1 autorisée/)
})

/** Lecteur ouvert sur un fichier dont on donne les pistes. */
function playing(tracks, data = {}, type = 'movie') {
  const sent = []
  const store = { data, set(k, v) { data[k] = v } }
  const player = new Player({ binary: 'mpv', store })
  player.mpv = { alive: true, send: (...a) => sent.push(a), command: async () => tracks }
  Object.assign(player, { queue: [{ type, id: '1', title: 'Un', key: 'a' }, { type, id: '2', title: 'Deux', key: 'b' }], index: 0, askedAudio: null })
  player.controls.state.tracks = tracks
  const last = name => sent.filter(a => a[0] === 'set_property' && a[1] === name).at(-1)?.[2]
  return { player, data, sent, last }
}

test('langues : français d\'office, sous-titres pour une VO, choix retenus', async () => {
  const audio = (id, lang, selected) => ({ type: 'audio', id, lang, selected }), sub = (id, lang) => ({ type: 'sub', id, lang })
  const both = playing([audio(1, 'eng', true), audio(2, 'fre'), sub(1, 'eng'), sub(2, 'fre')])
  await both.player.chooseLanguages()
  assert.deepEqual([both.last('aid'), both.last('sid')], [2, 'no'])
  both.player.chooseTrack('audio', '1') // retour à la VO : sous-titres français
  assert.deepEqual([both.last('aid'), both.last('sid')], ['1', 2])
  both.player.chooseTrack('sub', 'no')
  assert.deepEqual(both.data.subtitles, { vo: 'off' })
  const count = both.sent.length
  await both.player.chooseLanguages() // relance du même film : rien ne bouge
  assert.equal(both.sent.length, count)
  both.player.index = 1
  await both.player.chooseLanguages() // épisode suivant : même langue, toujours sans sous-titres
  assert.deepEqual([both.last('aid'), both.last('sid')], ['1', 'no'])
  const original = playing([audio(1, 'en', true), sub(1, 'fr')])
  await original.player.chooseLanguages()
  assert.deepEqual([original.last('aid'), original.last('sid')], [undefined, 1])
  const live = playing([audio(1, 'en', true), sub(1, 'fr')], {}, 'live')
  await live.player.chooseLanguages()
  assert.equal(live.last('sid'), 'no')
})

test('série : le son et les sous-titres choisis valent pour tous ses épisodes, et pas pour les autres', async () => {
  const audio = (id, lang, selected) => ({ type: 'audio', id, lang, selected }), sub = (id, lang) => ({ type: 'sub', id, lang })
  const { player, last, data } = playing([audio(1, 'eng', true), audio(2, 'fre'), sub(1, 'eng'), sub(2, 'fre')], {}, 'series')
  const saved = {}
  Object.assign(player.store, { languages: (_id, key) => saved[key] ?? {}, setLanguages: (_id, key, choice) => { saved[key] = { ...saved[key], ...choice } } })
  player.session = { accountId: 'a' }
  player.queue = ['x', 'x', 'y', 'x'].map((serie, i) => ({ type: 'series', id: String(i), title: serie, key: `e${i}`, item: { key: serie } }))
  const watch = async index => { player.index = index; await player.chooseLanguages(); return [last('aid'), last('sid')] }
  assert.deepEqual(await watch(0), [2, 'no'])
  player.chooseTrack('audio', '1')
  player.chooseTrack('sub', '1')
  assert.deepEqual(await watch(1), ['1', 1]) // épisode suivant : VO sous-titrée en anglais
  data.subtitles = { vo: 'off' } // choisi depuis dans un film
  assert.deepEqual(await watch(2), [2, 'no']) // une autre série reste en français
  player.askedAudio = null // lecteur fermé puis rouvert
  player.chosenFor = null
  assert.deepEqual((await watch(3))[1], 1)
  assert.equal(last('aid'), 2 /* déjà sur la VO : rien à changer */)
})

function watching(time, duration = 1000) {
  const calls = []
  const store = { data: {}, set() {}, setPosition: (...a) => calls.push(['position', ...a.slice(1)]), setWatched: (...a) => calls.push(['vu', ...a.slice(1)]) }
  const player = new Player({ binary: 'mpv', store })
  Object.assign(player, { session: { accountId: 'a' }, queue: [{ type: 'movie', key: 'k' }], index: 0, time, duration })
  player.savePosition()
  return calls
}

test('position gardée avec la durée, film vu quand il ne reste que le générique', () => {
  assert.deepEqual(watching(300), [['position', 'k', 300, 1000]])
  assert.deepEqual(watching(10), [['position', 'k', 0, 1000]])
  assert.deepEqual(watching(960), [['vu', 'k', true]])
})

test('chiffres pendant une chaîne : la chaîne numérotée se lance, celle déjà en cours ne redémarre pas', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { player, sent } = playing([], {}, 'live')
  const item = name => ({ kind: 'live', id: name, key: name, name })
  player.store.numbers = () => [{ number: 1, item: item('a') }, { number: 5, item: item('TF1') }]
  player.session = { accountId: 'x' }
  const opened = []
  player.open = (_s, queue, index) => opened.push(`${queue[index].title}/${queue.length}`)
  player.key('chiffre1'); t.mock.timers.tick(800)
  assert.deepEqual(opened, []) // déjà en cours
  player.key('chiffre5')
  assert.match(sent.findLast(c => c[0] === 'osd-overlay')[3], /TF1/)
  player.key('suivant')
  assert.deepEqual(opened, ['TF1/2'])
  assert.equal(sent.findLast(c => c[0] === 'osd-overlay')[2], 'none')
  player.queue[0].type = 'movie'
  player.key('chiffre5'); t.mock.timers.tick(5000)
  assert.equal(opened.length, 1) // pendant un film, les chiffres ne font rien
})

test('image stable : la chaîne part une fois sa réserve faite, pas avant', async () => {
  const values = { 'demuxer-cache-duration': 2, 'track-list': [] }
  const sent = []
  const store = { data: { format: 'ts', stable: true }, user: () => ({ positions: {} }), addRecent() {}, set() {}, setPosition() {}, addWatch() {} }
  const player = new Player({ binary: 'mpv', store })
  player.mpv = { alive: true, send: (...a) => sent.push(a), command: async (_, name) => (name in values ? values[name] : null) }
  const paused = () => sent.filter(a => a[0] === 'set_property' && a[1] === 'pause').at(-1)[2]
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: () => 'http://s/1.ts' }, epg: async () => [] }
  player.open(session, [{ type: 'live', id: '1', title: 'Une', key: 'k', item: { key: 'k' } }], 0)
  player.handle({ event: 'property-change', name: 'pause', data: true })
  player.handle({ event: 'file-loaded' })
  player.handle({ event: 'property-change', name: 'time-pos', data: 0 })
  await player.look()
  assert.deepEqual([paused(), player.controls.state.loading, player.controls.state.paused], [true, true, false])
  player.key('pause')
  assert.equal(sent.some(a => a[0] === 'cycle'), false)
  values['demuxer-cache-duration'] = 5.1
  await player.look()
  assert.equal(paused(), false)
  player.handle({ event: 'property-change', name: 'time-pos', data: 0.04 })
  assert.equal(player.controls.state.loading, false)
  player.stopTimers()
  // Sans le réglage, elle part tout de suite.
  store.data.stable = false
  player.prepareLive('http://s/1.ts')
  assert.equal(paused(), false)
  player.stopTimers(); player.controls.reset()
})

test('film : on change de version en cours de lecture, au même endroit', () => {
  const user = { positions: { 'movie:1': 600 }, durations: { 'movie:1': 6000 }, recents: ['movie:1'] }
  const data = { format: 'ts' }
  const store = {
    data, user: () => user, set(k, v) { data[k] = v }, addRecent: (_, item) => user.recents.unshift(item.key),
    forget(_, keys) { for (const k of keys) { delete user.positions[k]; delete user.durations[k]; user.recents = user.recents.filter(r => r !== k) } },
    setPosition(_, key, at, length) { if (at) { user.positions[key] = at; user.durations[key] = length } },
  }
  const player = new Player({ binary: 'mpv', store })
  const urls = [], said = []
  player.mpv = { alive: true, send: (...a) => { if (a[0] === 'show-text') said.push(a[1]) }, command: async (name, url) => { if (name === 'loadfile') urls.push(url) } }
  const version = (id, label, quality) => ({ label, quality, id, ext: 'mkv', key: `movie:${id}`, item: { kind: 'movie', id, key: `movie:${id}` } })
  const versions = [version('2', 'VF Full HD', 'Full HD'), version('1', 'VF 4K', '4K')]
  const session = { accountId: 'a', info: { formats: ['ts'] }, api: { streamUrl: (type, id, ext) => `${type}/${id}.${ext}` } }
  player.open(session, [{ type: 'movie', title: 'Dune', ...versions[1], versions }], 0)
  assert.equal(player.controls.state.subtitle, 'VF 4K')
  Object.assign(player, { time: 1234.6, duration: 6100 })
  player.act('version', 'movie:2')
  assert.deepEqual(urls, ['movie/1.mkv', 'movie/2.mkv'])
  assert.deepEqual([user.positions, user.durations, user.recents], [{ 'movie:2': 1234 }, { 'movie:2': 6100 }, ['movie:2']])
  assert.deepEqual([player.current.key, player.current.title, player.controls.state.subtitle, data.quality, said.at(-1)], ['movie:2', 'Dune', 'VF Full HD', 'Full HD', 'Version : VF Full HD'])
  assert.deepEqual(player.controls.state.versions.map(v => v.on), [true, false])
  // Une version en panne n'a pas avancé : on repart de l'endroit retenu.
  player.key('version+')
  assert.deepEqual([player.current.key, user.positions], ['movie:1', { 'movie:1': 1234 }])
  player.act('version', 'movie:1')
  assert.equal(urls.length, 3) // déjà celle-ci
  player.stopTimers()
  player.controls.reset()
})
