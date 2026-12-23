'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { gzipSync } = require('node:zlib')
const { Guide, XmltvReader, readXmltv, parseEpg, serverOffset, shortName, isForeign, decode } = require('../src/epg')
const { XtreamApi, parseItems } = require('../src/xtream')

const HOUR = 3600_000
const b64 = s => Buffer.from(s).toString('base64')
const stamp = (ms, zone = 0) => new Date(ms + zone * HOUR).toISOString().replace(/\D/g, '').slice(0, 14) + (zone ? ` +0${zone}00` : ' +0000')
const now = Date.now()
const channels = parseItems([
  { stream_id: 1, name: 'FR | TF1 FHD', epg_channel_id: 'TF1.fr' },
  { stream_id: 2, name: 'FR: France 2 HD', epg_channel_id: null },
  { stream_id: 3, name: 'Inconnue', epg_channel_id: '' },
], 'live')
const xml = `<?xml version="1.0"?><tv>
<channel id="tf1.fr"><display-name>TF1</display-name></channel><channel id="vide"/>
<channel id="F2"><display-name lang="fr">France 2</display-name></channel>
<programme start="${stamp(now - HOUR / 2, 1)}" stop="${stamp(now + HOUR, 1)}" channel="tf1.fr"><title lang="fr">Journal &amp; météo d&#39;été</title><desc><![CDATA[Résumé]]></desc></programme>
<programme channel='F2' start='${stamp(now)}' stop='${stamp(now + HOUR)}'><title>Télématin</title></programme>
<programme start="${stamp(now - 9 * HOUR)}" stop="${stamp(now - 8 * HOUR)}" channel="F2"><title>Trop vieux</title></programme>
<programme start="${stamp(now)}" stop="${stamp(now + HOUR)}" channel="autre"><title>Autre</title></programme></tv>`

test('titres en base64 ou en clair', () => {
  assert.equal(decode(b64('Résumé')), 'Résumé')
  assert.equal(decode('Journal de 20h'), 'Journal de 20h')
  assert.equal(decode('Telefoot'), 'Telefoot')
  assert.equal(decode(null), '')
})

test('programme sans horodatage : heure du serveur', () => {
  const offset = serverOffset({ timestamp_now: 1766480400, time_now: '2025-12-23 10:00:03' })
  assert.equal(offset, HOUR)
  assert.equal(serverOffset(undefined), 0)
  const [p] = parseEpg({ epg_listings: [{ title: b64('Film'), start: '2025-12-23 21:00:00', end: '2025-12-23 23:00:00' }] }, offset)
  assert.equal(p.start, Date.UTC(2025, 11, 23, 20))
  assert.deepEqual(parseEpg({ epg_listings: [] }), [])
  assert.deepEqual(parseEpg(null), [])
})

test('noms de chaînes rapprochés', () => {
  for (const n of ['TF1', 'FR | TF1 FHD', '|FR| TF1 HD', 'FR: TF1', '[FR] TF1 4K']) assert.equal(shortName(n), 'tf1', n)
  assert.equal(shortName('|FR|FHD|= TF1'), 'tf1')
  assert.equal(shortName('|FR|FHD|= LCP'), shortName('La Chaîne Parlementaire'))
  assert.equal(shortName('|FR|FHD|= FRANCE 1 NOUVELLE-CALEDONIE'), shortName('Nouvelle-Calédonie 1ère'))
  assert.equal(shortName('MARTINIQUE LA 1ERE'), shortName('Martinique 1ère'))
  assert.notEqual(shortName('|FR|FHD|= MY TF1'), 'tf1')
  assert.notEqual(shortName('Canal+'), shortName('Canal'))
  assert.notEqual(shortName('France 2'), shortName('France 3'))
})

test('fichier XMLTV, compressé et en petits morceaux', async () => {
  for (const data of [Buffer.from(xml), gzipSync(xml)]) {
    const body = new ReadableStream({ start(c) { for (let i = 0; i < data.length; i += 7) c.enqueue(new Uint8Array(data.subarray(i, i + 7))); c.close() } })
    const file = await readXmltv(body, new XmltvReader(channels, now - HOUR, now + 26 * HOUR))
    assert.deepEqual(Object.keys(file.programmes).sort(), ['f2', 'tf1.fr'])
    const [p] = file.programmes['tf1.fr']
    assert.deepEqual([p.title, p.description], ["Journal & météo d'été", 'Résumé'])
    assert.equal(p.start, Math.floor((now - HOUR / 2) / 1000) * 1000)
    assert.deepEqual(file.programmes.f2.map(x => x.title), ['Télématin'])
  }
})

test('chaînes étrangères du même nom', () => {
  for (const [name, category] of [['|FR|FHD|= CANAL+', '|FR| FRANCE FHD'], ['CANAL+', 'Généralistes'], ['BE | TF1', ''], ['HD | M6', undefined], ['LCI: direct', 'TNT'], ['|FR| CANAL+', 'AFRIQUE']]) {
    assert.equal(isForeign(name, category), false, name)
  }
  for (const [name, category] of [['|PL| CANAL+', ''], ['CANAL+ HD', 'POLAND FHD'], ['DE: ARTE', ''], ['Arte', '[DE] Allgemein'], ['TUR | M6', ''], ['CANAL+', 'Pologne']]) {
    assert.equal(isForeign(name, category), true, name)
  }
})

