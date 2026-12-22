'use strict'
const api = window.iptv
const root = document.getElementById('app')

/** Crée un élément ; le texte passe toujours par textContent, jamais par du HTML. */
function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name || 'div')
  if (classes.length) el.className = classes.join(' ')
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k in el && !k.startsWith('aria')) el[k] = v
    else el.setAttribute(k, v)
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false))
  return el
}

const ICONS = {
  live: 'M21 6h-7.6l3.3-3.3-.7-.7-4 4-4-4-.7.7L10.6 6H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zm0 14H3V8h18v12zM9 10v8l7-4z',
  movie: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V4z',
  series: 'M4 6H2v14a2 2 0 0 0 2 2h14v-2H4zm16-4H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-8 12.500v-9l6 4.500z',
  account: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zm0 14a7.500 7.500 0 0 1-6-3c0-2 4-3.100 6-3.100s6 1.100 6 3.100a7.500 7.500 0 0 1-6 3z',
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(svg.namespaceURI, 'path')
  p.setAttribute('d', ICONS[name])
  svg.append(p)
  return svg
}

const clock = s => (s >= 3600 ? [s / 3600, s / 60 % 60, s % 60] : [s / 60, s % 60])
  .map((n, i) => String(Math.floor(n)).padStart(i ? 2 : 1, '0')).join(':')
const plain = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()
const spinner = label => h('.center', {}, h('.spinner'), label && h('p', {}, label))
const failure = (message, retry) => h('.center', {}, h('p', {}, message), h('button.pill.primary', { onclick: retry }, 'Réessayer'))

function art(url, label) {
  const box = h('.art', {}, h('span', {}, label))
  if (url) {
    const img = h('img', { alt: '', loading: 'lazy', onerror: () => img.remove() })
    img.src = url
    box.append(img)
  }
  return box
}

let toastTimer
function toast(message) {
  const el = document.getElementById('toast')
  el.textContent = message
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { el.hidden = true }, 7000)
}

// --- Connexion ---

async function start() {
  const { accounts, last } = await api.start()
  if (last && accounts.some(a => a.id === last)) open(accounts, () => api.connect(last), accounts.find(a => a.id === last).name)
  else if (accounts.length) showAccounts(accounts)
  else showForm(accounts)
}

async function open(accounts, connect, name) {
  root.replaceChildren(spinner(`Connexion à ${name}…`))
  try { home(await connect()) } catch (e) { showAccounts(accounts, e.message) }
}

function showAccounts(accounts, error) {
  root.replaceChildren(h('.login', {}, h('div', {},
    h('h1', {}, 'Vos comptes'),
    error && h('p.error', { role: 'alert' }, error),
    accounts.map(a => h('.account', {},
      h('button', { onclick: () => open(accounts, () => api.connect(a.id), a.name) },
        h('.clip', {}, h('b', {}, a.name)), h('.clip.muted', {}, a.server)),
      h('button.pill', {
        'aria-label': `Supprimer ${a.name}`, onclick: async () => {
          if (!confirm(`Supprimer ${a.name} ?\nSes favoris et positions de lecture seront effacés de ce PC.`)) return
          const left = await api.deleteAccount(a.id)
          left.length ? showAccounts(left) : showForm(left)
        },
      }, 'Supprimer'))),
    h('.row', {}, h('button.pill.primary', { onclick: () => showForm(accounts) }, 'Ajouter un compte')))))
}

function showForm(accounts) {
  const server = h('input', { placeholder: 'http://serveur.com:8080', spellcheck: false, autofocus: true })
  const username = h('input', { spellcheck: false, autocomplete: 'off' })
  const password = h('input', { type: 'password' })
  const name = h('input', { placeholder: 'Facultatif' })
  const error = h('p.error', { role: 'alert', hidden: true })
  const submit = h('button.pill.primary', { type: 'submit' }, 'Se connecter')
  server.addEventListener('paste', () => setTimeout(async () => {
    const p = await api.parseServer(server.value)
    if (p?.username && p.password) { server.value = p.server; username.value = p.username; password.value = p.password }
  }))
  root.replaceChildren(h('.login', {}, h('form', {
    onsubmit: async e => {
      e.preventDefault()
      submit.disabled = true
      submit.textContent = 'Connexion…'
      error.hidden = true
      try {
        home(await api.login({ server: server.value, username: username.value, password: password.value, name: name.value }))
      } catch (x) {
        error.textContent = x.message
        error.hidden = false
        submit.disabled = false
        submit.textContent = 'Se connecter'
      }
    },
  },
  h('h1', {}, 'Connexion'),
  h('p.muted', {}, 'Entrez les codes Xtream de votre fournisseur, ou collez son lien M3U dans « Serveur ».'),
  h('label', {}, 'Serveur', server), h('label', {}, 'Identifiant', username),
  h('label', {}, 'Mot de passe', password), h('label', {}, 'Nom du compte', name),
  error,
  h('.row', {}, submit, accounts.length > 0 && h('button.pill', { type: 'button', onclick: () => showAccounts(accounts) }, 'Annuler')))))
  server.focus()
}

