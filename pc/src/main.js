'use strict'
const { app, BrowserWindow, ipcMain, net, Notification, safeStorage, screen, shell, Menu } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { XtreamApi, XtreamError, parseServer } = require('./xtream')
const { Store } = require('./store')
const { Player, liveEntry } = require('./player')
const { arrange, latest, sortReminders, neighbours } = require('./library')
const { Catalogs } = require('./catalogs')
const { forSide, unseen } = require('./changes')
const { MAX_NUMBER, myChannels } = require('./ui/numbers')
const { toggleActor, renewActor } = require('./ui/actors')
const followed = require('./followed')
const { watchedSeries } = require('./ui/retro')
const { Guide, FREE_GUIDE, readXmltv } = require('./epg')
const { knownChannels } = require('./welcome')
const { Updates } = require('./update')
const { mpvKey, keyLabel, pageKey, chosenKeys, isTaken } = require('./keys')
const { canEmbed, raise } = require('./native')
const { Mini } = require('./mini')
const { Zap } = require('./zap')
const { Trailer } = require('./trailer')
const { People } = require('./people')
const { airing } = require('./airing')
const { MARK, Startup, patiently } = require('./startup')
const { PhoneKeyboard, localAddress, qr } = require('./phone')

// Dossier de l'ancien nom de l'app : le changer ferait perdre les comptes et favoris déjà enregistrés.
app.setPath('userData', process.env.IPTV_DATA ?? path.join(app.getPath('appData'), 'IPTV Player'))
if (!app.requestSingleInstanceLock()) app.exit()
app.setAppUserModelId('com.iptvplayer.pc') // sans lui, Windows n'affiche pas les notifications

let window, store, player, session, updates, mini, trailer, phone, startup
let early = process.argv.includes(MARK) // ouverte par Windows, à l'allumage du PC
let quitting = false
const people = new People((url, options) => net.fetch(url, options))
const today = () => new Date().toLocaleDateString('sv') // « 2026-12-26 »
const versions = forSide(require('./nouveautes.json'), 'pc')
const KINDS = ['live', 'movie', 'series']

const crypt = {
  encrypt: s => (safeStorage.isEncryptionAvailable() ? 'c:' + safeStorage.encryptString(s).toString('base64') : 'p:' + s),
  decrypt: s => {
    if (s.startsWith('p:')) return s.slice(2)
    try { return safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')) } catch {
      throw new XtreamError('Mot de passe enregistré illisible sur ce PC. Supprimez le compte puis ajoutez-le à nouveau.')
    }
  },
}

async function freeGuide(reader) {
  const response = await net.fetch(process.env.IPTV_FREE_GUIDE || FREE_GUIDE, { signal: AbortSignal.timeout(120_000), cache: 'no-store' })
  if (!response.ok) throw new Error(`guide gratuit : erreur ${response.status}`)
  return readXmltv(response.body, reader)
}

/** Garde le fichier de guide d'un compte sur le disque : il est long à télécharger. */
function guideCache(accountId, name) {
  const file = path.join(app.getPath('userData'), name)
  return {
    load: async () => {
      try { const saved = JSON.parse(await fs.readFile(file, 'utf8')); return saved.accountId === accountId ? saved : null } catch { return null }
    },
    save: guide => fs.writeFile(file, JSON.stringify({ accountId, ...guide })).catch(e => console.error('guide', e.message)),
  }
}

/** Compte connecté, avec catalogues et programme TV gardés en mémoire. */
class Session {
  constructor(api, info, accountId) {
    Object.assign(this, { api, info, accountId })
    this.catalogs = new Catalogs({
      accountId, folder: app.getPath('userData'), fetch: kind => api.catalog(kind),
      changed: kind => { if (session === this) notify('catalog', kind) },
    })
    this.views = {} // catalogues tels que réglés par l'utilisateur
    this.episodes = new Map() // épisodes des séries dont la fiche a été ouverte
    this.guide = new Guide({
      api, free: freeGuide, cache: guideCache(accountId, 'guide.json'), freeCache: guideCache(accountId, 'guide-fr.json'),
      channels: async () => (await this.catalog('live')).items,
      categories: async () => (await this.catalog('live')).names,
    })
    this.epgCache = new Map()
  }

  catalog(kind, refresh) { return this.catalogs.get(kind, refresh) }

