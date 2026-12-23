'use strict'
// Programme TV. Selon les fournisseurs, il arrive chaîne par chaîne ou dans un seul gros fichier XMLTV.
const { createGunzip } = require('node:zlib')
const { Readable } = require('node:stream')

const HOUR = 3600_000
const KEEP = 6 * HOUR // durée de vie du fichier complet
const SAMPLE = 6

const text = v => (typeof v === 'string' || typeof v === 'number') && String(v).trim() !== '' ? String(v).trim() : null

/** Texte en base64 en principe, mais certains serveurs l'envoient tel quel. */
function decode(value) {
  const raw = text(value)
  if (!raw) return ''
  if (raw.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    try {
      const plain = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(raw, 'base64'))
      if (!/[\u0000-\u0008\u000e-\u001f]/.test(plain)) return plain.trim()
    } catch { /* ce n'était pas du base64 */ }
  }
  return raw
}

/** « 2026-12-23 20:50:00 » à l'heure du serveur ; [offset] : son avance sur l'heure universelle. */
function parseDate(value, offset) {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(text(value) ?? '')
  return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] ?? 0) - offset : 0
}

/** Avance de l'horloge du serveur sur l'heure universelle, au quart d'heure près. */
function serverOffset(info) {
  const now = Number(text(info?.timestamp_now)) * 1000
  const local = parseDate(info?.time_now, 0)
  return now && local ? Math.round((local - now) / (HOUR / 4)) * (HOUR / 4) : 0
}

function parseEpg(root, offset = 0) {
  const listings = root?.epg_listings ?? root
  return (listings && typeof listings === 'object' ? Object.values(listings) : [])
    .filter(e => e && typeof e === 'object')
    .map(e => ({
      title: decode(e.title), description: decode(e.description),
      start: Number(text(e.start_timestamp)) * 1000 || parseDate(e.start, offset),
      end: Number(text(e.stop_timestamp) ?? text(e.end_timestamp)) * 1000 || parseDate(e.end ?? e.stop, offset),
    }))
    .filter(e => e.title && e.start && e.end > e.start).sort((a, b) => a.start - b.start)
}

const OVERSEAS = 'nouvellecaledonie|reunion|guyane|martinique|guadeloupe|polynesie'
const SAME = [
  [/^(?:lcp|lcpan|lcpassembleenationale|lcppublicsenat|publicsenat|lcpps)$/, 'lachaineparlementaire'],
  [/^tv5mondefbs$|^tv5$/, 'tv5monde'],
  [/^lequipe(?:21|tv)$/, 'lequipe'],
  [/^franceinfotv$/, 'franceinfo'],
  [/^bfm$/, 'bfmtv'],
  [new RegExp(`^(?:france1|la1ere|outremer1ere)(${OVERSEAS})(?:1ere)?$`), (_, place) => `${place}1ere`],
  [new RegExp(`^(?:france)?(${OVERSEAS})(?:la)?(?:1|1ere|premiere)$`), (_, place) => `${place}1ere`],
]

/** Nom de chaîne réduit à l'essentiel : « |FR|FHD|= TF1 », « FR: TF1 HD » et « TF1 » se valent. */
function shortName(name) {
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^\s*[|[(]?\s*[a-z]{2,3}\s*[|\])]\s*|^\s*[a-z]{2,3}\s*[:-]\s+/, '')
    .replace(/\+/g, ' plus ')
    .replace(/\b(hd|fhd|uhd|sd|lq|hdr|4k|8k|hevc|h26[45]|raw|vip|backup|secours|1080p?|720p?|2160p?|\d\dfps)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '')
  for (const [from, to] of SAME) if (from.test(plain)) return plain.replace(from, to)
  return plain
}

// Pays francophones, plus les étiquettes de qualité qui ressemblent à un pays.
const FRENCH = new Set(['fr', 'be', 'ch', 'lu', 'mc', 're', 'gp', 'mq', 'gf', 'nc', 'pf', 'hd', 'sd', 'tv'])
const FOREIGN = /^(?:usa|ger|deu|ita|esp|spa|por|prt|pol|tur|ara|arb|alb|rom|rou|ned|nld|swe|nor|dan|dnk|gre|grc|rus|ukr|bul|cro|hrv|srb|exy|mex|bra|arg|can|qcf|ind|pak|afr|kur|irn|isr|lat|eng|gbr)$/
const ABROAD = /\b(?:german|deutsch|allemagne|poland|polska|pologne|spain|espagne|espana|ital|portug|turk|turquie|arab|maroc|morocco|alger|tunis|roman|roumanie|netherlands|pays[- ]bas|canad|quebec|united|english|sweden|russia|bulgari|greece|grece|albani|brazil|bresil|africa|afrique|latin|india)/
/** Pays annoncé au début : « |PL| », « DE: », « [IT] » ; null sans étiquette. */
const country = name => /^[\s|[(]*([a-z]{2,3})\s*[|\])=:]|^\s*([a-z]{2,3})\s+-\s/i.exec(name ?? '')?.slice(1).find(Boolean).toLowerCase() ?? null