// --- Accueil ---

let state // {user, tab, views:{kind:{category, query, scroll}}, favorites:Set}

function home(user) {
  state = { user, tab: 'live', views: {}, favorites: new Set(user.favorites.map(f => f.key)) }
  showTab('live')
}

const TABS = { live: 'Direct', movie: 'Films', series: 'Séries', account: 'Compte' }

/** Chaque affichage reçoit un jeton : une réponse arrivée trop tard ne remplace pas l'écran courant. */
let screen = 0

function layout(content) {
  root.replaceChildren(h('.home', {},
    h('nav', {}, Object.entries(TABS).map(([id, label]) => h('button', {
      'aria-current': state.tab === id ? 'page' : null, onclick: () => showTab(id),
    }, icon(id), label))),
    content))
}

async function showTab(tab) {
  const token = ++screen
  state.tab = tab
  detailsItem = null
  if (tab === 'account') return layout(accountPage())
  layout(spinner())
  try {
    const catalog = await api.catalog(tab)
    if (token === screen) layout(catalogPage(tab, catalog))
  } catch (e) {
    if (token === screen) layout(failure(e.message, () => showTab(tab)))
  }
}

function catalogPage(kind, catalog) {
  const view = (state.views[kind] ??= {
    category: kind === 'live' ? catalog.categories[0]?.id ?? '#all' : '#all', query: '', scroll: 0,
  })
  const byCategory = Map.groupBy(catalog.items, i => i.category)
  const categories = [
    { id: '#all', name: 'Tout' }, { id: '#fav', name: 'Favoris' }, { id: '#recent', name: 'Vus récemment' }, ...catalog.categories,
  ]
  const side = h('.categories')
  const list = h('.list')
  const what = { live: 'une chaîne', movie: 'un film', series: 'une série' }[kind]
  const search = h('input', { type: 'search', value: view.query, placeholder: `Rechercher ${what}`, 'aria-label': `Rechercher ${what}` })

  const buttons = categories.map(c => h('button.category', {
    onclick: () => { view.category = c.id; search.value = view.query = ''; view.scroll = 0; refresh() },
  }, h('span', {}, c.name), byCategory.has(c.id) && h('small', {}, byCategory.get(c.id).length)))
  side.append(...buttons)

  function items() {
    if (view.query.trim()) {
      const words = plain(view.query).split(/\s+/).filter(Boolean)
      return catalog.items.filter(i => { const n = (i.plain ??= plain(i.name)); return words.every(w => n.includes(w)) })
    }
    if (view.category === '#all') return catalog.items
    if (view.category === '#fav') return state.user.favorites.filter(i => i.kind === kind)
    if (view.category === '#recent') return state.user.recents.filter(i => i.kind === kind)
    return byCategory.get(view.category) ?? []
  }

  function refresh() {
    buttons.forEach((b, i) => b.setAttribute('aria-current', String(!view.query.trim() && categories[i].id === view.category)))
    const shown = items()
    if (shown.length) return virtualList(list, shown, kind, view)
    list.onscroll = null
    list.replaceChildren(h('.center.muted', {}, view.query.trim() ? `Aucun résultat pour « ${view.query} ».`
      : view.category === '#fav' ? "Aucun favori. Cliquez sur l'étoile d'un titre pour l'ajouter."
        : view.category === '#recent' ? 'Rien de vu récemment.' : 'Cette catégorie est vide.'))
  }

  let timer
  search.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(() => { view.query = search.value; view.scroll = 0; refresh() }, 200)
  })
  requestAnimationFrame(refresh) // la liste mesure sa place, elle doit d'abord être à l'écran
  return h('.catalog', {}, side, h('.content', {}, h('.search', {}, search), list))
}