  /** Programme d'une chaîne, à partir de maintenant ; vide s'il est inconnu. */
  async epg(id, limit = 4) {
    const key = `${id}/${limit}`
    let entry = this.epgCache.get(key)
    if (!entry || Date.now() - entry.at > (entry.failed ? 60_000 : 600_000)) {
      entry = { at: Date.now(), list: this.guide.programmes(id, limit).catch(() => []) }
      this.epgCache.set(key, entry)
      const made = entry
      made.list.then(l => { made.failed = !l.length && this.guide.status.step === 'error' })
    }
    return (await entry.list).filter(p => p.end > Date.now())
  }
}

async function connect(account) {
  const api = new XtreamApi(account, (url, options) => net.fetch(url, options))
  const info = await api.login()
  if (store.data.welcome === undefined && !store.accounts().length) store.set('welcome', true)
  const accountId = store.saveAccount(account)
  session = new Session(api, info, accountId)
  return overview()
}

/** Mode senior : moins de choix, et tout en plus gros. */
const senior = () => Boolean(store.data.senior)
const zoom = () => window.webContents.setZoomFactor(senior() ? 1.2 : 1)

/** Touches au choix : la chaîne d'avant (`recall`) et l'accueil (`home`), avec leur nom ; `key` vide : aucune. */
const keysNow = () => Object.fromEntries(Object.entries(chosenKeys(store.data)).map(([name, key]) => [name, { key, label: key && keyLabel(key), page: key && pageKey(key) }]))
const KEY_USES = { recall: "revenir à la chaîne d'avant", home: "revenir à l'accueil" }

/** Fin d'abonnement : on prévient une fois par jour. */
const warning = () => `${session.accountId} ${today()}`

function overview() {
  if (!session) return null
  const { name, server, username } = session.api.account
  const { favorites, recents, positions, durations = {}, watched = {}, categories = {}, tastes = {} } = store.user(session.accountId)
  const reminders = store.reminders(session.accountId)
  return { name, server, username, info: session.info, favorites, actors: store.actors(session.accountId), newWorks: store.actorNews(session.accountId).unopened, numbers: store.numbers(session.accountId), recents, positions, durations, watched, episodes: seriesEpisodes(session.accountId), categories, tastes, reminders, format: store.data.format, stable: Boolean(store.data.stable), infos: Boolean(store.data.infos), separate: Boolean(store.data.separate),
    original: Boolean(store.data.originalSound), sounds: store.data.menuSounds !== false, folded: store.data.foldedCategories ?? [],
    keys: keysNow(), grouped: store.data.grouped !== false, storyOrder: Boolean(store.data.storyOrder), quality: store.data.quality ?? null, rest: store.data.rest ?? 3, intro: store.data.intro ?? 'sound', stats: store.stats(session.accountId),
    startLast: Boolean(store.data.startLast), atLogin: startup.on, senior: senior(), welcome: store.data.welcome === true, warned: store.data.warned === warning() }
}

/** Épisodes de chaque série commencée ; `off` : on ne veut plus la suivre. */
const seriesEpisodes = accountId => Object.fromEntries(Object.entries(store.followed(accountId)).filter(([, e]) => e.ids).map(([id, e]) => [id, { ids: e.ids, codes: followed.codesOf(e), off: Boolean(e.off), ...(e.unopened?.length && { unopened: e.unopened }) }]))

/** Historique et positions, après un changement. */
function progress() {
  const { recents, positions, durations = {} } = store.user(need().accountId)
  return { recents, positions, durations }
}

/** Temps de réponse d'Internet, mesuré sur le site des mises à jour ; null s'il ne répond pas. */
async function online() {
  const started = Date.now()
  try {
    await net.fetch('https://github.com/robots.txt', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) })
    return Date.now() - started
  } catch { return null }
}

const need = () => { if (!session) throw new XtreamError('Session fermée. Reconnectez-vous.'); return session }
const upToDate = new WeakSet() // catalogues déjà reportés dans les favoris
let stamps = 0
/** Catalogue réglé par l'utilisateur, avec un numéro qui change dès que son contenu change. */
async function view(kind, refresh) {
  const catalog = await need().catalog(kind, refresh)
  const { accountId, views } = need()
  if (!upToDate.has(catalog)) {
    upToDate.add(catalog)
    store.refresh(accountId, catalog.items)
  }
  const prefs = store.user(accountId).categories?.[kind]
  if (views[kind]?.catalog !== catalog || views[kind].prefs !== prefs) views[kind] = { catalog, prefs, stamp: ++stamps, arranged: arrange(catalog, prefs) }
  return views[kind]
}
const arranged = async kind => (await view(kind)).arranged
const watch = item => player.open(need(), [liveEntry(item)], 0)

