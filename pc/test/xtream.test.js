'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const x = require('../src/xtream')
const { Store } = require('../src/store')

test('adresse du serveur', () => {
  assert.equal(x.parseServer(' tv.example.com:8080/ ').server, 'http://tv.example.com:8080')
  assert.deepEqual(x.parseServer('http://tv.example.com:8080/get.php?username=bob&password=p%40ss&type=m3u_plus'),
    { server: 'http://tv.example.com:8080', username: 'bob', password: 'p@ss' })
  assert.equal(x.parseServer('https://a.com/panel/player_api.php').server, 'https://a.com/panel')
  for (const bad of ['', '  ', 'http://', 'file:///etc/passwd', null]) assert.equal(x.parseServer(bad), null)
})

test('compte', () => {
  const ok = x.parseAccount({ user_info: { auth: 1, status: 'Active', exp_date: '1800000000', allowed_output_formats: ['ts'] } })
  assert.equal(ok.expiresAt, 1800000000000)
  assert.equal(x.parseAccount({ user_info: { auth: 1, exp_date: null } }).expiresAt, null)
  for (const bad of [{ user_info: { auth: 0 } }, [], null, { user_info: { auth: 1, status: 'Expired' } }]) {
    assert.throws(() => x.parseAccount(bad), x.XtreamError)
  }
})

test('listes mal formées', () => {
  const items = x.parseItems([{ name: 'A', stream_id: 10, stream_icon: '', category_id: '5' },
    { name: null, stream_id: '11', stream_icon: 'http://x/y.png', category_id: 5 }, { name: 'sans id' }, null, { stream_id: 10 }], 'live')
  assert.deepEqual(items.map(i => i.id), ['10', '11'])
  assert.equal(items[1].name, 'Sans titre')
  assert.equal(items[1].category, '5')
  assert.equal(items[0].image, null)
  assert.equal(x.parseItems({ 1: { stream_id: 1 } }, 'live').length, 1)
  assert.equal(x.parseItems(null, 'live').length, 0)
})

test('séries, deux formes', () => {
  const a = x.parseDetails({ info: { rating: '7.53' }, episodes: { 2: [{ id: '3', episode_num: 1 }], 1: [{ id: '2', episode_num: '2', info: [] }, { id: '1', episode_num: 1 }] } })
  assert.deepEqual(a.seasons.map(s => s.number), [1, 2])
  assert.deepEqual(a.seasons[0].episodes.map(e => e.id), ['1', '2'])
  assert.equal(a.rating, '7.5')
  assert.equal(x.parseDetails({ info: [], episodes: [[{ id: 1, season: 3 }]] }).seasons[0].number, 3)
  assert.deepEqual(x.parseDetails([]).seasons, [])
})

test('programme et adresses', () => {
  assert.deepEqual(x.parseEpg({ epg_listings: [{ title: 'Sm91cm5hbA==', description: 'UsOpc3Vtw6k=', start_timestamp: '100', stop_timestamp: '200' }] }),
    [{ title: 'Journal', description: 'Résumé', start: 100000, end: 200000 }])
  const api = new x.XtreamApi({ server: 'http://s', username: 'bob', password: 'a/b&c' })
  assert.equal(api.streamUrl('live', '7', 'ts'), 'http://s/live/bob/a%2Fb%26c/7.ts')
})

test('erreurs HTTP', async () => {
  const api = r => new x.XtreamApi({ server: 'http://s', username: 'u', password: 'p' }, async () => r)
  await assert.rejects(api(new Response('', { status: 403 })).login(), x.XtreamError)
  await assert.rejects(api(new Response('<html>')).login(), x.XtreamError)
})

