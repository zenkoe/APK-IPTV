'use strict'
// Écran de veille, téléphone comme clavier et rétro de l'année. Chargé par la page avant app.js, dont il utilise les briques.

// --- Écran de veille ---

const SLIDE = 14_000
let touched = Date.now()
let resting = null

/** Affiche en grand quand elle vient de TMDB, qui propose plusieurs tailles. */
const large = url => url.replace(/^(https?:\/\/image\.tmdb\.org\/t\/p\/)w(?:92|154|185|300|342|500)\//, '$1w780/')

for (const name of ['keydown', 'pointerdown', 'pointermove', 'wheel']) {
  // Chargé avant app.js : pendant la veille, aucune touche n'atteint l'écran caché derrière.
  addEventListener(name, e => {
    if (name === 'pointermove' && !e.movementX && !e.movementY) return // Chromium en invente quand la page bouge
    touched = Date.now()
    if (!resting) return
    if (name === 'pointermove') return resting.pointer()
    if (name === 'pointerdown') return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (!e.repeat) wakeUp(e.key === 'Enter')
  }, { capture: true, passive: false })
}

setInterval(async () => {
  const idle = () => state?.user.rest && !resting && !document.querySelector('dialog[open]') && Date.now() - touched >= state.user.rest * 60_000
  if (!idle()) return
  // Après une vidéo, le temps repart de zéro.
  if (!(await api.canRest().catch(() => false))) touched = Date.now()
  else if (idle()) rest()
}, 5000)

/** Films à faire défiler : bien notés, avec une affiche, et rien pour adultes. */
async function posters() {
  const catalog = await catalogOf('movie').catch(() => null)
  if (!catalog) return []
  const names = Object.fromEntries(catalog.all.map(c => [c.id, c.name]))
  const list = catalog.items.filter(i => i.image && !ADULT.test(i.name) && !ADULT.test(i.genre ?? ''))
  return draw(oneEach(surprises(list, { names, started: () => false, foreign: isForeign, everywhere: true }), sorted(catalog).films), 60)
}

async function rest() {
  const time = h('b'), date = h('span')
  const place = h('.veille-films')
  const box = h('dialog.veille', { onclick: e => wakeUp(Boolean(e.target.closest('.veille-film'))) }, place)
  const mine = resting = { film: null, pointer: () => {
    box.classList.add('pointed')
    clearTimeout(mine.hide)
    mine.hide = setTimeout(() => box.classList.remove('pointed'), 2500)
  }, box }
  document.body.append(box)
  box.showModal()
  const tick = () => {
    const now = new Date()
    time.textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    date.textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  }
  tick()
  const clockTimer = setInterval(() => (resting === mine ? tick() : clearInterval(clockTimer)), 1000)
  const list = await posters()
  const pause = ms => new Promise(done => setTimeout(done, ms))
  // L'heure change de côté à chaque film : rien ne reste marqué dans l'écran.
  for (let i = 0, side = 0, failed = 0; resting === mine; i++) {
    const film = list.length > failed ? list[i % list.length] : null
    const image = film && Object.assign(new Image(), { src: large(film.image), alt: '' })
    if (image) try { await image.decode() } catch { failed++; continue }
    if (resting !== mine) return
    failed = 0
    side = 1 - side
    const { title, year } = film ? readFilm(film.name, film.year) : {}
    const facts = film ? [year, film.rating > 0 && `★ ${film.rating}`, film.genre] : []
    const slide = h(side ? '.slide' : '.slide.other', {},
      film && h('.veille-fond', {}, image.cloneNode()),
      film && h('.veille-film', {}, image),
      h('.veille-text', {}, h('.veille-time', {}, time, date),
        film ? h('.veille-title', {}, h('h1', {}, title), h('p', {}, facts.filter(Boolean).join('  ·  ')), h('small', {}, 'Entrée pour voir ce film, une autre touche pour revenir')) : logo()))
    const before = [...place.children]
    place.append(slide)
    setTimeout(() => before.forEach(b => b.remove()), 1600)
    if (mine.film) await pause(900) // Entrée pendant le fondu ouvre encore le film qu'on était en train de regarder
    mine.film = film
    await pause(SLIDE)
  }
}

/** Quitte la veille ; `open` : va sur la fiche du film affiché. */
function wakeUp(open) {
  if (!resting) return
  const { film, box } = resting
  resting = null
  touched = Date.now()
  box.close()
  box.remove()
  if (open === true && film) showDetails(film, { from: detailsItem?.from, back: detailsItem ?? undefined })
}

// --- Le téléphone comme clavier ---

let call = null // { tab, typed, box } tant que la page du téléphone est ouverte

/** Bouton à côté d'un champ de recherche ; `typed` reçoit (texte, validé). */
function phoneButton(field, typed) {
  // La liste a pu être redessinée depuis : le téléphone écrit dans le champ affiché maintenant.
  if (call?.tab === state.tab) call.typed = typed
  return h('button.fold.phone', { title: 'Taper sur le téléphone', 'aria-label': 'Taper sur le téléphone', onclick: () => ringUp(field.value, typed) }, icon('phone'))
}

async function ringUp(value, typed) {
  let page
  try { page = await api.openPhone(value) } catch (e) { return toast(e.message) }
  if (!page) return toast("Ce PC n'est pas connecté au réseau de la maison : le téléphone ne peut pas le joindre.")
  const { size, path } = page.qr
  const box = h('dialog.programme.calling', { onclick: e => { if (e.target === box) box.close() }, onclose: () => { box.remove(); if (call?.box === box && !call.answered) hangUp() } },
    h('div', {}, h('h1', {}, 'Taper sur le téléphone'),
      h('.calling-row', {}, svg('svg', { viewBox: `-3 -3 ${size + 6} ${size + 6}`, role: 'img', 'aria-label': 'QR code à scanner', 'shape-rendering': 'crispEdges' }, svg('path', { d: path })),
        h('div', {}, h('p', {}, "Scannez ce code avec l'appareil photo du téléphone, puis tapez votre recherche : elle s'écrit ici."),
          h('p.muted', {}, 'Le téléphone doit être sur le même Wi-Fi que ce PC.', page.windows && ' Si Windows demande une autorisation, acceptez-la.'),
          h('p.muted', {}, 'Adresse : ', h('b', {}, page.url.replace('http://', ''))))),
      h('.row', {}, h('button.pill.primary', { autofocus: true, onclick: () => box.close() }, 'Fermer'))))
  call = { tab: state.tab, typed, box }
  document.body.append(box)
  box.showModal()
}

function hangUp() {
  if (!call) return
  const { box } = call
  call = null
  box.close()
  api.closePhone().catch(() => {})
}

window.iptv.onPhone(({ opened, text, done }) => {
  if (!call || !state) return
  touched = Date.now()
  wakeUp()
  if (opened) {
    if (!call.answered) toast('Téléphone connecté : tapez votre recherche dessus.')
    call.answered = true
    return call.box.close()
  }
  if (!detailsItem) return call.typed(text, done)
  // Une fiche est ouverte : on revient aux résultats.
  if (call.tab === 'search') state.query = text
  else Object.assign(state.views[call.tab], { query: text, scroll: 0 })
  showTab(call.tab, '')
})

// --- Rétro de l'année ---

function retroPage(year = Math.max(new Date().getFullYear(), ...Object.keys(state.user.stats).map(Number))) {
  const { stats } = state.user
  const years = Object.keys(stats).map(Number).sort((a, b) => b - a)
  const data = retro(stats[year] ?? stats[years[0]])
  const shown = stats[year] ? year : years[0] ?? year
  const others = years.length > 1 && h('.row', {}, years.map(y => h(y === shown ? 'button.pill.primary' : 'button.pill', { onclick: () => { layout(retroPage(y)); document.querySelector('.retro .primary').focus() } }, y)))
  if (!data) {
    return h('.page.retro', {}, h('h1', {}, `Votre rétro ${year}`),
      h('p.muted', {}, 'Le compteur vient de démarrer. Regardez un film, une série ou une chaîne : vos heures, vos titres préférés et votre chaîne favorite apparaîtront ici.'))
  }
  const many = (n, one, more = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? more : one}`
  const long = value => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  const start = new Date(data.from)
  const tile = (label, seconds, detail) => h('.retro-tile', {}, h('span', {}, label), h('b', {}, spent(seconds)), h('small', {}, seconds ? detail : 'Rien pour le moment'))
  const nameOf = i => (i.kind === 'movie' ? readFilm(i.name).title : i.kind === 'series' ? cleanName(i.name).title : i.name)
  const podium = (label, kind) => {
    const [first, ...rest] = data.top[kind]
    return first && h(`section.podium.${kind}`, {}, h('h2', {}, label),
      h('.first', {}, kind === 'live' ? art(first.image, nameOf(first)) : poster([first.image], nameOf(first), kind), h('div', {}, h('b', {}, nameOf(first)), h('span', {}, spent(first.seconds)), first.episodes > 0 && h('small.muted', {}, many(first.episodes, 'épisode')))),
      rest.length > 0 && h('ol', { start: 2 }, rest.map(i => h('li', {}, h('span', {}, nameOf(i)), h('small', {}, spent(i.seconds))))))
  }
  const [y, m, d] = data.best.day.split('-').map(Number)
  return h('.page.retro', {},
    h('.retro-head', {}, h('h1', {}, `Votre rétro ${shown}`), others),
    h('.retro-sum', {},
      h('.hero', {}, h('b', {}, spent(data.total)), h('p', {}, `devant Iptv-Zko, sur ${many(data.days, 'jour')}`),
        h('small.muted', {}, start.getMonth() || start.getDate() > 1 ? `Compté sur ce PC depuis le ${long(start)}.` : 'Compté sur ce PC.')),
      tile('Films', data.movie, many(data.movies, 'film')), tile('Séries', data.series, many(data.episodes, 'épisode')), tile('Direct', data.live, many(data.channels, 'chaîne'))),
    h('.podiums', {}, podium('Film le plus regardé', 'movie'), podium('Série la plus suivie', 'series'), podium('Chaîne la plus regardée', 'live')),
    h('.facts', {}, h('p', {}, 'Votre plus grosse journée : ', h('b', {}, new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })), `, avec ${spent(data.best.seconds)}.`),
      h('p', {}, 'Votre moment préféré : ', h('b', {}, data.moment), '.')))
}