/** Vrai si cette chaîne est déjà à l'écran. */
const watchingNow = item => Boolean(player.mpv?.alive) && player.current.key === item.key
/** Zap automatique : dit dans l'app comme sur la vidéo, puis la chaîne s'ouvre, l'app revenant devant s'il le faut. */
const zap = new Zap({
  tell: now => { notify('zap', now); player.zapping(now) },
  open: ({ item }) => {
    if (!session) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    watch(item)
  },
})

/** Annonce les émissions qui commencent : notification du système, bandeau dans l'app, message sur la vidéo. */
const shown = new Set() // une notification libérée de la mémoire ne réagit plus au clic
function checkReminders() {
  if (!session) return
  const { accountId } = session
  const all = store.reminders(accountId)
  const { due, left } = sortReminders(all, Date.now())
  if (left.length === all.length) return
  store.setReminders(accountId, left)
  for (const r of due) {
    if (Zap.wanted(r, Date.now()) && !watchingNow(r.item)) { zap.start(r); continue }
    notify('reminder', r)
    player.message(`${r.item.name} : ${r.title} commence`)
    if (!Notification.isSupported()) continue
    const n = new Notification({ title: r.title, body: `Ça commence sur ${r.item.name}. Cliquez pour regarder.` })
    shown.add(n)
    n.on('close', () => shown.delete(n))
    n.on('click', () => { shown.delete(n); if (session?.accountId === accountId) watch(r.item) })
    n.on('failed', (_e, message) => console.error('notification refusée', message))
    n.show()
  }
}

/** Prévient d'une mise à jour prête quand l'app est derrière une autre fenêtre ; sinon le message dans l'app suffit. */
function tellUpdate(version) {
  if (window.isFocused() || player.mpv || !Notification.isSupported()) return
  const n = new Notification({ title: `Iptv-Zko ${version} est prête`, body: "Cliquez pour ouvrir l'app et l'installer." })
  shown.add(n)
  n.on('close', () => shown.delete(n))
  n.on('click', () => { shown.delete(n); if (window.isMinimized()) window.restore(); window.show(); window.focus() })
  n.show()
}

/** Retient une série commencée, pour annoncer ses prochains épisodes. */
function follow(item) {
  const { accountId, episodes } = need()
  const entry = store.followed(accountId)[item.id]
  if (entry && !entry.off || !episodes.has(item.id)) return
  store.setFollowed(accountId, { [item.id]: followed.start(item, episodes.get(item.id), Date.now()) })
}

/** Séries regardées qu'il faut (re)voir : toutes, d'abord celles qui peuvent avoir de nouveaux épisodes. */
function seriesToCheck({ accountId }, byId) {
  const known = store.followed(accountId)
  const now = Date.now()
  const changed = id => Boolean(known[id]) && known[id].modified !== byId.get(id).added
  // Séries regardées avant que l'app ne les suive : on note seulement ce qui existe.
  const seen = [...store.user(accountId).recents.filter(i => i.kind === 'series').map(i => i.id), ...watchedSeries(store.stats(accountId)), ...Object.keys(known)]
  return [...new Set(seen)].filter(id => byId.has(id) && (!known[id] || followed.needsCheck(known[id], byId.get(id), now)))
    // D'abord celles que le serveur vient de modifier.
    .sort((a, b) => Boolean(known[b]?.ids) - Boolean(known[a]?.ids) || changed(b) - changed(a))
}