/** Chaîne d'un autre pays : « |PL| Canal+ » n'a pas le programme de Canal+ en France. */
function isForeign(name, category) {
  for (const text of [name, category]) {
    const code = country(text)
    if (code === 'fr') return false
    if (code && (FOREIGN.test(code) || (code.length === 2 && !FRENCH.has(code)))) return true
  }
  return ABROAD.test((category ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return name ? ENTITIES[name] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : all
  }).trim()

/** « 20261223205000 +0100 » ; sans fuseau, c'est l'heure universelle. */
function xmlDate(value) {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d):?(\d\d))?/.exec(value ?? '')
  if (!m) return 0
  const shift = m[7] ? (m[7] === '-' ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9])) * 60_000 : 0
  return Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] ?? 0) - shift
}

/** Lit un fichier XMLTV par morceaux, sans jamais le garder en entier : il dépasse parfois 100 Mo. */
class XmltvReader {
  /** @param channels chaînes du compte ; @param from, to période à garder */
  constructor(channels, from, to) {
    Object.assign(this, { from, to })
    this.ids = new Set(channels.map(c => c.epg?.toLowerCase()).filter(Boolean))
    this.names = new Set(channels.map(c => shortName(c.name)).filter(Boolean))
    this.aliases = {} // nom réduit → identifiant dans le fichier
    this.programmes = {}
    this.buffer = ''
  }

  push(chunk) {
    this.buffer += chunk
    const element = /<(channel|programme)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g
    let end = 0
    for (let m; (m = element.exec(this.buffer));) { end = element.lastIndex; this[m[1]](m[2], m[3] ?? '') }
    this.buffer = this.buffer.slice(end)
    if (!end && this.buffer.length > 4e6) this.buffer = ''
  }

  attribute(attributes, name) { return new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes)?.slice(1).find(v => v !== undefined) }

  channel(attributes, body) {
    const id = unescape(this.attribute(attributes, 'id') ?? '').toLowerCase()
    if (!id) return
    for (const m of body.matchAll(/<display-name[^>]*>([\s\S]*?)<\/display-name>/g)) {
      const name = shortName(unescape(m[1]))
      if (this.names.has(name)) { this.aliases[name] ??= id; this.ids.add(id) }
    }
  }

  programme(attributes, body) {
    const id = unescape(this.attribute(attributes, 'channel') ?? '').toLowerCase()
    if (!this.ids.has(id)) return
    const start = xmlDate(this.attribute(attributes, 'start')), end = xmlDate(this.attribute(attributes, 'stop'))
    if (!start || end <= Math.max(start, this.from) || start >= this.to) return
    const read = tag => unescape(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(body)?.[1] ?? '')
    const title = read('title')
    if (title) (this.programmes[id] ??= []).push({ title, description: read('desc').slice(0, 300), start, end })
  }

  result() {
    for (const list of Object.values(this.programmes)) list.sort((a, b) => a.start - b.start)
    return { aliases: this.aliases, programmes: this.programmes }
  }
}

/** Lit le corps d'une réponse, compressé en gzip ou non. */
async function readXmltv(body, reader) {
  let stream = Readable.fromWeb(body)
  const first = (await stream.iterator({ destroyOnReturn: false }).next()).value
  if (!first) return reader.result()
  const rest = stream
  stream = Readable.from((async function* () { yield Buffer.from(first); for await (const c of rest) yield Buffer.from(c) })())
  if (first[0] === 0x1f && first[1] === 0x8b) {
    const zip = createGunzip()
    stream.on('error', e => zip.destroy(e))
    stream = stream.pipe(zip)
  }
  const decoder = new TextDecoder()
  for await (const chunk of stream) reader.push(decoder.decode(chunk, { stream: true }))
  return reader.result()
}

const useful = list => list.some(p => p.end > Date.now())

/** Fichier XMLTV téléchargé une fois, puis gardé quelques heures. [cache] { load, save } le garde entre deux ouvertures. */
class GuideFile {
  constructor({ fetch, channels, cache }) { Object.assign(this, { fetch, channels, cache }) }

  get() {
    if (this.loading && Date.now() - this.at < KEEP) return this.loading
    if (Date.now() - this.failedAt < 60_000) return Promise.reject(this.error)
    this.at = Date.now()
    const loading = this.loading = this.load()
    loading.catch(e => { if (this.loading === loading) Object.assign(this, { loading: null, failedAt: Date.now(), error: e }) })
    return loading
  }

  async load() {
    const saved = await this.cache?.load()
    if (saved && Date.now() - saved.at < KEEP) { this.at = saved.at; return saved }
    const now = Date.now()
    const file = await this.fetch(new XmltvReader(await this.channels(), now - HOUR, now + 26 * HOUR))
    if (Object.keys(file.programmes).length) this.cache?.save({ at: now, ...file })
    return file
  }

  async of(channel) {
    const { programmes, aliases } = await this.get()
    return programmes[channel.epg?.toLowerCase()] ?? programmes[aliases[shortName(channel.name)]] ?? []
  }
}