test('historique : tous les films et séries, les 60 dernières chaînes', () => {
  const s = new Store(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-')), 'd.json'), { encrypt: x => x, decrypt: x => x })
  const id = s.saveAccount({ name: 'n', server: 'http://s', username: 'u', password: 'p' })
  for (let i = 0; i < 300; i++) for (const kind of ['movie', 'series', 'live']) s.addRecent(id, { key: `${kind}:${i}`, kind })
  s.addRecent(id, { key: 'movie:0', kind: 'movie' }) // revu : il repasse en premier, sans doublon
  const of = kind => s.user(id).recents.filter(r => r.kind === kind).map(r => r.key)
  assert.deepEqual([of('movie').length, of('series').length, of('live').length], [300, 300, 60])
  assert.deepEqual([of('movie')[0], of('live')[0], of('live')[59]], ['movie:0', 'live:299', 'live:240'])
})

test('« J\'en suis là », avis et langues d\'une série, enregistrés et réversibles', () => {
  const s = new Store(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-')), 'd.json'), { encrypt: x => x, decrypt: x => x })
  const user = s.user('a')
  s.setWatched('a', 'e1', true)
  user.watched.e1 = 5
  s.setWatched('a', 'e4', true)
  for (const [key, at] of [['e2', 40], ['e3', 60], ['e5', 80]]) s.setPosition('a', key, at, 100)
  const before = JSON.stringify([user.watched, user.positions, user.durations])
  const back = s.reach('a', { before: ['e1', 'e2'], here: ['e3'], after: ['e4', 'e5'] })
  assert.deepEqual([Object.keys(user.watched), user.watched.e1, user.positions, user.durations], [['e1', 'e2'], 5, { e3: 60 }, { e3: 100 }])
  s.unreach('a', back)
  assert.equal(JSON.stringify([user.watched, user.positions, user.durations].map(o => Object.fromEntries(Object.entries(o).sort()))), before)
  s.setTaste('a', ['f1', 'f2'], 1)
  assert.deepEqual(s.setTaste('a', ['f2', 'f1'], -1), { f2: -1 })
  assert.deepEqual(s.setTaste('a', ['f1', 'f2'], 0), {})
  s.setLanguages('a', 'series:1', { audio: 'x' })
  s.setLanguages('a', 'series:1', { vo: 'off' })
  assert.deepEqual([s.languages('a', 'series:1'), s.languages('a', 'series:2')], [{ audio: 'x', vo: 'off' }, {}])
})

test('stockage', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iptv-')), 'd.json')
  const crypt = { encrypt: s => [...s].reverse().join(''), decrypt: s => [...s].reverse().join('') }
  const s = new Store(file, crypt)
  const id = s.saveAccount({ name: 'n', server: 'http://s', username: 'u', password: 'motdepasse' })
  s.toggleFavorite(id, { key: 'live:1' })
  s.setActors(id, [{ id: 'Q1', name: 'Omar Sy', photo: null }])
  s.setPosition(id, 'movie:2', 30, 100.4)
  assert.equal(s.user(id).durations['movie:2'], 100)
  s.setWatched(id, 'movie:2', true)
  assert.deepEqual([s.user(id).positions, s.user(id).durations, Object.keys(s.user(id).watched)], [{}, {}, ['movie:2']])
  assert.ok(Date.now() - s.user(id).watched['movie:2'] < 5000) // le moment, pour ranger « Déjà vus »
  s.setWatched(id, 'movie:2', false)
  assert.deepEqual(s.user(id).watched, {})
  s.setPosition(id, 'episode:1', 9, 60)
  s.setAllWatched(id, ['episode:1', 'episode:2'], true)
  assert.deepEqual([s.user(id).positions, s.user(id).durations, Object.keys(s.user(id).watched)], [{}, {}, ['episode:1', 'episode:2']])
  s.setAllWatched(id, ['episode:1', 'episode:2'], false)
  assert.deepEqual(s.user(id).watched, {})
  for (const key of ['movie:a', 'movie:b', 'movie:c']) { s.addRecent(id, { key }); s.setPosition(id, key, 12, 90) }
  const before = structuredClone(s.user(id))
  const removed = s.forget(id, ['movie:b', 'movie:a', 'movie:jamais'])
  assert.deepEqual([s.user(id).recents.map(r => r.key), s.user(id).positions, s.user(id).durations], [['movie:c'], { 'movie:c': 12 }, { 'movie:c': 90 }])
  s.restore(id, removed)
  assert.deepEqual(s.user(id), before)
  s.forget(id, ['movie:a', 'movie:b', 'movie:c'])
  s.addRecent(id, { key: 'live:7', name: 'Ancien' })
  s.refresh(id, [{ key: 'live:7', name: 'Neuf', replay: 3 }])
  assert.equal(s.user(id).recents[0].replay, 3)
  s.setPosition(id, 'movie:1', 42)
  assert.ok(!fs.readFileSync(file, 'utf8').includes('motdepasse'))
  const again = new Store(file, crypt)
  assert.equal(again.account(id).password, 'motdepasse')
  assert.equal(again.accounts()[0].secret, undefined)
  assert.equal(again.user(id).positions['movie:1'], 42)
  assert.equal(again.toggleFavorite(id, { key: 'live:1' }).length, 0)
  assert.equal(again.actors(id)[0].name, 'Omar Sy')
  fs.writeFileSync(file, '{abîmé')
  assert.equal(new Store(file, crypt).accounts().length, 0)
  assert.ok(fs.existsSync(file + '.abime'))
})