/** Regarde les 60 séries suivantes ; trois demandes à la fois, les échecs attendront la prochaine visite. Il en reste tant que `current.waiting` n'est pas vide. */
async function checkSeries(current) {
  const { accountId, api } = current
  const byId = new Map((await current.catalog('series')).items.map(i => [i.id, i]))
  const now = Date.now()
  if (!current.waiting?.length) current.waiting = seriesToCheck(current, byId)
  const waiting = current.waiting.splice(0, 60)
  const found = {}
  await Promise.all([1, 2, 3].map(async () => {
    for (let id; session === current && (id = waiting.shift());) {
      try {
        const item = byId.get(id)
        if (!item) continue // retirée du catalogue entre-temps
        const list = followed.episodesOf((await api.details('series', id)).seasons)
        if (!list.length) continue
        const entry = store.followed(accountId)[id] // relu : la fiche a pu être ouverte entre-temps
        found[id] = entry?.off ? { ...entry, ...followed.listed(list) } : entry ? followed.update(entry, list, item, now) : followed.start(item, list, now)
      } catch {}
    }
  }))
  if (session === current && Object.keys(found).length) store.setFollowed(accountId, found)
}

function closePhone() { phone?.close(); phone = null }

const kindOf = k => { if (!KINDS.includes(k)) throw new Error('type inconnu'); return k }