/** Seules les lignes visibles existent : fluide même avec 100 000 titres. */
function virtualList(list, items, kind, view) {
  const live = kind === 'live'
  const spacer = h('.spacer')
  const cells = new Map()
  let columns, width, height, epgTimer
  list.replaceChildren(spacer)

  function measure() {
    const room = spacer.clientWidth
    columns = live ? 1 : Math.max(2, Math.floor((room + 14) / 172))
    width = live ? room : (room - 14 * (columns - 1)) / columns
    height = live ? 66 : width * 1.5 + 60
    spacer.style.height = `${Math.ceil(items.length / columns) * height + 12}px`
    cells.forEach(c => c.remove())
    cells.clear()
  }

  function draw() {
    if (!list.isConnected || !spacer.isConnected) return
    view.scroll = list.scrollTop
    const first = Math.max(0, Math.floor(list.scrollTop / height) - 2) * columns
    const last = Math.min(items.length, (Math.ceil((list.scrollTop + list.clientHeight) / height) + 2) * columns)
    for (const [i, cell] of cells) if (i < first || i >= last) { cell.remove(); cells.delete(i) }
    for (let i = first; i < last; i++) {
      if (cells.has(i)) continue
      const cell = live ? channelCell(items, i) : posterCell(items[i])
      Object.assign(cell.style, {
        width: `${width}px`, height: `${height - (live ? 6 : 14)}px`,
        left: `${(i % columns) * (width + 14)}px`, top: `${Math.floor(i / columns) * height}px`,
      })
      cells.set(i, cell)
      spacer.append(cell)
    }
    if (live) {
      clearTimeout(epgTimer) // pas de requête pour les chaînes qui ne font que défiler
      epgTimer = setTimeout(() => cells.forEach(c => c.loadEpg()), 400)
    }
  }

  measure()
  list.scrollTop = view.scroll
  draw()
  list.onscroll = draw
  list.resizer?.disconnect()
  let known = list.clientWidth
  list.resizer = new ResizeObserver(() => {
    if (!spacer.isConnected) return
    if (list.clientWidth !== known) { known = list.clientWidth; measure() }
    draw()
  })
  list.resizer.observe(list)
}

function star(item) {
  const on = state.favorites.has(item.key)
  const button = h('button.star', { 'aria-pressed': String(on), 'aria-label': `Favori : ${item.name}`, onclick: () => toggleFavorite(item, button) }, on ? '★' : '☆')
  return button
}

async function toggleFavorite(item, button) {
  const { plain: _, ...clean } = item
  state.user.favorites = await api.toggleFavorite(clean)
  state.favorites = new Set(state.user.favorites.map(f => f.key))
  const on = state.favorites.has(item.key)
  button?.setAttribute('aria-pressed', String(on))
  if (button) button.textContent = on ? '★' : '☆'
  return on
}

function channelCell(items, index) {
  const item = items[index]
  const info = h('.info', {}, h('.clip', {}, item.name))
  const cell = h('.cell.channel', {},
    h('button.open', {
      onclick: () => play(items.map(i => entry(i, 'live')), index),
    }, art(item.image, item.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()), info), star(item))
  let asked = false
  cell.loadEpg = async () => {
    if (asked) return
    asked = true
    const now = Date.now()
    const programme = (await api.epg(item.id).catch(() => [])).find(p => p.start <= now)
    if (!programme) return
    const done = Math.min(100, (now - programme.start) / (programme.end - programme.start) * 100)
    info.append(h('.now.clip', {}, programme.title), h('.bar', {}, h('i', { style: `width:${done}%` })))
  }
  return cell
}

function posterCell(item) {
  return h('.cell.poster', {},
    h('button.open', { onclick: () => showDetails(item) }, art(item.image, item.name), h('.name', {}, item.name)), star(item))
}

// --- Fiche film / série ---

let detailsItem = null