/** Guide gratuit des chaînes françaises de la TNT, mis à jour chaque jour. */
const FREE_GUIDE = 'https://raw.githubusercontent.com/Catch-up-TV-and-More/xmltv/master/tv_guide_fr.xml'

/**
 * Trouve où le fournisseur range ses programmes : par chaîne ("short", "table") ou dans un fichier ("xmltv").
 * Les chaînes françaises qu'il oublie sont complétées par le guide gratuit.
 * @param channels donne les chaînes du compte ; @param categories donne { id: nom } ;
 * @param free lit le guide gratuit ; @param cache, freeCache gardent les fichiers entre deux ouvertures
 */
class Guide {
  constructor({ api, channels, categories = async () => ({}), free, cache, freeCache }) {
    Object.assign(this, { api, channels, categories })
    this.file = new GuideFile({ fetch: reader => api.xmltv(reader), channels, cache })
    this.free = free && new GuideFile({ fetch: free, channels, cache: freeCache })
    this.status = { step: 'checking' }
    this.running = 0
    this.waiting = []
  }

  async programmes(id, limit) {
    const channel = await this.channel(id).catch(() => null)
    const list = await this.provided(id, limit, channel).catch(() => [])
    if (useful(list) || !channel) return list
    // Avant la recherche complète, qui peut être longue.
    const free = await this.fromFree(channel).catch(() => [])
    if (useful(free)) return free
    if (['checking', 'error'].includes(this.status.step)) {
      const { step } = await this.search()
      if (step === 'table' || step === 'xmltv') return this.provided(id, limit, channel).catch(() => [])
    }
    // Le fichier du fournisseur est lourd : seulement pour une chaîne qui devrait y être.
    if (!channel.epg || !['short', 'table'].includes(this.status.step)) return list
    return this.file.of(channel).catch(() => list)
  }

  /** Programme donné par le fournisseur, de la façon trouvée jusqu'ici. */
  async provided(id, limit, channel) {
    if (this.status.step === 'xmltv') return channel ? this.file.of(channel) : []
    if (this.status.step === 'table') return this.ask(() => this.api.epgTable(id))
    const list = await this.ask(() => this.api.epg(id, limit))
    if (useful(list)) this.status = { step: 'short' }
    return list
  }

  async fromFree(channel) {
    if (!this.free || isForeign(channel.name, (await this.categories())[channel.category])) return []
    return this.free.of({ name: channel.name })
  }

  async channel(id) {
    const all = await this.channels()
    if (this.byId?.all !== all) this.byId = { all, map: new Map(all.map(c => [c.id, c])) }
    return this.byId.map.get(id)
  }

  /** Deux demandes à la fois au plus : certains serveurs bloquent au-delà. */
  async ask(request) {
    if (this.running >= 2) await new Promise(r => this.waiting.push(r))
    else this.running++
    try { return await request() } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
  }

  /** Une seule recherche par session ; après une panne, on peut recommencer au bout d'une minute. */
  search() {
    if (this.searching && !(this.status.step === 'error' && Date.now() - this.failedAt > 60_000)) return this.searching
    this.searching = this.look().then(status => {
      // Entre-temps, une chaîne a pu répondre normalement.
      if (this.status.step !== 'short') this.status = status
      if (status.step === 'error') this.failedAt = Date.now()
      return this.status
    })
    return this.searching
  }

  async look() {
    let error, answered = false
    const attempt = async ask => {
      try { const r = await ask(); answered = true; return r } catch (e) { error = e; return null }
    }
    const all = await attempt(() => this.channels())
    if (!all) return { step: 'error', message: error.message }
    answered = false
    const linked = all.filter(c => c.epg)
    const pool = linked.length ? linked : all
    const sample = [...new Set(Array.from({ length: SAMPLE }, (_, i) => pool[Math.floor(i * pool.length / SAMPLE)]))].filter(Boolean)
    for (const [step, ask] of [['short', id => this.api.epg(id, 4)], ['table', id => this.api.epgTable(id)]]) {
      for (const { id } of sample) if (useful(await attempt(() => this.ask(() => ask(id))) ?? [])) return { step }
    }
    const file = await attempt(() => this.file.get())
    const count = file ? Object.values(file.programmes).filter(useful).length : 0
    if (count) return { step: 'xmltv', channels: count }
    return answered ? { step: 'none' } : { step: 'error', message: error?.message }
  }

  /** Ce qui a été trouvé, une fois tout cherché ; [free] : chaînes que le guide gratuit connaît. */
  async summary() {
    const found = ['short', 'table', 'xmltv'].includes(this.status.step) ? this.status : await this.search()
    let free = 0
    try {
      for (const channel of await this.channels()) if (useful(await this.fromFree(channel))) free++
    } catch { /* guide gratuit injoignable */ }
    return { ...found, free }
  }
}

module.exports = { Guide, FREE_GUIDE, XmltvReader, readXmltv, parseEpg, serverOffset, shortName, isForeign, decode }