const handlers = {
  start: () => ({ accounts: store.accounts(), last: store.data.last, early }),
  parseServer: raw => parseServer(raw),
  login({ name, server, username, password }) {
    const parsed = parseServer(server)
    if (!parsed) throw new XtreamError("Saisissez l'adresse du serveur, par exemple http://serveur.com:8080.")
    username = username?.trim() || parsed.username
    password = password?.trim() || parsed.password
    if (!username || !password) throw new XtreamError("Saisissez l'identifiant et le mot de passe.")
    return connect({ name: name?.trim() || new URL(parsed.server).hostname, server: parsed.server, username, password })
  },
  connect(id) {
    const account = store.account(id)
    if (!account) throw new XtreamError('Ce compte n\'existe plus.')
    if (!early) return connect(account)
    early = false
    return patiently(() => connect(account))
  },
  disconnect() { zap.end(false); player.close(); closePhone(); session = null; store.set('last', null) },
  async deleteAccount(id) {
    store.deleteAccount(id)
    await Catalogs.forget(app.getPath('userData'), id)
    return store.accounts()
  },
  version: () => ({ version: app.getVersion(), update: updates?.state ?? null }),
  async checkUpdate() {
    if (!updates) throw new XtreamError('Les mises à jour ne marchent que dans la version installée.')
    try { return await updates.check() } catch { throw new XtreamError('Vérification impossible pour le moment. Réessayez plus tard.') }
  },
  installUpdate() { updates?.install() },
  /** « Plus tard » : l'annonce s'en va de l'app comme de la vidéo. */
  postponeUpdate() { player.announce(null); notify('update', updates?.state ?? null) },
  versions: () => versions,
  /** Ce qui a changé depuis la dernière version ouverte sur ce PC. */
  news() {
    const list = unseen(versions, app.getVersion(), store.data.seen, store.accounts().length > 0)
    if (!list.length || senior()) store.set('seen', app.getVersion())
    if (senior()) return { list: [] } // rien à fermer avant de regarder la télé ; le résumé reste dans Paramètres
    return { list, since: store.data.seen }
  },
  newsRead() { store.set('seen', app.getVersion()) },
  overview,
  /** `known` : numéro du catalogue que la page a déjà ; inutile de lui renvoyer des dizaines de milliers de titres. */
  async catalog(kind, refresh, known) {
    const { stamp, arranged } = await view(kindOf(kind), refresh)
    return stamp === known ? { stamp } : { stamp, catalog: arranged }
  },
  async latest() {
    // Une seule des deux listes suffit si l'autre ne répond pas.
    const lists = await Promise.allSettled([arranged('movie'), arranged('series')])
    if (lists.every(l => l.reason)) throw lists[0].reason
    return lists.flatMap(l => (l.value ? latest(l.value.items, 60) : []))
  },
  setCategories: (kind, prefs) => store.setCategories(need().accountId, kindOf(kind), prefs),
  toggleReminder(reminder) {
    const { accountId } = need()
    const others = store.reminders(accountId).filter(r => r.key !== reminder.key)
    const known = store.reminders(accountId).find(r => r.key === reminder.key)
    // Le même rappel s'enlève ; avec un autre choix (prévenir ou zapper), il change.
    store.setReminders(accountId, known && Boolean(known.auto) === Boolean(reminder.auto) ? others : [...others, reminder])
    return store.reminders(accountId)
  },
  /** Compte à rebours du zap automatique : ouvrir tout de suite, ou rester. */
  endZap(open) { zap.end(Boolean(open)) },
  async details(kind, id) {
    const { api, accountId, episodes } = need()
    const details = await api.details(kindOf(kind), id)
    if (kind !== 'series') return details
    const list = followed.episodesOf(details.seasons)
    episodes.set(id, list)
    const entry = store.followed(accountId)[id]
    if (entry?.off) store.setFollowed(accountId, { [id]: { ...entry, ...followed.listed(list) } })
    if (!entry || entry.off) return details
    const next = { ...followed.update(entry, list, entry.item, Date.now()), pending: [] }
    store.setFollowed(accountId, { [id]: next })
    return { ...details, fresh: next.fresh }
  },
  /** Séries commencées qui ont de nouveaux épisodes pas encore annoncés ; `more` : il reste des séries à regarder, il faut redemander. */
  async newEpisodes() {
    const current = need()
    await (current.checking ??= checkSeries(current).finally(() => { current.checking = null }))
    if (session !== current) return { found: [], more: false }
    const found = Object.values(store.followed(current.accountId)).filter(e => !e.off && e.pending.length).map(e => ({ item: e.item, episodes: e.pending }))
    return { found, more: current.waiting?.length > 0 }
  },
  announced(ids) {
    const all = store.followed(need().accountId)
    store.setFollowed(need().accountId, Object.fromEntries(ids.filter(id => all[id]).map(id => [id, { ...all[id], pending: [] }])))
  },
  /** La fiche de ces séries a été ouverte : leurs nouveaux épisodes ne sont plus à compter. */
  opened(ids) {
    const { accountId } = need()
    const all = store.followed(accountId)
    store.setFollowed(accountId, Object.fromEntries(ids.filter(id => all[id]?.unopened?.length).map(id => [id, { ...all[id], unopened: [] }])))
    return seriesEpisodes(accountId)
  },
  unfollow(id) {
    const { accountId } = need()
    store.setFollowed(accountId, { [id]: { ...store.followed(accountId)[id], off: true, pending: [], fresh: [], unopened: [] } })
    return seriesEpisodes(accountId)
  },
  /** On la suit de nouveau : la série revient dans « Séries à finir ». */
  refollow(id) {
    const { accountId } = need()
    store.setFollowed(accountId, { [id]: { ...store.followed(accountId)[id], off: false } })
    return seriesEpisodes(accountId)
  },
  /** Sort des titres de « Reprendre » ; `removed` sert à les remettre. */
  forget(keys) {
    const removed = store.forget(need().accountId, keys.map(String))
    return { removed, ...progress() }
  },
  restore(removed) {
    store.restore(need().accountId, removed)
    return progress()
  },
  /** Acteurs d'un titre : { cast, tmdb, series }, d'après sa fiche. */
  cast: title => people.cast(title),
  /** Acteurs dont le nom commence comme la recherche. */
  people: text => people.search(text),
  works: id => people.works(id),
  /** « Terminée en 2013 », « Saison 3 annoncée »… ou null : { title, year, tmdb, owned }. */
  airing: title => airing(question => people.ask(question), title, today()),
  epg: id => need().epg(id),
  guide: id => need().epg(id, 60),
  /** Où en est la recherche du programme TV ; [wait] : attendre sa fin. */
  guideStatus: wait => (wait ? need().guide.summary() : need().guide.status),
  toggleFavorite: item => store.toggleFavorite(need().accountId, item),
  /** Ajoute ou retire un acteur préféré, ou complète ce qu'on sait de lui ; renvoie tous les préférés. */
  toggleActor: person => store.setActors(need().accountId, toggleActor(store.actors(session.accountId), person)),
  renewActor: person => store.setActors(need().accountId, renewActor(store.actors(session.accountId), person)),
  /** Nouveautés des acteurs préférés (voir watchActors dans la page). */
  actorNews: () => store.actorNews(need().accountId),
  /** Attend la liste plus récente, si elle est en train d'arriver. */
  updated: kind => need().catalogs.updated(kind),
  /** Sans `unopened`, les titres qu'on n'est pas encore allé voir restent les mêmes. */
  setActorNews({ at, known, pending, unopened }) {
    const { accountId } = need()
    store.setActorNews(accountId, { at, known, pending, unopened: unopened ?? store.actorNews(accountId).unopened })
  },
  /** Ces titres ont été ouverts, ou la page de cet acteur : ils ne sont plus à compter. Rend ceux qui restent. */
  openedWorks({ keys = [], actor }) {
    const { accountId } = need()
    const news = store.actorNews(accountId)
    const unopened = news.unopened.filter(n => !keys.includes(n.item.key) && !n.actors.includes(actor))
    store.setActorNews(accountId, { ...news, unopened })
    return unopened
  },
  /** Numéro d'une chaîne, ou rien pour le retirer ; renvoie tous les numéros. */
  setNumber(item, number) {
    if (item.kind !== 'live' || (number && !(Number.isInteger(number) && number <= MAX_NUMBER && number > 0))) throw new Error('numéro')
    return store.setNumber(need().accountId, item, number)
  },
  /** Renvoie les épisodes des séries commencées : celle-ci vient peut-être de les rejoindre. */
  setWatched(key, on, item) {
    store.setWatched(need().accountId, key, on)
    if (on && item?.kind === 'series') follow(item)
    return seriesEpisodes(need().accountId)
  },
  /** « J'en suis là » (voir store.js) ; rend l'avancement à jour, et de quoi revenir en arrière. */
  reach(parts, item) {
    const previous = store.reach(need().accountId, parts)
    follow(item)
    return { previous, ...progress(), watched: store.user(session.accountId).watched, episodes: seriesEpisodes(session.accountId) }
  },
  unreach(previous) {
    store.unreach(need().accountId, previous)
    return { ...progress(), watched: store.user(session.accountId).watched }
  },
  /** Toute une saison d'un coup. */
  setSeasonWatched(keys, on, item) {
    store.setAllWatched(need().accountId, keys.map(String), on)
    if (on) follow(item)
    return seriesEpisodes(need().accountId)
  },
  setTaste: (keys, taste) => store.setTaste(need().accountId, keys.map(String), Math.sign(taste)),
  /** Son Dolby et DTS envoyé tel quel à l'ampli ; compte à partir de la prochaine ouverture du lecteur. */
  setOriginalSound: on => store.set('originalSound', Boolean(on)),
  /** Sons des icônes du menu et de l'accueil. */
  setMenuSounds: on => store.set('menuSounds', Boolean(on)),
  /** Une seule affiche par film, ou une par version. */
  setGrouped: on => store.set('grouped', Boolean(on)),
  /** Qualité de la dernière version choisie sur une fiche : c'est elle qu'on proposera d'abord. */
  setQuality: quality => store.set('quality', String(quality)),
  sagas: () => require('./sagas.json'),
  /** Les sagas connues dans l'ordre de l'histoire plutôt que dans celui des sorties. */
  setStoryOrder: on => store.set('storyOrder', Boolean(on)),
  /** Minutes sans rien toucher avant l'écran de veille ; 0 : jamais. */
  setRest: minutes => store.set('rest', Number(minutes) || 0),
  setIntro: choice => store.set('intro', ['mute', 'off'].includes(choice) ? choice : 'sound'),
  /** L'écran de veille ne cache ni une vidéo, ni une bande-annonce, et ne s'affiche que si l'app est devant. */
  canRest: () => !player.mpv && !trailer.opened && window.isFocused(),
  /** Page à ouvrir sur le téléphone pour y taper la recherche ; null si ce PC n'est pas sur un réseau. */
  async openPhone(value) {
    closePhone()
    const address = process.env.IPTV_PHONE_ADDRESS ?? localAddress()
    if (!address) return null
    const mine = phone = new PhoneKeyboard({ address, value: String(value), onOpen: () => notify('phone', { opened: true }), onText: (text, done) => notify('phone', { text, done }) })
    try { await mine.open() } catch { throw new XtreamError("Impossible d'ouvrir la page pour le téléphone. Réessayez.") }
    return { url: mine.url, qr: qr(mine.url), windows: process.platform === 'win32' }
  },
  closePhone,
  /** Rubriques dont la colonne des catégories est masquée. */
  setFolded: kinds => store.set('foldedCategories', kinds.map(kindOf)),
  /** Ce qui s'ouvre au démarrage : la dernière chaîne, ou l'accueil. */
  setStartLast: on => store.set('startLast', Boolean(on)),
  /** Ouvrir l'app toute seule à l'allumage du PC. */
  setAtLogin: on => startup.set(on),
  /** Chaînes à proposer au premier démarrage. */
  async knownChannels() {
    const { all, items } = await arranged('live')
    return knownChannels(items, all, new Set(store.user(need().accountId).favorites.map(f => f.key)))
  },
  welcomed: () => store.set('welcome', false),
  /** Dernière chaîne regardée, parmi ses voisines ; rien si on n'a encore regardé aucune chaîne. */
  async lastChannel() {
    const { accountId } = need()
    const { recents, favorites } = store.user(accountId)
    const last = recents.find(i => i.kind === 'live')
    if (!last) return null
    const known = neighbours(last, myChannels(store.numbers(accountId), favorites), [])
    if (known.items.length > 1) return known
    // Un premier chargement peut être long : la chaîne s'ouvre alors sans attendre les autres.
    const catalog = await Promise.race([arranged('live').catch(() => null), new Promise(done => setTimeout(done, 6000))])
    return neighbours(last, [], catalog?.items ?? [])
  },
  expiryRead() { store.set('warned', warning()) },
  /** Bande-annonce, par-dessus l'app ; une vidéo ouverte dans une fenêtre à part se met en pause. */
  trailer(id, title) {
    player.hold()
    trailer.open(id, title)
  },
  quit() { window.close() },
  /** Plus d'avance avant de montrer une chaîne, pour les connexions faibles. */
  setStable: on => store.set('stable', Boolean(on)),
  /** Panneau d'infos sur la chaîne, dans le lecteur. */
  setSenior(on) { store.set('senior', Boolean(on)); zoom() },
  setInfos: on => store.set('infos', Boolean(on)),
  /** Choisit une touche. @param name son rôle dans KEY_USES ; @param pressed la touche appuyée ; null pour n'en avoir aucune */
  setKey(name, pressed) {
    if (!Object.hasOwn(KEY_USES, name)) return keysNow()
    const key = pressed ? mpvKey({ ...pressed, type: 'keyDown' }) : ''
    if (key === null) throw new XtreamError("Cette touche ne peut pas servir ici. Essayez-en une autre.")
    if (key && isTaken(key)) throw new XtreamError(`La touche ${keyLabel(key)} sert déjà dans le lecteur. Essayez-en une autre.`)
    const other = Object.keys(KEY_USES).find(n => n !== name && key && keyLabel(chosenKeys(store.data)[n]) === keyLabel(key))
    if (other) throw new XtreamError(`La touche ${keyLabel(key)} sert déjà à ${KEY_USES[other]}. Essayez-en une autre.`)
    store.set(name, key)
    player.bindKeys()
    return keysNow()
  },
  setSeparate: on => store.set('separate', Boolean(on)),
  setFormat: f => store.set('format', f === 'm3u8' ? 'm3u8' : 'ts'),
  play(queue, index, restart) {
    if (queue[index].type === 'series') follow(queue[index].item)
    return player.open(need(), queue, index, restart)
  },
}

