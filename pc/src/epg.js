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

/** Nom de chaîne réduit à l'essentiel : « FR | TF1 FHD » et « TF1 » se valent. */
const shortName = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/^\s*[|[(]?\s*[a-z]{2,3}\s*[|\])]\s*|^\s*[a-z]{2,3}\s*[:-]\s+/, '')
  .replace(/\+/g, ' plus ')
  .replace(/\b(hd|fhd|uhd|sd|4k|8k|hevc|h26[45]|raw|vip|1080p?|720p?|\d\dfps)\b/g, ' ')
  .replace(/[^a-z0-9]/g, '')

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

/**
 * Trouve où le fournisseur range ses programmes : par chaîne ("short", "table") ou dans un fichier ("xmltv").
 * @param channels donne les chaînes du compte ; @param cache { load, save } garde le fichier entre deux ouvertures
 */
class Guide {
  constructor({ api, channels, cache }) {
    Object.assign(this, { api, channels, cache })
    this.status = { step: 'checking' }
  }

  async programmes(id, limit) {
    const { step } = this.status
    if (step === 'xmltv') return this.fromFile(id)
    if (step === 'table') return this.api.epgTable(id)
    const list = await this.api.epg(id, limit).catch(() => [])
    if (useful(list)) { this.status = { step: 'short' }; return list }
    if (step === 'short') return list
    const found = (await this.search()).step
    return found === 'table' || found === 'xmltv' ? this.programmes(id, limit) : list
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
      for (const { id } of sample) if (useful(await attempt(() => ask(id)) ?? [])) return { step }
    }
    const file = await attempt(() => this.file())
    const count = file ? Object.values(file.programmes).filter(useful).length : 0
    if (count) return { step: 'xmltv', channels: count }
    return answered ? { step: 'none' } : { step: 'error', message: error?.message }
  }

  file() {
    if (this.loading && Date.now() - this.loadedAt < KEEP) return this.loading
    this.loadedAt = Date.now()
    const loading = this.loading = (async () => {
      const saved = await this.cache?.load()
      if (saved && Date.now() - saved.at < KEEP) { this.loadedAt = saved.at; return saved }
      const now = Date.now()
      const file = await this.api.xmltv(new XmltvReader(await this.channels(), now - HOUR, now + 26 * HOUR))
      if (Object.keys(file.programmes).length) this.cache?.save({ at: now, ...file })
      return file
    })()
    loading.catch(() => { if (this.loading === loading) this.loading = null })
    return loading
  }

  async fromFile(id) {
    const [file, all] = await Promise.all([this.file(), this.channels()])
    if (this.byId?.all !== all) this.byId = { all, map: new Map(all.map(c => [c.id, c])) }
    const channel = this.byId.map.get(id)
    if (!channel) return []
    return file.programmes[channel.epg?.toLowerCase()] ?? file.programmes[file.aliases[shortName(channel.name)]] ?? []
  }
}

module.exports = { Guide, XmltvReader, readXmltv, parseEpg, serverOffset, shortName, decode }