async function showDetails(item, season) {
  const token = ++screen
  detailsItem = { item, season }
  const page = h('.page')
  const back = h('button.pill', { onclick: () => showTab(item.kind) }, '← Retour')
  layout(page)

  function render(details, error) {
    const facts = [details?.date?.slice(0, 4), details?.duration, details?.genre, (details?.rating ?? item.rating) && `${details?.rating ?? item.rating}/10`]
    const actions = h('.row')
    if (item.kind === 'movie') {
      const position = state.user.positions[item.key] ?? 0
      const media = [entry({ ...item, ext: item.ext ?? details?.ext }, 'movie')]
      actions.append(h('button.pill.primary', { onclick: () => play(media, 0) }, position ? `▶ Reprendre à ${clock(position)}` : '▶ Lire'))
      if (position) actions.append(h('button.pill', { onclick: async () => { await api.clearPosition(item.key); play(media, 0) } }, 'Depuis le début'))
    }
    const favorite = h('button.pill', { onclick: async () => label(await toggleFavorite(item)) })
    const label = on => { favorite.textContent = on ? '★ Retirer des favoris' : '☆ Ajouter aux favoris' }
    label(state.favorites.has(item.key))
    actions.append(favorite)
    page.replaceChildren(
      h('.row', {}, back),
      h('.hero', {}, art(item.image ?? details?.image, item.name), h('div', {},
        h('h1', {}, item.name), h('p.muted', {}, facts.filter(Boolean).join(' · ')), actions,
        details?.plot && h('p', {}, details.plot),
        details?.director && h('p.muted', {}, `Réalisation : ${details.director}`),
        details?.cast && h('p.muted', {}, `Avec : ${details.cast}`))))
    // Un film reste lisible même si sa fiche ne se charge pas.
    if (error) page.append(h('.row', {}, h('p.muted', {}, `Fiche indisponible. ${error}`), h('button.pill', { onclick: () => showDetails(item) }, 'Réessayer')))
    else if (!details) page.append(h('.spinner'))
    else if (item.kind === 'series') page.append(...episodes(details))
  }

  function episodes({ seasons }) {
    if (!seasons.length) return [h('p.muted', {}, 'Aucun épisode disponible.')]
    const current = seasons.find(s => s.number === season) ?? seasons[0]
    const queue = current.episodes.map(e => ({
      type: 'series', id: e.id, ext: e.ext, key: `episode:${e.id}`, title: `${item.name} · S${current.number} É${e.number} · ${e.title}`, item: bare(item),
    }))
    return [
      h('.row', {}, seasons.map(s => h(s === current ? 'button.pill.primary' : 'button.pill', {
        onclick: () => showDetails(item, s.number),
      }, `Saison ${s.number}`))),
      h('.episodes', {}, current.episodes.map((e, i) => {
        const position = state.user.positions[queue[i].key]
        return h('button.episode', { onclick: () => play(queue, i) }, h('b', {}, e.number), h('div', {},
          h('div', {}, e.title), h('.muted', {}, [e.duration, position && `Reprendre à ${clock(position)}`].filter(Boolean).join(' · '))))
      })),
    ]
  }

  if (item.kind === 'movie') render() // lisible tout de suite, la fiche complète suivra
  else page.append(h('.row', {}, back), h('.spinner'))
  try {
    const details = await (detailsCache.get(item.key) ?? api.details(item.kind, item.id))
    detailsCache.set(item.key, details)
    if (token === screen) render(details)
  } catch (e) {
    if (token === screen) render(null, e.message)
  }
}

const detailsCache = new Map()

// --- Lecture ---

const bare = ({ plain: _, ...item }) => item
const entry = (item, type) => ({ type, id: item.id, ext: item.ext, key: item.key, title: item.name, item: bare(item) })

async function play(queue, index) {
  try { await api.play(queue, index) } catch (e) { toast(e.message) }
}

api.onProblem(toast)
api.onState(async playing => {
  if (playing || !state) return
  // Lecteur fermé : positions et historique ont changé.
  const user = await api.overview()
  if (!user) return
  Object.assign(state.user, user)
  if (detailsItem) showDetails(detailsItem.item, detailsItem.season)
})

// --- Compte ---

function accountPage() {
  const { name, server, username, info } = state.user
  const rows = {
    Serveur: server, Identifiant: username,
    Statut: /^trial$/i.test(info.status) ? 'Essai' : !info.status || /^active$/i.test(info.status) ? 'Actif' : info.status,
    Expiration: info.expiresAt ? new Date(info.expiresAt).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : 'Illimitée',
  }
  if (info.maxConnections) rows.Connexions = `${info.activeConnections ?? 0} sur ${info.maxConnections}`
  const formats = h('.row')
  const drawFormats = () => formats.replaceChildren(...[['ts', 'MPEG-TS'], ['m3u8', 'HLS']].map(([value, label]) =>
    h(state.user.format === value ? 'button.pill.primary' : 'button.pill', {
      onclick: async () => { await api.setFormat(value); state.user.format = value; drawFormats() },
    }, label)))
  drawFormats()
  const keys = [
    ['F ou double-clic', 'Plein écran'], ['Haut / Bas', 'Changer de chaîne (volume dans un film)'],
    ['Page préc. / suiv.', 'Chaîne ou épisode précédent, suivant'], ['Gauche / Droite', 'Reculer, avancer'],
    ['Espace', 'Pause'], ['A / S', 'Piste audio, sous-titres'], ['Z', "Remplir l'écran"], ['R', 'Relancer le flux'],
  ]
  return h('.page', {},
    h('h1', {}, name),
    h('dl', {}, Object.entries(rows).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('b', {}, 'Format du direct'),
    h('p.muted', {}, "Essayez HLS si les chaînes coupent souvent. L'app bascule seule si un format échoue."),
    formats,
    h('b', {}, 'Touches du lecteur'),
    h('dl', {}, keys.flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, v)])),
    h('.row', {},
      h('button.pill', {
        onclick: async e => {
          const button = e.currentTarget
          button.disabled = true
          detailsCache.clear()
          try {
            for (const kind of ['live', 'movie', 'series']) await api.catalog(kind, true)
            toast('Catalogues à jour.')
          } catch (x) { toast(x.message) }
          button.disabled = false
        },
      }, 'Actualiser les catalogues'),
      h('button.pill', { onclick: async () => { await api.disconnect(); state = null; screen++; start() } }, 'Changer de compte')))
}

start()