for (const [name, handler] of Object.entries(handlers)) {
  // Les erreurs traversent l'IPC sous forme de données, pour garder des messages propres.
  ipcMain.handle(name, async (_event, ...args) => {
    try { return { ok: await handler(...args) } } catch (e) {
      if (!(e instanceof XtreamError)) console.error(name, e)
      return { error: e instanceof XtreamError ? e.message : 'Erreur inattendue. Réessayez.' }
    }
  })
}

const MINIMUM = [820, 520]
function createWindow() {
  window = new BrowserWindow({
    width: 1280, height: 800, minWidth: MINIMUM[0], minHeight: MINIMUM[1], backgroundColor: '#0B0A0F', title: 'Iptv-Zko',
    icon: process.platform === 'win32' ? undefined : path.join(__dirname, '../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  })
  window.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  window.webContents.on('did-finish-load', zoom)
  window.webContents.on('will-navigate', e => e.preventDefault())
  // Pendant la lecture dans l'app, le clavier commande la vidéo.
  window.webContents.on('before-input-event', (e, input) => {
    if (!player?.mpv || !player.embedded) return
    e.preventDefault()
    const key = mpvKey(input)
    if (key) player.mpv.send('keypress', key)
  })
  for (const name of ['enter-full-screen', 'leave-full-screen']) window.on(name, () => player?.controls.set({ fullscreen: window.isFullScreen() }))
  for (const name of ['resize', 'show', 'restore', 'focus']) window.on(name, () => { if (player?.mpv) bringForward(10) })
  mini = new Mini({
    window, minimum: MINIMUM, area: bounds => screen.getDisplayMatching(bounds).workArea,
    saved: () => store.data.mini, keep: bounds => store.set('mini', bounds),
  })
  trailer = new Trailer(window)
  window.on('close', e => {
    trailer.close()
    player?.savePosition()
    player?.close()
    if (mini.on && player.mpv && !quitting) e.preventDefault() // la croix de la mini-fenêtre ne ferme que la vidéo
  })
  const intro = store.data.intro ?? 'sound'
  window.loadFile(path.join(__dirname, 'ui/index.html'), { query: intro === 'off' ? {} : { intro } })
}

/** Numéro système de la fenêtre, pour y montrer la vidéo ; null si le lecteur doit rester à part. */
function host() {
  if (store.data.separate || !window || window.isDestroyed() || !canEmbed()) return null
  const handle = window.getNativeWindowHandle()
  return String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE())
}

/** Remonte la vidéo au-dessus de la page dès qu'elle est là, et encore un peu après : la page peut repasser devant. */
let raising
function bringForward(tries = 100) {
  clearTimeout(raising)
  if (!tries || !player.mpv || !player.embedded || window.isDestroyed()) return
  const up = raise(player.wid)
  raising = setTimeout(bringForward, 100, up ? Math.min(tries, 10) - 1 : tries - 1)
}

/** Titre de la fenêtre et plein écran suivent la vidéo ; tout revient en place quand elle se ferme. */
function follows(playing) {
  if (!window || window.isDestroyed() || !player.embedded) return
  window.setTitle(playing ? `${playing.title} – Iptv-Zko` : 'Iptv-Zko')
  if (playing) {
    player.controls.set({ fullscreen: window.isFullScreen(), mini: mini.on })
    return bringForward()
  }
  if (mini.on) {
    // La vidéo est finie ou fermée : l'app ne vient pas recouvrir ce qu'on faisait à côté.
    mini.leave()
    return window.minimize()
  }
  if (window.isFullScreen()) window.setFullScreen(false)
  window.webContents.focus()
}

const notify = (channel, data) => { if (window && !window.isDestroyed()) window.webContents.send(channel, data) }

app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus() })
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => { quitting = true; player?.savePosition(); player?.close() })