/** Vraie API sur un faux serveur ; [answers] : réponse par action ou page. */
function guide(answers, cache, more = {}) {
  const asked = []
  const api = new XtreamApi({ server: 'http://s', username: 'u', password: 'p' }, async url => {
    const key = url.includes('xmltv.php') ? 'xmltv' : new URL(url).searchParams.get('action')
    asked.push(key)
    const a = answers[key]
    if (typeof a === 'number') return new Response('', { status: a })
    return new Response(typeof a === 'string' ? a : JSON.stringify(a ?? { epg_listings: [] }))
  })
  return { guide: new Guide({ api, channels: async () => channels, cache, ...more }), asked }
}
const listing = { epg_listings: [{ title: b64('Direct'), start_timestamp: now / 1000 - 60, stop_timestamp: now / 1000 + 600 }] }

test('chaque façon de fournir le programme est trouvée', async () => {
  const short = guide({ get_short_epg: listing })
  assert.equal((await short.guide.programmes('1', 4))[0].title, 'Direct')
  assert.deepEqual([short.guide.status.step, short.asked.length], ['short', 1])

  const table = guide({ get_simple_data_table: listing })
  assert.equal((await table.guide.programmes('1', 4))[0].title, 'Direct')
  assert.equal(table.guide.status.step, 'table')

  let saved
  const cache = { load: async () => saved, save: g => { saved = JSON.parse(JSON.stringify(g)) } }
  const file = guide({ xmltv: xml }, cache)
  const all = await Promise.all(['1', '2', '3'].map(id => file.guide.programmes(id, 4)))
  assert.deepEqual(all.map(l => l[0]?.title), ["Journal & météo d'été", 'Télématin', undefined])
  assert.deepEqual(file.guide.status, { step: 'xmltv', channels: 2 })
  assert.equal(file.asked.filter(a => a === 'xmltv').length, 1)

  const again = guide({ xmltv: 500 }, cache)
  assert.equal((await again.guide.programmes('2', 4))[0].title, 'Télématin')
  assert.ok(!again.asked.includes('xmltv'))
})

test('aucun programme et panne sont distingués', async () => {
  const none = guide({ xmltv: '<tv></tv>' })
  assert.deepEqual(await none.guide.programmes('1', 4), [])
  assert.equal(none.guide.status.step, 'none')
  const down = guide({ get_short_epg: 500, get_simple_data_table: 500, xmltv: 500 })
  assert.deepEqual(await down.guide.programmes('1', 4), [])
  assert.equal(down.guide.status.step, 'error')
  assert.match(down.guide.status.message, /500/)
})

test('le guide gratuit complète les chaînes françaises oubliées', async () => {
  const list = parseItems([
    { stream_id: 1, name: '|FR|FHD|= TF1', epg_channel_id: 'x1', category_id: '1' },
    { stream_id: 2, name: '|PL|= TF1', epg_channel_id: null, category_id: '2' },
    { stream_id: 3, name: '|FR|FHD|= FRANCE 2', epg_channel_id: 'f2.prov', category_id: '1' },
    { stream_id: 4, name: '|FR|FHD|= CANAL+ SPORT', epg_channel_id: 'cs', category_id: '1' },
  ], 'live')
  const free = xml.replaceAll('F2', 'autre2').replace('France 2', 'Autre')
  let read = 0
  const more = { channels: async () => list, categories: async () => ({ 1: '|FR| FRANCE FHD', 2: '|PL| POLSKA' }), free: async reader => { read++; return readXmltv(new Response(free).body, reader) } }
  const own = `<tv><programme start="${stamp(now)}" stop="${stamp(now + HOUR)}" channel="f2.prov"><title>Du fournisseur</title></programme></tv>`
  // Le fournisseur répond pour une chaîne, donc « tout va bien » de son côté.
  const g = guide({ xmltv: own }, undefined, more)
  g.guide.status = { step: 'short' }
  const titles = await Promise.all(['1', '2', '3', '4'].map(id => g.guide.programmes(id, 4).then(l => l[0]?.title)))
  assert.deepEqual(titles, ["Journal & météo d'été", undefined, 'Du fournisseur', undefined])
  assert.equal(read, 1)
  assert.deepEqual(await g.guide.summary(), { step: 'short', free: 1 })

  const none = guide({}, undefined, more)
  assert.equal((await none.guide.programmes('1', 4))[0].title, "Journal & météo d'été")
  assert.deepEqual(await none.guide.summary(), { step: 'none', free: 1 })

  const down = guide({}, undefined, { ...more, free: async () => { throw new Error('hors ligne') } })
  assert.deepEqual(await down.guide.programmes('1', 4), [])
  assert.deepEqual(await down.guide.summary(), { step: 'none', free: 0 })
})
