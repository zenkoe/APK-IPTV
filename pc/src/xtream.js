'use strict'
const { parseEpg, readXmltv, serverOffset } = require('./epg')
// API Xtream Codes. Les serveurs sont peu rigoureux (nombres en chaînes, null, tableau vide au lieu
// d'objet, entrées incomplètes) : rien ici ne suppose un type précis.

class XtreamError extends Error {}
/** Pas de réponse : le réseau n'est peut-être pas encore là. */
const unreachable = message => Object.assign(new XtreamError(message), { unreachable: true })

const USER_AGENT = 'IPTVPlayer/1.0 (Windows)'
const text = v => (typeof v === 'string' || typeof v === 'number') && String(v).trim() !== '' ? String(v).trim() : null
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
const list = v => (Array.isArray(v) ? v : obj(v) ? Object.values(v) : []).filter(obj)
const image = v => (/^https?:/.test(text(v) ?? '') ? text(v) : null)
const rating = v => (parseFloat(text(v)) > 0 ? parseFloat(text(v)).toFixed(1) : null)
/** Identifiant YouTube de la bande-annonce, donné seul ou dans une adresse. */
const trailer = v => (/^[\w-]{11}$/.exec(text(v) ?? '')?.[0] ?? /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})(?![\w-])/.exec(text(v) ?? '')?.[1] ?? null)
/** Année donnée par le serveur, sinon celle du titre : « Film (2024) » ou « Film - 2024 ». */
function yearOf(r, name) {
  const given = [r.year, r.releaseDate, r.release_date, r.releasedate].map(v => text(v)?.match(/(?:19|20)\d\d/)?.[0]).find(Boolean)
  const found = name.match(/[([]((?:19|20)\d\d)[)\]]|\s-\s((?:19|20)\d\d)\s*$/)
  return Number(given ?? found?.[1] ?? found?.[2]) || null
}

/** Accepte une adresse, avec ou sans http://, ou un lien M3U complet (get.php?username=…&password=…). */
function parseServer(raw) {
  let input = String(raw ?? '').trim()
  if (!input) return null
  if (!input.includes('://')) input = 'http://' + input
  let url
  try { url = new URL(input) } catch { return null }
  if (!/^https?:$/.test(url.protocol) || !url.hostname) return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (/\.php$/.test(parts.at(-1) ?? '') || parts.at(-1) === 'c') parts.pop()
  return {
    server: [url.origin, ...parts].join('/'),
    username: url.searchParams.get('username'),
    password: url.searchParams.get('password'),
  }
}

function parseAccount(root) {
  const user = obj(obj(root)?.user_info)
  if (!user) throw new XtreamError('Ce serveur ne répond pas comme un serveur Xtream Codes.')
  if (text(user.auth) === '0') throw new XtreamError('Identifiant ou mot de passe refusé.')
  const status = text(user.status)
  if (/^expired$/i.test(status)) throw new XtreamError('Cet abonnement a expiré.')
  if (/^(banned|disabled)$/i.test(status)) throw new XtreamError('Ce compte est désactivé par le fournisseur.')
  return {
    status,
    expiresAt: Number(text(user.exp_date)) * 1000 || null,
    maxConnections: text(user.max_connections),
    activeConnections: text(user.active_cons),
    formats: Array.isArray(user.allowed_output_formats) ? user.allowed_output_formats.map(text).filter(Boolean) : [],
  }
}

/** Numéro du titre chez TMDB, quand le fournisseur le donne. */
const tmdb = r => /^[1-9]\d*$/.exec(text(r.tmdb_id) ?? text(r.tmdb) ?? '')?.[0] ?? null

const parseCategories = root => list(root).filter(c => text(c.category_id))
  .map(c => ({ id: text(c.category_id), name: text(c.category_name) ?? `Catégorie ${text(c.category_id)}` }))