app.whenReady().then(() => {
  if (app.isPackaged) Menu.setApplicationMenu(null)
  store = new Store(path.join(app.getPath('userData'), 'donnees.json'), crypt)
  startup = new Startup(app, store)
  player = new Player({
    store, online,
    channels: async () => {
      const { accountId } = need()
      return { mine: myChannels(store.numbers(accountId), store.user(accountId).favorites), catalog: await arranged('live') }
    },
    host,
    binary: app.isPackaged ? path.join(process.resourcesPath, 'mpv', 'mpv.exe') : process.env.IPTV_MPV ?? 'mpv',
    extraArgs: process.env.IPTV_MPV_ARGS?.split(' '),
  })
  player.on('state', s => { follows(s); notify('player-state', s) })
  player.on('fullscreen', on => {
    if (mini.on) { mini.leave(); player.controls.set({ mini: false }) }
    window.setFullScreen(on ?? !window.isFullScreen())
  })
  player.on('mini', async on => {
    if (on) await mini.enter()
    else mini.leave()
    player.controls.set({ mini: mini.on })
    if (player.mpv) bringForward(10)
  })
  player.on('home', () => {
    notify('home')
    if (player.embedded || window.isDestroyed()) return
    // Fenêtre à part : l'app est peut-être réduite ou cachée derrière.
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  player.on('zap', open => zap.end(open))
  player.on('update', now => (now ? handlers.installUpdate() : handlers.postponeUpdate()))
  player.on('problem', m => notify('player-problem', m))
  createWindow()
  setInterval(checkReminders, 5000)
  if (app.isPackaged) {
    updates = new Updates((state, announce) => {
      notify('update', state && { ...state, announce })
      player.announce(announce ? state.version : null)
      if (announce) tellUpdate(state.version)
    })
    updates.watch()
  }
})