function parseItems(root, kind) {
  const seen = new Set()
  const out = []
  for (const r of list(root)) {
    const id = text(kind === 'series' ? r.series_id : r.stream_id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({
      kind, id, key: `${kind}:${id}`,
      name: text(r.name) ?? 'Sans titre',
      image: image(kind === 'series' ? r.cover : r.stream_icon),
      category: text(r.category_id) ?? '',
      ext: text(r.container_extension),
      rating: rating(r.rating),
      ...(kind !== 'live' && {
        year: yearOf(r, text(r.name) ?? ''), genre: text(r.genre),
        people: [r.cast, r.actors, r.director].map(text).filter(Boolean).join(', ') || null,
        tmdb: tmdb(r),
      }),
      // Jours d'enregistrements gardés par le serveur, 0 sans replay.
      ...(kind === 'live' && { epg: text(r.epg_channel_id), replay: text(r.tv_archive) === '1' ? Number(text(r.tv_archive_duration)) || 1 : 0 }),
      added: Number(text(kind === 'series' ? r.last_modified : r.added)) || 0,
    })
  }
  return out
}

function parseDetails(root) {
  const info = obj(obj(root)?.info) ?? {}
  // "episodes" est soit {"1":[…]}, soit [[…],[…]].
  const groups = obj(root)?.episodes
  const seasons = new Map()
  if (groups && typeof groups === 'object') {
    Object.entries(groups).forEach(([key, episodes], index) => {
      list(episodes).forEach((e, i) => {
        const id = text(e.id)
        if (!id) return
        const season = Array.isArray(groups) ? Number(text(e.season)) || index + 1 : Number(key)
        const number = Number(text(e.episode_num)) || i + 1
        if (!seasons.has(season)) seasons.set(season, [])
        seasons.get(season).push({
          id, number, title: text(e.title) ?? `Épisode ${number}`,
          ext: text(e.container_extension), duration: text(obj(e.info)?.duration), image: image(obj(e.info)?.movie_image),
        })
      })
    })
  }
  return {
    plot: text(info.plot) ?? text(info.description),
    genre: text(info.genre),
    cast: text(info.cast) ?? text(info.actors),
    director: text(info.director),
    tmdb: tmdb(info),
    date: text(info.releasedate) ?? text(info.releaseDate) ?? text(info.release_date),
    duration: text(info.duration) === '00:00:00' ? null : text(info.duration),
    rating: rating(info.rating),
    image: image(info.movie_image) ?? image(info.cover_big) ?? image(info.cover),
    trailer: trailer(info.youtube_trailer) ?? trailer(info.trailer),
    // Grande image horizontale : une liste ou une seule adresse.
    backdrop: [info.backdrop_path].flat().map(image).find(Boolean) ?? null,
    ext: text(obj(obj(root)?.movie_data)?.container_extension),
    seasons: [...seasons].sort((a, b) => a[0] - b[0])
      .map(([number, episodes]) => ({ number, episodes: episodes.sort((a, b) => a.number - b.number) })),
  }
}

const LISTS = {
  live: ['get_live_categories', 'get_live_streams'],
  movie: ['get_vod_categories', 'get_vod_streams'],
  series: ['get_series_categories', 'get_series'],
}

class XtreamApi {
  constructor(account, fetch) {
    this.account = account
    this.fetch = fetch
    this.offset = 0
  }

  async get(action, params = {}) {
    const body = await this.request('player_api.php', { ...(action && { action }), ...params }, r => r.text())
    if (!body.trim()) return null
    try { return JSON.parse(body) } catch {
      throw new XtreamError("Réponse illisible : ce n'est peut-être pas un serveur Xtream Codes.")
    }
  }

  /** Demande une page du serveur et la donne à lire à [read]. */
  async request(page, params, read, timeout = 60_000) {
    const { server, username, password } = this.account
    const query = new URLSearchParams({ username, password, ...params })
    let response
    try {
      response = await this.fetch(`${server}/${page}?${query}`, {
        headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(timeout), cache: 'no-store',
      })
      if (response.ok) return await read(response)
    } catch (e) {
      const reason = `${e.name} ${e.message} ${e.cause?.code ?? ''}`
      if (/Timeout|TIMED_OUT/i.test(reason)) throw unreachable('Le serveur met trop de temps à répondre.')
      if (/NOT_RESOLVED|ENOTFOUND/.test(reason)) throw unreachable("Serveur introuvable. Vérifiez l'adresse et votre connexion.")
      if (/CERT|SSL/.test(reason)) throw new XtreamError("Connexion HTTPS impossible. Essayez l'adresse en http://.")
      throw unreachable("Connexion au serveur impossible. Vérifiez l'adresse, le port et votre réseau.")
    }
    if (response.status === 401 || response.status === 403) {
      throw new XtreamError(`Accès refusé par le serveur (${response.status}). Vérifiez vos identifiants.`)
    }
    throw new XtreamError(`Le serveur a répondu avec l'erreur ${response.status}.`)
  }

  async login() {
    const root = await this.get()
    this.offset = serverOffset(root?.server_info)
    return parseAccount(root)
  }

  async catalog(kind) {
    const [categories, streams] = LISTS[kind]
    const [c, s] = await Promise.all([this.get(categories), this.get(streams)])
    const items = parseItems(s, kind)
    const used = new Set(items.map(i => i.category))
    const all = parseCategories(c)
    return { categories: all.filter(x => used.has(x.id)), items, ...(kind === 'live' && { names: Object.fromEntries(all.map(x => [x.id, x.name])) }) }
  }

  async details(kind, id) {
    return parseDetails(await (kind === 'series'
      ? this.get('get_series_info', { series_id: id }) : this.get('get_vod_info', { vod_id: id })))
  }

  /** Programme en cours et suivants, `limit` émissions au plus. */
  async epg(id, limit) { return parseEpg(await this.get('get_short_epg', { stream_id: id, limit: String(limit) }), this.offset) }
  /** Tout le programme connu d'une chaîne, passé compris. */
  async epgTable(id) { return parseEpg(await this.get('get_simple_data_table', { stream_id: id }), this.offset) }
  /** Fichier de guide complet, lu par morceaux. */
  xmltv(reader) { return this.request('xmltv.php', {}, r => readXmltv(r.body, reader), 300_000) }

  streamUrl(type, id, ext) {
    const { server, username, password } = this.account
    return [server, type, ...[username, password, `${id}.${ext}`].map(encodeURIComponent)].join('/')
  }
}

module.exports = { XtreamApi, XtreamError, USER_AGENT, parseServer, parseAccount, parseCategories, parseItems, parseDetails, parseEpg }
