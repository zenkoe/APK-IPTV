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

/** Tracés sur une grille de 24 : aplat translucide, trait, partie pleine. */
const ICONS = {
  home: ['M4 11.200L12 4l8 7.200V19a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19z', 'M4 11.200L12 4l8 7.200V19a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 19zM9.500 20.500V15h5v5.500', ''],
  live: ['M4.500 8h15A2.500 2.500 0 0 1 22 10.500v7a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 17.500v-7A2.500 2.500 0 0 1 4.500 8z', 'M4.500 8h15A2.500 2.500 0 0 1 22 10.500v7a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 17.500v-7A2.500 2.500 0 0 1 4.500 8zM8 3.500L12 8l4-4.500', 'M10.300 11.200v5.600l4.800-2.800z'],
  movie: ['M3 10.500h18V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18z', 'M3 10.500h18V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18zM3 10.500L2.300 7.200 19.500 3.300l.8 3.500L3 10.500M7.600 6l2.500 2.900M13 4.800l2.500 2.900', ''],
  series: ['M5.500 9h13A2.500 2.500 0 0 1 21 11.500V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18v-6.500A2.500 2.500 0 0 1 5.500 9z', 'M5.500 9h13A2.500 2.500 0 0 1 21 11.500V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18v-6.500A2.500 2.500 0 0 1 5.500 9zM5.500 6h13M8 3h8', 'M10.300 12v5.500l4.700-2.750z'],
  account: ['M12 12.500a4.250 4.250 0 1 0 0-8.500 4.250 4.250 0 0 0 0 8.500z', 'M12 12.500a4.250 4.250 0 1 0 0-8.500 4.250 4.250 0 0 0 0 8.500zM4 20.500c.6-3.600 3.800-5.500 8-5.500s7.400 1.900 8 5.500', ''],
  settings: ['M9.68 5.27Q10.37 4.99 10.41 4.24L10.45 3.17Q10.48 2.42 11.23 2.42L12.77 2.42Q13.52 2.42 13.55 3.17L13.59 4.24Q13.63 4.99 14.32 5.27L15.12 5.6Q15.81 5.89 16.36 5.38L17.15 4.66Q17.7 4.15 18.23 4.68L19.32 5.77Q19.85 6.3 19.34 6.85L18.62 7.64Q18.11 8.19 18.4 8.88L18.73 9.68Q19.01 10.37 19.76 10.41L20.83 10.45Q21.58 10.48 21.58 11.23L21.58 12.77Q21.58 13.52 20.83 13.55L19.76 13.59Q19.01 13.63 18.73 14.32L18.4 15.12Q18.11 15.81 18.62 16.36L19.34 17.15Q19.85 17.7 19.32 18.23L18.23 19.32Q17.7 19.85 17.15 19.34L16.36 18.62Q15.81 18.11 15.12 18.4L14.32 18.73Q13.63 19.01 13.59 19.76L13.55 20.83Q13.52 21.58 12.77 21.58L11.23 21.58Q10.48 21.58 10.45 20.83L10.41 19.76Q10.37 19.01 9.68 18.73L8.88 18.4Q8.19 18.11 7.64 18.62L6.85 19.34Q6.3 19.85 5.77 19.32L4.68 18.23Q4.15 17.7 4.66 17.15L5.38 16.36Q5.89 15.81 5.6 15.12L5.27 14.32Q4.99 13.63 4.24 13.59L3.17 13.55Q2.42 13.52 2.42 12.77L2.42 11.23Q2.42 10.48 3.17 10.45L4.24 10.41Q4.99 10.37 5.27 9.68L5.6 8.88Q5.89 8.19 5.38 7.64L4.66 6.85Q4.15 6.3 4.68 5.77L5.77 4.68Q6.3 4.15 6.85 4.66L7.64 5.38Q8.19 5.89 8.88 5.6z', 'M9.68 5.27Q10.37 4.99 10.41 4.24L10.45 3.17Q10.48 2.42 11.23 2.42L12.77 2.42Q13.52 2.42 13.55 3.17L13.59 4.24Q13.63 4.99 14.32 5.27L15.12 5.6Q15.81 5.89 16.36 5.38L17.15 4.66Q17.7 4.15 18.23 4.68L19.32 5.77Q19.85 6.3 19.34 6.85L18.62 7.64Q18.11 8.19 18.4 8.88L18.73 9.68Q19.01 10.37 19.76 10.41L20.83 10.45Q21.58 10.48 21.58 11.23L21.58 12.77Q21.58 13.52 20.83 13.55L19.76 13.59Q19.01 13.63 18.73 14.32L18.4 15.12Q18.11 15.81 18.62 16.36L19.34 17.15Q19.85 17.7 19.32 18.23L18.23 19.32Q17.7 19.85 17.15 19.34L16.36 18.62Q15.81 18.11 15.12 18.4L14.32 18.73Q13.63 19.01 13.59 19.76L13.55 20.83Q13.52 21.58 12.77 21.58L11.23 21.58Q10.48 21.58 10.45 20.83L10.41 19.76Q10.37 19.01 9.68 18.73L8.88 18.4Q8.19 18.11 7.64 18.62L6.85 19.34Q6.3 19.85 5.77 19.32L4.68 18.23Q4.15 17.7 4.66 17.15L5.38 16.36Q5.89 15.81 5.6 15.12L5.27 14.32Q4.99 13.63 4.24 13.59L3.17 13.55Q2.42 13.52 2.42 12.77L2.42 11.23Q2.42 10.48 3.17 10.45L4.24 10.41Q4.99 10.37 5.27 9.68L5.6 8.88Q5.89 8.19 5.38 7.64L4.66 6.85Q4.15 6.3 4.68 5.77L5.77 4.68Q6.3 4.15 6.85 4.66L7.64 5.38Q8.19 5.89 8.88 5.6zM9.1 12a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0 -5.8 0z', ''],
  sound: ['M4 9.500h3.500L12 5.500v13l-4.500-4H4z', 'M4 9.500h3.500L12 5.500v13l-4.500-4H4zM15.500 9.200a4.200 4.200 0 0 1 0 5.600M18 6.600a8 8 0 0 1 0 10.800', ''],
  posters: ['M5.0 3.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM15.0 3.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM5.0 13.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM15.0 13.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500z', 'M5.0 3.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM15.0 3.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM5.0 13.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500zM15.0 13.5h4a1.500 1.500 0 0 1 1.500 1.500v4a1.500 1.500 0 0 1-1.500 1.500h-4a1.500 1.500 0 0 1-1.500-1.500v-4a1.500 1.500 0 0 1 1.500-1.500z', ''],
  power: ['', 'M12 3.500v8M7.200 6.200a8 8 0 1 0 9.600 0', ''],
  keys: ['M4.500 6.500h15A2 2 0 0 1 21.500 8.500v7a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-7A2 2 0 0 1 4.500 6.500z', 'M4.500 6.500h15A2 2 0 0 1 21.500 8.500v7a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-7A2 2 0 0 1 4.500 6.500zM6.500 10.200h.01M10.200 10.200h.01M13.800 10.200h.01M17.500 10.200h.01M8.500 14h7', ''],
  guide: ['M5.500 5h13A2.500 2.500 0 0 1 21 7.500V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18V7.500A2.500 2.500 0 0 1 5.500 5z', 'M5.500 5h13A2.500 2.500 0 0 1 21 7.500V18a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18V7.500A2.500 2.500 0 0 1 5.500 5zM3 10h18M8 3v4M16 3v4M7 13.500h5M10 17h7', ''],
  bell: ['M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15z', 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4', ''],
  channels: ['M4.500 8h15A2.500 2.500 0 0 1 22 10.500v7a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 17.500v-7A2.500 2.500 0 0 1 4.500 8z', 'M4.500 8h15A2.500 2.500 0 0 1 22 10.500v7a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 17.500v-7A2.500 2.500 0 0 1 4.500 8zM8 3.500L12 8l4-4.500', 'M12 17.800l-3.400-3.200a2.100 2.100 0 0 1 3.400-2.400 2.100 2.100 0 0 1 3.400 2.400z'],
  news: ['M10.500 3.500l2 5.500 5.500 2-5.500 2-2 5.500-2-5.500-5.500-2 5.500-2z', 'M10.500 3.500l2 5.500 5.500 2-5.500 2-2 5.500-2-5.500-5.500-2 5.500-2zM18.500 15.500v5M16 18h5', ''],
  actors: ['M9.500 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M9.500 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.500 20.500c.5-3.500 3.200-5.200 7-5.200s6.500 1.700 7 5.200', 'M18.500 3.600l1.250 2.550 2.750.4-2 1.950.5 2.750-2.500-1.300-2.500 1.300.5-2.750-2-1.950 2.750-.4z'],
  star: ['M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z', 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z', ''],
  senior: ['M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.500a8 8 0 0 1 16 0z', 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.500a8 8 0 0 1 16 0z', ''],
  like: ['M7 10.500V20H4a1 1 0 0 1-1-1v-7.500a1 1 0 0 1 1-1zM7 10.500L11 3a2.200 2.200 0 0 1 2.200 2.200V9h5.100a2 2 0 0 1 2 2.300l-1.100 7a2 2 0 0 1-2 1.700H7z', 'M7 10.500V20H4a1 1 0 0 1-1-1v-7.500a1 1 0 0 1 1-1zM7 10.500L11 3a2.200 2.200 0 0 1 2.200 2.200V9h5.100a2 2 0 0 1 2 2.300l-1.100 7a2 2 0 0 1-2 1.700H7z', ''],
  dislike: ['M7 13.500V4H4a1 1 0 0 0-1 1v7.500a1 1 0 0 0 1 1zM7 13.500L11 21a2.200 2.200 0 0 0 2.200-2.200V15h5.100a2 2 0 0 0 2-2.300l-1.100-7a2 2 0 0 0-2-1.700H7z', 'M7 13.500V4H4a1 1 0 0 0-1 1v7.500a1 1 0 0 0 1 1zM7 13.500L11 21a2.200 2.200 0 0 0 2.200-2.200V15h5.100a2 2 0 0 0 2-2.300l-1.100-7a2 2 0 0 0-2-1.700H7z', ''],
  history: ['M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17z', 'M3.700 13.500A8.500 8.500 0 1 0 5.800 6.200M5 2.800v4.200h4.200M12 7.800V12l3 2', ''],
  search: ['M10.500 17.500a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M10.500 17.500a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.600 15.600L20.500 20.500', ''],
  dice: ['M6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-11A2.500 2.500 0 0 1 6.500 4z', 'M6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-11A2.500 2.500 0 0 1 6.500 4z', [[8.4, 8.4], [15.6, 8.4], [12, 12], [8.4, 15.6], [15.6, 15.6]].map(([x, y]) => `M${x - 1.3} ${y}a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0z`).join('')],
  retro: ['M4 11h4v9H4zM10 4h4v16h-4zM16 14h4v6h-4z', 'M4 11h4v9H4zM10 4h4v16h-4zM16 14h4v6h-4z', ''],
  phone: ['M8.500 2.500h7A2 2 0 0 1 17.500 4.500v15a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-15A2 2 0 0 1 8.500 2.500z', 'M8.500 2.500h7A2 2 0 0 1 17.500 4.500v15a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-15A2 2 0 0 1 8.500 2.500zM10.800 18.300h2.400', ''],
  refresh: ['', 'M20 12a8 8 0 1 1-2.400-5.700M20 3.500V8h-4.500', ''],
  menu: ['', 'M4 7h16M4 12h16M4 17h16', ''],
  fold: ['', 'M4 7h11M4 12h8M4 17h11M20 8l-4 4 4 4', ''],
  back: ['', 'M20 12H5M11 5.500L4.500 12l6.500 6.500', ''],
  switch: ['', 'M4 7.500h15M16 4.500l3 3-3 3M20 16.500H5M8 13.500l-3 3 3 3', ''],
}
const SVG = 'http://www.w3.org/2000/svg'
function svg(tag, attributes, ...children) {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v)
  el.append(...children)
  return el
}
const icon = name => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'icon' },
  ...ICONS[name].flatMap((d, i) => (d ? [svg('path', { d, class: ['soft', 'line', 'solid'][i] })] : [])))
const logo = () => svg('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true', class: 'logo' },
  svg('defs', {}, svg('linearGradient', { id: 'zko', x1: 0, y1: 0, x2: 1, y2: 1 },
    svg('stop', { offset: 0, 'stop-color': '#a98bff' }), svg('stop', { offset: 1, 'stop-color': '#4a1fa8' }))),
  svg('rect', { width: 48, height: 48, rx: 12, fill: 'url(#zko)' }),
  svg('path', { d: 'M18 8l6 6 6-6M14 14h20a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z', class: 'screen' }), svg('path', { d: 'M18.500 20.500h11l-11 10.500h11', class: 'letter' }))

const clock = s => (s >= 3600 ? [s / 3600, s / 60 % 60, s % 60] : [s / 60, s % 60])
  .map((n, i) => String(Math.floor(n)).padStart(i ? 2 : 1, '0')).join(':')
const spinner = label => h('.center', {}, h('.spinner'), label && h('p', {}, label))
const failure = (message, retry) => h('.center', {}, h('p', {}, message), h('button.pill.primary', { onclick: retry }, 'Réessayer'))

/** Image, ou son texte si elle manque. */
function art(url, label) {
  const box = h('.art', {}, h('span', {}, label))
  if (url) {
    const img = h('img', { alt: '', loading: 'lazy', onerror: () => img.remove() })
    img.src = url
    box.append(img)
  }
  return box
}

/** Première image qui répond ; s'il n'y en a pas, une affiche dessinée avec le titre (voir posters.js). */
function poster(urls, name, kind) {
  const box = h('.art')
  const [first, ...others] = new Set(urls.filter(Boolean))
  const show = url => {
    if (!url) return box.prepend(drawnPoster(name, kind))
    const img = h('img', { alt: '', loading: 'lazy', onerror: () => { img.remove(); show(others.shift()) } })
    img.src = url
    box.prepend(img)
  }
  show(first)
  return box
}
function drawnPoster(name, kind) {
  const { title, year, color, size } = posterOf(name)
  const [light, dark] = POSTER_COLORS[color]
  const box = h('.dessin', { 'aria-hidden': 'true' }, icon(kind), h('i.titre', {}, title), h('i', {}, year))
  box.style.cssText = `--clair: ${light}; --fonce: ${dark}; --taille: ${size}cqw`
  return box
}
/** Les images d'un titre : la sienne, puis celles de ses autres versions. */
const imagesOf = item => [item.image, ...allOf(item).map(i => i.image)].slice(0, 6)

let toastTimer
/** @param label bouton à droite du message ; @param action ce qu'il fait */
function toast(message, label, action) {
  const el = document.getElementById('toast')
  el.replaceChildren(message, ...(label ? [h('button.undo', { onclick: () => { el.hidden = true; action() } }, label)] : []))
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { el.hidden = true }, 7000)
}

// --- Connexion ---

async function start() {
  const { accounts, last, early } = await api.start()
  if (last && accounts.some(a => a.id === last)) open(accounts, () => api.connect(last), accounts.find(a => a.id === last).name, true, early)
  else if (accounts.length) showAccounts(accounts)
  else showForm(accounts)
}

/** @param first l'application vient de démarrer ; @param early avec le PC, et Internet n'est peut-être pas encore là */
async function open(accounts, connect, name, first, early) {
  root.replaceChildren(spinner(early ? `En attente de la connexion à ${name}…` : `Connexion à ${name}…`))
  try { home(await connect(), first) } catch (e) { showAccounts(accounts, e.message) }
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

let state // {user, tab, query, views:{kind:{category, query, scroll}}, favorites:Set}

function home(user, first) {
  catalogs = {}
  sheets.clear()
  seeing.clear()
  state = { user, query: '', views: {}, favorites: new Set(user.favorites.map(f => f.key)) }
  dress()
  showTab('home')
  prepare(state)
  greet(state, first)
}

/** À la connexion, l'un après l'autre : nouveautés de la version, fin d'abonnement, puis dernière chaîne si on l'a demandé. */
async function greet(user, first) {
  await newsRead
  if (state !== user) return
  await warnExpiry(user.user)
  if (user.user.welcome && state === user) await showWelcome()
  if (state !== user) return
  if (first && user.user.startLast) openLast(user.user)
  else announceWorks()
  // Le temps que les listes gardées sur ce PC se remettent à jour.
  setTimeout(() => {
    watchActors(user).then(found => { if (state === user) drawCounts(); return found && announceWorks() }, () => {})
    countEpisodes(user)
  }, 20_000)
}

const ending = info => { const days = daysLeft(info.expiresAt, Date.now()); return days !== null && days <= EXPIRY_WARNING ? days : null }

/** Une fois par jour, la dernière semaine. */
function warnExpiry({ info, warned }) {
  const days = ending(info)
  if (days === null || warned) return
  const what = /^trial$/i.test(info.status) ? 'essai' : 'abonnement'
  return new Promise(done => {
    const box = h('dialog.programme.resume', { onclose: () => { box.remove(); api.expiryRead(); done() }, onclick: e => { if (e.target === box) box.close() } },
      h('div', {}, h('h1', {}, days < 0 ? `Votre ${what} est terminé` : `Votre ${what} se termine ${inDays(days)}`),
        h('p.muted', {}, `Date de fin : ${expiration(info)}. Pour continuer à regarder, renouvelez-le auprès de votre fournisseur.`),
        h('button.pill.primary', { autofocus: true, onclick: () => box.close() }, 'Compris')))
    document.body.append(box)
    box.showModal()
  })
}

/** Reprend la dernière chaîne regardée, sauf si on a commencé à naviguer entre-temps. */
async function openLast({ recents }) {
  const token = screen
  const last = recents.find(i => i.kind === 'live')
  const free = () => token === screen && state?.tab === 'home' && !document.querySelector('dialog[open]')
  if (!last || !free()) return
  const hide = opening(last.name)
  const found = await api.lastChannel().catch(() => null)
  if (found && free()) await play(found.items.map(i => entry(i, 'live')), found.index)
  hide()
}

// --- Sons du menu ---

const SOUNDS = { open: new Audio('sounds/ouvrir.wav'), move: new Audio('sounds/passer.wav') }
const MENU = '.tile, .tool, .home > nav button'
function ring(name) {
  if (!state?.user.sounds) return
  SOUNDS[name].currentTime = 0
  SOUNDS[name].play().catch(() => {}) // PC sans sortie audio
}
addEventListener('click', e => { if (e.target.closest?.(MENU)) ring('open') }, true)

// --- Catalogues ---

let catalogs = {} // type → { stamp, catalog } déjà reçus
async function catalogOf(kind, refresh) {
  const store = catalogs // vidé quand on change de compte
  const got = await api.catalog(kind, refresh, store[kind]?.stamp)
  if (got.catalog) store[kind] = got
  return store[kind].catalog
}

/** Prépare les listes pendant qu'on est sur l'accueil : elles s'ouvrent ensuite sans attendre. */
async function prepare(user) {
  for (const kind of ['movie', 'series', 'live']) {
    await catalogOf(kind).then(sorted, () => {})
    if (state !== user) return
    if (kind === 'movie' && sagaTable && films()) placesIn(films(), sagaTable) // long la première fois sur un grand catalogue
    if (kind === 'series') drawCounts()
  }
}

/** Noms à montrer pour les catégories, calculés une fois par liste (voir categories.js). */
const labelled = new WeakMap()
function labelsOf(all) {
  if (!labelled.has(all)) labelled.set(all, categoryLabels(all))
  return labelled.get(all)
}
/** Les catégories affichées, avec leur nom à montrer. */
const shownCategories = catalog => catalog.categories.map(c => ({ id: c.id, name: labelsOf(catalog.all).get(c.id) }))

/** Titres par catégorie et choix des filtres, calculés une fois par catalogue. */
const sortedCatalogs = new WeakMap()
function sorted(catalog) {
  if (!sortedCatalogs.has(catalog)) {
    const kind = catalog.items[0]?.kind
    const byCategory = Map.groupBy(catalog.items, i => i.category)
    const films = kind === 'movie' || kind === 'series' ? filmIndex(catalog.items, Object.fromEntries(catalog.all.map(c => [c.id, c.name]))) : null
    const counts = new Map([...byCategory].map(([id, list]) => [id, films ? new Set(list.map(i => films.of.get(i.key))).size : list.length]))
    sortedCatalogs.set(catalog, { byCategory, films, counts, choices: kind === 'live' ? null : filterChoices(catalog.items) })
  }
  return sortedCatalogs.get(catalog)
}

// --- Versions d'un même film ou d'une même série (voir films.js) ---

/** Films ou séries du catalogue, une fois celui-ci reçu : { films, of }. */
const indexOf = kind => (kind !== 'live' && catalogs[kind] ? sorted(catalogs[kind].catalog).films : null)
const films = () => indexOf('movie')
/** Sagas dont on connaît l'histoire (voir sagas.js) ; null tant qu'elles ne sont pas lues. */
let sagaTable = null
api.sagas().then(list => { sagaTable = readSagas(list) }, () => {})
/** La saga d'un film dans l'ordre des sorties et dans celui de l'histoire ; null si on ne la connaît pas. */
const sagaLine = item => (sagaTable && item.kind === 'movie' && films() ? storyline(item, films(), sagaTable, state.user.quality) : null)
/** Un titre avec toutes ses versions, d'après la clé de l'une d'elles ; rien si on préfère une affiche par version. */
const titleOf = key => (key && state.user.grouped && indexOf(key.split(':')[0])?.of.get(key)) || null
/** Toutes les versions d'un titre ; lui seul s'il n'en a pas d'autre. */
const allOf = item => titleOf(item.key)?.items ?? [item]
/** Une seule affiche par titre ; `first` garde la version rencontrée en premier. */
const grouped = (items, first) => { const index = state.user.grouped && items.length && indexOf(items[0].kind); return index ? oneEach(items, index, { quality: state.user.quality, first }) : items }
/** Avancement d'un film, quelle que soit la version regardée. */
function filmProgress(item) {
  const all = allOf(item).map(i => progressOf(i.key))
  return all.find(p => p.position > 0) ?? all.find(p => p.watched) ?? all[0]
}
/** La version déjà commencée d'un film, ou regardée en dernier d'une série. */
function startedOf(item) {
  const all = allOf(item)
  if (all.length < 2) return item
  if (item.kind === 'movie') return all.find(i => progressOf(i.key).position > 0) ?? item
  const last = state.user.recents.find(r => r.kind === 'series' && all.some(i => i.key === r.key))
  return all.find(i => i.key === last?.key) ?? all.find(i => tracked()[i.id]) ?? item
}

// --- Séries commencées (voir seen.js) ---

/** Séries commencées, chacune dans la version regardée en dernier ; calculé une fois par affichage. */
let trackedNow = null
function tracked() {
  if (!trackedNow) {
    trackedNow = oneVersion(state.user.episodes, id => allOf({ key: `series:${id}` }).map(i => i.id ?? id), state.user.watched, state.user.recents)
    queueMicrotask(() => { trackedNow = null })
  }
  return trackedNow
}
/** Ce qu'on sait d'une série, quelle que soit la version regardée. */
const trackOf = item => { const all = tracked(); return all[item.id] ?? all[allOf(item).find(i => all[i.id])?.id] }
const trackOfSeries = item => (item.kind === 'series' ? trackOf(item) : null)
/** Nouveaux épisodes de toutes les séries à finir ; les catégories masquées ne comptent pas. */
function newEpisodeCount() {
  const fresh = Object.entries(tracked()).filter(([, e]) => e.unopened)
  const known = fresh.length && catalogs.series && new Set(catalogs.series.catalog.items.map(i => i.id))
  return fresh.reduce((sum, [id, e]) => sum + (!known || known.has(id) ? newCount(e, progressOf) : 0), 0)
}
/** Nouveaux titres d'un acteur préféré, ou de tous, qu'on n'est pas encore allé voir. */
const newWorksOf = (people = state.user.actors) => state.user.newWorks.filter(n => people.some(p => n.actors.includes(p.name)))
const seeing = new Set() // nouveaux titres d'un acteur dont on vient d'ouvrir la page : ils y restent signalés
const isNewWork = items => items.some(i => seeing.has(i.key) || state.user.newWorks.some(n => n.item.key === i.key))
/** La fiche d'un titre est ouverte : plus rien à y signaler. */
function openedTitle(item) {
  const all = allOf(item)
  all.forEach(i => seeing.delete(i.key))
  const ids = all.map(i => i.id).filter(id => state.user.episodes[id]?.unopened)
  if (item.kind === 'series' && ids.length) api.opened(ids).then(episodes => { state.user.episodes = episodes }, () => {})
  if (isNewWork(all)) api.openedWorks({ keys: all.map(i => i.key) }).then(left => { state.user.newWorks = left }, () => {})
}
/** Petit chiffre dans le coin d'un bouton ; rien s'il est nul. */
function setCount(button, n, title) {
  if (!button) return
  button.querySelector('.count')?.remove()
  button.title = n ? title : ''
  if (n) button.append(h('b.count', { 'aria-label': title }, n > 99 ? '99+' : n))
}
/** Les chiffres de l'accueil, s'il est à l'écran. */
function drawCounts() {
  const menu = root.querySelector('.menu')
  if (!menu || senior()) return
  const [episodes, works] = [newEpisodeCount(), newWorksOf().length]
  setCount(menu.querySelector('.tile.series'), episodes, episodes > 1 ? `${episodes} nouveaux épisodes` : '1 nouvel épisode')
  setCount(menu.querySelector('.tile.actors'), works, works > 1 ? `${works} nouveaux titres avec vos acteurs` : '1 nouveau titre avec vos acteurs')
}
/** Cherche les nouveaux épisodes sans attendre qu'on ouvre les séries : à la connexion, puis sur l'accueil une fois par heure au plus. */
async function countEpisodes(user) {
  if (state !== user || user.user.senior || Date.now() - (user.counted ?? 0) < 3600_000) return
  user.counted = Date.now()
  await api.newEpisodes().catch(() => {})
  if (state !== user) return
  await refreshSaved()
  if (state === user) drawCounts()
}
/** Épisodes vus dans une autre version de cette série : leur saison et numéro → leurs clés. */
const elsewhere = item => seenElsewhere(item.id, allOf(item).map(i => i.id), state.user.episodes, state.user.watched)
/** Avancement des épisodes d'une série ; ceux qu'on a vus dans une autre version comptent aussi. */
function episodeProgress(item) {
  const others = elsewhere(item)
  return (episode, season) => {
    const own = progressOf(keyOf(episode))
    return own.position > 0 || !others.has(`${season}-${episode.number}`) ? own : { ...own, watched: true }
  }
}
/** On ne suit qu'une version d'une série : celle qu'on vient de regarder. Les autres ne sont plus ni à finir, ni annoncées. */
const settle = item => leaveSeries(allOf(item).filter(i => i.id !== item.id))
/** Ne suit plus ces séries ; rend les identifiants de celles qu'on suivait. */
async function leaveSeries(items) {
  const known = state.user.episodes
  const ids = items.map(i => i.id).filter(id => known[id] && !known[id].off)
  for (const id of ids) state.user.episodes = await api.unfollow(id)
  return ids
}

// --- « J'aime » et « J'aime pas » ---

const tasteOf = item => allOf(item).map(i => state.user.tastes[i.key]).find(Boolean) ?? 0
/** Titres du catalogue qui ont cet avis, une fois chacun. */
const tasted = (catalog, taste) => grouped(catalog.items.filter(i => state.user.tastes[i.key] === taste), true)
/** Les deux boutons d'un titre ; `after` est appelé une fois l'avis enregistré. */
function tasteButtons(item, after = () => {}) {
  const buttons = [[1, 'like', "J'aime"], [-1, 'dislike', "J'aime pas"]].map(([taste, name, label]) => {
    const button = h('button.pill.taste', { 'data-id': name, onclick: async () => {
      const next = tasteOf(item) === taste ? 0 : taste
      const keys = allOf(item).map(i => i.key)
      try { state.user.tastes = await api.setTaste([item.key, ...keys.filter(k => k !== item.key)], next) } catch (e) { return toast(e.message) }
      nearby.clear()
      buttons.forEach(b => b.draw())
      if (next) toast(next > 0 ? 'Noté : on vous proposera plus de titres comme celui-ci.' : 'Noté : on vous proposera moins de titres comme celui-ci.')
      after()
    } }, icon(name), label)
    button.draw = () => button.setAttribute('aria-pressed', String(tasteOf(item) === taste))
    button.draw()
    return button
  })
  return buttons
}
/** Ouvre la fiche d'une affiche, sur la version déjà commencée s'il y en a une. */
const openPoster = (item, back) => showDetails(startedOf(item), { from: item.key, back })

/** De quoi retrouver un titre dans un catalogue de films ou de séries (voir actors.js). */
function titles(catalog) {
  const known = sorted(catalog)
  known.index ??= known.films
  known.table ??= titleTable(known.index)
  return known
}

/** Une version plus récente vient d'arriver : la liste affichée se complète sans bouger sous les yeux. */
api.onCatalog(async kind => {
  const token = screen
  await catalogOf(kind).catch(() => {})
  const list = document.querySelector('.catalog .list')
  if (token !== screen || state?.tab !== kind || detailsItem || !list || document.querySelector('dialog') || document.activeElement.matches('input, select')) return
  layout(catalogPage(kind, catalogs[kind].catalog, placeIn(list)))
})

/** Titre sous les yeux dans une liste : celui qui est sélectionné, sinon le premier visible. */
function placeIn(list) {
  const cells = [...list.querySelectorAll('.cell')]
  const seen = cells.find(c => c.contains(document.activeElement)) ?? cells.find(c => c.offsetTop >= list.scrollTop)
  return seen && { key: seen.dataset.key, top: seen.offsetTop - list.scrollTop, focus: seen.contains(document.activeElement) }
}

/** Mode senior : la feuille de style cache les boutons dont on peut se passer. */
const senior = () => Boolean(state?.user.senior)
const dress = () => document.documentElement.classList.toggle('senior', senior())
const hasMine = () => myChannels(state.user.numbers, state.user.favorites).length > 0
/** Menu de gauche : tout, ou l'essentiel en mode senior. */
const navigation = () => (!senior() ? NAV : { home: 'Accueil', ...(hasMine() && { channels: 'Mes chaînes' }), live: hasMine() ? 'Toutes les chaînes' : 'Chaînes', movie: 'Films', series: 'Séries', settings: 'Paramètres' })

const NAV = { home: 'Accueil', live: 'Direct', guide: 'EPG', movie: 'Films', series: 'Séries', account: 'Compte' }
const PAGES = { home: homePage, account: accountPage, settings: settingsPage, favorites: () => libraryPage('favorites'), recents: () => libraryPage('recents'), search: searchPage, channels: channelsPage, actors: actorsPage, news: newsPage, retro: () => retroPage() }

/** Chaque affichage reçoit un jeton : une réponse arrivée trop tard ne remplace pas l'écran courant. */
let screen = 0

function layout(content) {
  root.replaceChildren(h('.home', {},
    h('nav', {}, Object.entries(navigation()).map(([id, label]) => h('button', {
      'aria-current': state.tab === id ? 'page' : null, onclick: () => showTab(id),
    }, icon(id), label))),
    content))
}

const expiration = info => (info.expiresAt ? new Date(info.expiresAt).toLocaleDateString('fr-FR', { dateStyle: 'long' }) : 'Illimitée')

function homePage() {
  const { name, info } = state.user
  const time = h('b')
  const date = h('span')
  const tick = () => {
    const now = new Date()
    time.textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    date.textContent = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  }
  tick()
  const timer = setInterval(() => (time.isConnected ? tick() : clearInterval(timer)), 5000)
  const tool = (id, label, onclick) => h('button.tool', { title: label, 'aria-label': label, onclick }, icon(id))
  const soon = ending(info) !== null
  const until = h('span', {}, 'Expiration : ', h(soon ? 'b.soon' : 'b', {}, expiration(info) + (soon ? ` (${inDays(ending(info))})` : '')))
  if (senior()) {
    return h('.menu', {},
      h('header', {}, h('.brand', {}, logo(), h('span', {}, 'Iptv-Zko')), h('.now-time', {}, time, date), h('.tools', {}, tool('settings', 'Paramètres', () => showTab('settings')))),
      h('.tiles.quatre', {}, hasMine() ? tile('channels', 'Mes chaînes') : tile('live', 'Télévision'), tile('movie', 'Films'), tile('series', 'Séries'), resumeTile()),
      soon && h('footer', {}, until))
  }
  // Les derniers acteurs ajoutés donnent leur visage à la tuile.
  const actors = tile('actors', 'Mes acteurs')
  const faces = state.user.actors.slice(-3).reverse()
  if (faces.length) actors.querySelector('svg').replaceWith(h('.trio', { 'aria-hidden': 'true' }, faces.map(portrait)))
  return h('.menu', {},
    h('header', {},
      h('.brand', {}, logo(), h('span', {}, 'Iptv-Zko')),
      h('.now-time', {}, time, date),
      h('.tools', {},
        tool('retro', 'Votre rétro', () => showTab('retro')),
        tool('refresh', 'Actualiser les catalogues', e => refreshCatalogs(e.currentTarget)),
        tool('account', 'Compte', () => showTab('account')),
        tool('settings', 'Paramètres', () => showTab('settings')),
        tool('switch', 'Changer de compte', switchAccount))),
    h('.tiles', {},
      tile('live', 'Direct'), tile('movie', 'Films'), tile('series', 'Séries'),
      h('.small', {}, tile('guide', 'EPG'), tile('channels', 'Mes chaînes'), actors, tile('news', 'Nouveautés'), tile('favorites', 'Favoris'), resumeTile(), tile('search', 'Recherche'))),
    h('footer', {}, until, h('span.clip', {}, 'Compte : ', h('b', {}, name))))
}

const TILE_ICONS = { favorites: 'star', recents: 'history' }
const tile = (id, label, onclick = () => showTab(id)) => h(`button.tile.${id}`, { onclick }, icon(TILE_ICONS[id] ?? id), h('span', {}, label))

/** « Reprendre » montre le dernier film ou épisode en cours ; un clic droit le relance sans passer par la liste, un simple clic en mode senior. */
function resumeTile() {
  const last = toResume(state.user.recents, tracked(), progressOf)
  const box = tile('recents', 'Reprendre', last && senior() ? () => relaunch(last.item) : undefined)
  if (!last) return box
  const { item, next, ratio } = last
  const name = `${next ? `S${next.season} É${next.number} · ` : ''}${shownName([item])}`
  box.classList.add('living')
  if (!senior()) box.title = `${name}\nClic droit : relancer tout de suite`
  box.replaceChildren(poster(imagesOf(item), shownName([item]), item.kind), h('span', {}, h('b', {}, 'Reprendre'), h('small', {}, name), progressBar(ratio)))
  if (!senior()) box.addEventListener('contextmenu', e => { e.preventDefault(); box.title = ''; relaunch(item) })
  return box
}

/** Message pendant l'ouverture d'une vidéo ; rend de quoi l'effacer. */
function opening(name) {
  toast(`Ouverture de ${name}…`)
  const shown = document.getElementById('toast')
  return () => { if (shown.textContent.startsWith('Ouverture de ')) shown.hidden = true }
}

/** Un film là où on s'est arrêté, ou le prochain épisode d'une série. */
let relaunching = false
async function relaunch(item) {
  if (relaunching) return
  relaunching = true
  const token = screen
  const hide = opening(shownName([item]))
  const series = item.kind === 'series'
  try {
    let details = detailsCache.get(item.key)
    if (!details && (series || !item.ext)) {
      details = await api.details(item.kind, item.id).catch(e => { if (series) throw e })
      if (details) detailsCache.set(item.key, details)
    }
    if (token !== screen || document.querySelector('dialog[open]')) return
    if (!series) return await play([filmEntry(item, details?.ext)], 0)
    const next = nextEpisode(details.seasons, episodeProgress(item))
    if (!next) throw new Error('Aucun épisode disponible.')
    const queue = episodeQueue(item, details.seasons)
    await play(queue, queue.findIndex(q => q.key === keyOf(next.episode)))
  } catch (e) { toast(e.message) } finally {
    relaunching = false
    hide()
  }
}

/** Titre à sélectionner sur la prochaine liste affichée : celui dont on quitte la fiche, sinon le premier. */
let left = null
/** Sélectionne un titre dès l'ouverture d'une liste, pour le clavier ; à la souris, rien ne se voit. */
function land(place) {
  const cells = [...place.querySelectorAll('.cell')]
  const shown = cells.filter(c => c.offsetTop >= place.scrollTop)
  // Une autre version choisie sur la fiche peut avoir pris la place de l'affiche ouverte.
  const same = titleOf(left)
  const back = cells.find(c => c.dataset.key === left) ?? (same && cells.find(c => titleOf(c.dataset.key) === same))
  const cell = back || shown.sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)[0]
  cell?.querySelector('.open').focus({ preventScroll: !back })
  left = null
  return Boolean(cell)
}

async function showTab(tab, from = null) {
  const token = ++screen
  if (tab !== state.tab) hangUp()
  state.tab = tab
  left = from
  detailsItem = null
  if (tab === 'home') {
    root.replaceChildren(homePage())
    drawCounts()
    root.querySelector('.tile').focus({ focusVisible: false, preventScroll: true })
    if (state.counted) countEpisodes(state)
    return announceWorks()
  }
  if (PAGES[tab]) {
    const page = PAGES[tab]()
    layout(page)
    if (tab === 'actors') return ((from && page.querySelector(`[data-id="${CSS.escape(from)}"]`)) || page.querySelector('.face')).focus({ focusVisible: Boolean(from) })
    return page.querySelector('.cell') ? land(page) : page.querySelector('.pill')?.focus({ preventScroll: true })
  }
  const kind = tab === 'guide' ? 'live' : tab
  const waiting = spinner()
  if (!catalogs[kind]) layout(waiting)
  // La première fois seulement ; ensuite la liste est gardée sur ce PC.
  setTimeout(() => { if (waiting.isConnected) waiting.append(h('p.muted', {}, 'Premier chargement du catalogue. Les prochaines fois, il s\'affichera tout de suite.')) }, 1500)
  try {
    const catalog = await catalogOf(kind)
    await refreshSaved()
    if (token === screen) layout(tab === 'guide' ? guidePage(catalog) : catalogPage(tab, catalog))
    if (tab === 'series') announceEpisodes(token)
  } catch (e) {
    if (token === screen) layout(failure(e.message, () => showTab(tab)))
  }
}

/** Réglage des catégories : en premier, masquées. S'applique à la fermeture. */
function organize(kind, categories) {
  const labels = labelsOf(categories)
  const all = categories.map(c => ({ id: c.id, name: labels.get(c.id), plain: plain(`${labels.get(c.id)} ${c.name}`) })) // « FR » trouve toujours « |FR| ACTION »
  const saved = state.user.categories[kind] ?? {}
  const known = new Set(all.map(c => c.id))
  let pinned = (saved.pinned ?? []).filter(id => known.has(id))
  const hidden = new Set((saved.hidden ?? []).filter(id => known.has(id)))
  const before = JSON.stringify([pinned, [...hidden]])
  const filter = h('input', { type: 'search', placeholder: 'Filtrer, par exemple FR', 'aria-label': 'Filtrer les catégories' })
  const list = h('.o-list')
  const count = h('small.muted')
  const matches = () => matching(all, filter.value)

  function draw(focus) {
    const rank = new Map(pinned.map((id, i) => [id, i]))
    const shown = matches().sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || 0)
    const top = list.scrollTop
    count.textContent = `${all.length - hidden.size} affichées sur ${all.length}`
    list.replaceChildren(...shown.map(c => {
      const first = rank.has(c.id)
      const off = hidden.has(c.id)
      const action = (name, text, label, onclick, pressed) => h('button.pill', {
        'data-id': `${name}:${c.id}`, 'aria-label': `${label} : ${c.name}`, 'aria-pressed': pressed, onclick: () => { onclick(); draw(`${name}:${c.id}`) },
      }, text)
      return h(off ? '.o-row.off' : '.o-row', {}, h('span', {}, c.name),
        first && rank.get(c.id) > 0 && action('up', '↑', 'Monter', () => {
          const i = pinned.indexOf(c.id)
          pinned.splice(i - 1, 0, pinned.splice(i, 1)[0])
        }),
        !off && action('pin', 'En premier', 'En premier', () => { pinned = first ? pinned.filter(id => id !== c.id) : [...pinned, c.id] }, String(first)),
        action('hide', off ? 'Afficher' : 'Masquer', off ? 'Afficher' : 'Masquer', () => {
          if (off) return hidden.delete(c.id)
          hidden.add(c.id)
          pinned = pinned.filter(id => id !== c.id)
        }))
    }))
    list.scrollTop = top
    if (focus) [...list.querySelectorAll('button')].find(b => b.dataset.id === focus)?.focus()
  }
  const everything = hide => () => {
    for (const c of matches()) hide ? hidden.add(c.id) : hidden.delete(c.id)
    pinned = pinned.filter(id => !hidden.has(id))
    draw()
  }
  filter.addEventListener('input', () => draw())
  const box = h('dialog.programme.organizer', {
    onclick: e => { if (e.target === box) box.close() },
    onclose: async () => {
      box.remove()
      if (JSON.stringify([pinned, [...hidden]]) === before) return
      const prefs = { pinned, hidden: [...hidden] }
      try { await api.setCategories(kind, prefs) } catch (e) { return toast(e.message) }
      state.user.categories[kind] = prefs
      if (hidden.has(state.views[kind]?.category)) delete state.views[kind]
      if (kind === 'live' && hidden.has(state.guide?.category)) delete state.guide
      showTab(state.tab)
    },
  }, h('div', {},
    h('h1', {}, `Catégories : ${NAV[kind]}`),
    h('p.muted', {}, 'Une catégorie masquée disparaît aussi du guide et de la recherche.'),
    filter,
    h('.row', {}, h('button.pill', { onclick: everything(true) }, 'Tout masquer'), h('button.pill', { onclick: everything(false) }, 'Tout afficher'), count),
    list,
    h('.row', {}, h('button.pill.primary', { onclick: () => box.close() }, 'Terminé'))))
  draw()
  document.body.append(box)
  box.showModal()
}

/** Catégorie de tout ce qu'on a vu, sans limite de nombre. */
const SEEN = { movie: 'Déjà vus', series: 'Déjà vues' }

/** @param place titre à garder sous les yeux : { key, top, focus } */
function catalogPage(kind, catalog, place) {
  const view = (state.views[kind] ??= {
    category: kind === 'live' ? catalog.categories[0]?.id ?? '#all' : '#all', query: '', scroll: 0, filters: {},
  })
  const { byCategory, choices, counts } = sorted(catalog)
  const categories = [
    { id: '#all', name: 'Tout' }, { id: '#fav', name: 'Favoris' }, { id: '#recent', name: 'Vus récemment' },
    ...(senior() ? [] : kind === 'series' ? [{ id: '#todo', name: 'Séries à finir' }] : []), ...(SEEN[kind] && !senior() ? [{ id: '#seen', name: SEEN[kind] }] : []), ...shownCategories(catalog),
  ]
  if (!categories.some(c => c.id === view.category)) view.category = '#all'
  if (view.similar && !view.similar.items) view.similar = null // recherche interrompue
  const side = h('.categories')
  const list = h('.list')
  const folded = () => state.user.folded.includes(kind)
  const fold = h('button.fold', { onclick: async () => {
    state.user.folded = folded() ? state.user.folded.filter(k => k !== kind) : [...state.user.folded, kind]
    drawFold()
    await api.setFolded(state.user.folded).catch(e => toast(e.message))
  } })
  const drawFold = () => {
    const on = folded()
    fold.setAttribute('aria-label', on ? 'Afficher les catégories' : 'Masquer les catégories')
    fold.replaceChildren(icon(on ? 'menu' : 'fold'), h('span', {}, h('b', {}, on ? 'Catégories' : 'Masquer'),
      h('small.clip', {}, on ? categories.find(c => c.id === view.category)?.name ?? 'Tout' : 'les catégories')))
    page.classList.toggle('folded', on)
  }
  const what = { live: 'une chaîne', movie: 'un film ou un acteur', series: 'une série ou un acteur' }[kind]
  const search = h('input', { type: 'search', value: view.query, placeholder: `Rechercher ${what}`, 'aria-label': `Rechercher ${what}` })

  const buttons = categories.map(c => h('button.category', {
    onclick: () => { view.category = c.id; view.similar = null; search.value = view.query = ''; view.scroll = 0; refresh() },
  }, h('span', {}, c.name), byCategory.has(c.id) && h('small', {}, state.user.grouped ? counts.get(c.id) : byCategory.get(c.id).length)))
  side.append(h('button.category.organize', { onclick: () => organize(kind, catalog.all) }, '⚙ Organiser'), ...buttons)

  const names = kind === 'live' ? {} : Object.fromEntries(catalog.all.map(c => [c.id, c.name]))
  const ideas = h('.ideas')
  const filters = kind === 'live' ? null : filterBar(kind, choices, view, sorted => {
    view.scroll = 0
    if (view.similar?.items && !sorted) look()
    else refresh()
  }, ideas)

  /** Boutons d'idées : « Surprends-moi » pour les films ; à la place, dans « Déjà vus », des titres similaires. */
  function drawIdeas(any) {
    const mode = !inSeen() ? 'surprise' : view.similar ? 'similar' : any ? 'seen' : 'none'
    if (ideas.dataset.mode === mode) return
    ideas.dataset.mode = mode
    const focused = ideas.contains(document.activeElement)
    const idea = (name, label, title, onclick) => h('button.pill.lucky', { title, onclick }, icon(name), label)
    const [what, one] = kind === 'movie' ? ['Films similaires', 'Un film'] : ['Séries similaires', 'Une série']
    ideas.replaceChildren(...{
      surprise: kind === 'movie' ? [idea('dice', 'Surprends-moi', 'Un film au hasard, bien noté et pas encore vu', () => surprise(items(), !view.query.trim() && view.category === '#all', names))] : [],
      seen: [idea('news', what, `${one} qui ressemble à ce que vous avez déjà vu`, look)],
      similar: [idea('dice', "D'autres idées", 'Chercher encore', look), idea('back', SEEN[kind], `Revenir à « ${SEEN[kind]} »`, unlook)],
      none: [],
    }[mode])
    if (focused) ideas.firstChild?.focus()
  }

  /** Nouveaux épisodes, à côté de « Séries à finir ». */
  function countTodo() {
    const i = categories.findIndex(c => c.id === '#todo')
    if (i < 0) return
    const n = newEpisodeCount()
    setCount(buttons[i], n, n > 1 ? `${n} nouveaux épisodes` : '1 nouvel épisode')
  }
  const inSeen = () => view.category === '#seen' && !view.query.trim()
  const inTodo = () => view.category === '#todo' && !view.query.trim()
  /** Met à la place de la liste des titres jamais vus, qui ressemblent à ceux qu'on a vus. */
  async function look() {
    const mine = view.similar = { items: null }
    view.scroll = 0
    refresh()
    const found = await similarTo(kind, catalog, names, view.filters).catch(() => [])
    if (view.similar !== mine) return
    if (!page.isConnected) return void (view.similar = null)
    view.similar = { items: found.map(f => f.item), because: new Map(found.filter(f => f.sure).map(f => [f.item.key, `Parce que vous avez ${f.loved ? 'aimé' : 'vu'} « ${f.because} »`])) }
    refresh()
    if (found.length && (ideas.contains(document.activeElement) || document.activeElement === document.body)) land(list)
  }
  function unlook() {
    view.similar = null
    view.scroll = 0
    refresh()
    land(list)
  }
  const faces = kind !== 'live' && h('.faces')
  const items = () => (view.similar ? applyFilters(view.similar.items ?? [], { sort: view.filters.sort }) : filters ? grouped(applyFilters(chosen(), view.filters), view.category.startsWith('#') && view.category !== '#all' && !view.query.trim()) : chosen())

  function chosen() {
    if (view.query.trim()) return kind === 'live' ? matching(catalog.items, view.query) : find(catalog.items, view.query)
    if (view.category === '#all') return catalog.items
    if (view.category === '#fav') return state.user.favorites.filter(i => i.kind === kind)
    if (view.category === '#recent') return state.user.recents.filter(i => i.kind === kind)
    if (view.category === '#todo') return unfinished(catalog.items, tracked(), progressOf, state.user.watched, state.user.recents)
    if (view.category === '#seen') return kind === 'movie' ? seenFilms(catalog.items, state.user.watched) : seenSeries(catalog.items, tracked(), state.user.watched)
    return byCategory.get(view.category) ?? []
  }

  function refresh() {
    countTodo()
    buttons.forEach((b, i) => b.setAttribute('aria-current', String(!view.query.trim() && categories[i].id === view.category)))
    if (!inSeen()) view.similar = null
    const shown = items()
    listed = signature(shown)
    drawIdeas(shown.length || filters?.active())
    filters?.count(shown.length, view.similar && 'similaire')
    if (view.similar && !view.similar.items) {
      list.onscroll = null
      return list.replaceChildren(h('.center.muted', {}, h('.spinner'), `Je cherche des ${kind === 'movie' ? 'films qui ressemblent à ceux' : 'séries qui ressemblent à celles'} que vous avez vu${kind === 'movie' ? 's' : 'es'}…`))
    }
    if (faces) findActors(faces, view.query).then(async found => {
      if (!found || items().length) return
      // Aucun titre de ce nom : les films ou les séries de cet acteur.
      const query = view.query
      const his = await firstOf(found, [kind])
      if (query !== view.query || !list.isConnected || items().length) return
      const { sort, year, genre, rating } = view.filters
      const kept = his ? applyFilters(his[kind], { sort, year, genre, rating }) : []
      if (!kept.length) return list.replaceChildren(nothing({ actors: found }))
      filters.count(kept.length)
      faces.append(h('p.muted', {}, `${NAV[kind]} avec ${his.actor.name}`))
      virtualList(list, kept, kind, view)
      if (document.activeElement === document.body) land(list)
    })
    if (shown.length) return virtualList(list, shown, kind, view, inTodo() ? todoCell : undefined)
    list.onscroll = null
    list.replaceChildren(nothing({ looking: faces && mayBeActor(view.query) }))
  }
  function nothing(state) {
    return h('.center.muted', {}, view.query.trim() ? nothingFor(view.query, state) + (filters?.active() && !state.looking ? ' Essayez sans les filtres.' : '')
      : view.similar ? `Rien de semblable trouvé.${filters.active() ? ' Essayez sans les filtres.' : ''}`
      : filters?.active() ? 'Aucun titre avec ces filtres.'
      : view.category === '#fav' ? "Aucun favori. Cliquez sur l'étoile d'un titre pour l'ajouter."
        : view.category === '#recent' ? 'Rien de vu récemment.'
          : view.category === '#todo' ? 'Aucune série en cours. Celles que vous commencez arrivent ici, et en partent une fois terminées.'
          : view.category === '#seen' ? `Rien ici pour l'instant. ${kind === 'movie' ? "Un film regardé jusqu'au bout arrive ici tout seul." : 'Une série arrive ici dès le premier épisode vu.'}`
            : 'Cette catégorie est vide.')
  }

  let timer
  search.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(() => { view.query = search.value; view.scroll = 0; refresh() }, 200)
  })
  // Entrée : la recherche est finie, on passe aux résultats.
  search.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return
    e.preventDefault() // sinon ce même appui ouvrirait le premier titre
    clearTimeout(timer)
    if (view.query !== search.value) { view.query = search.value; view.scroll = 0; refresh() }
    land(list)
  })
  const typed = (text, done) => {
    clearTimeout(timer)
    search.value = view.query = text
    view.scroll = 0
    refresh()
    if (done) land(list)
  }
  const page = h('.catalog', {}, side, h('.content', {}, h('.search', {}, h('.search-line', {}, fold, search, phoneButton(search, typed)), filters && filters.bar), faces, list))
  drawFold()
  page.unlook = unlook
  /** Les séries vues viennent d'être complétées : la liste ne bouge que si elle a changé. */
  let listed = ''
  /** Ce qui est affiché dans les catégories qui se complètent toutes seules. */
  const signature = shown => (inTodo() ? shown.map(i => i.key + JSON.stringify([upNext(tracked()[i.id], progressOf), tracked()[i.id].unopened])) : view.category === '#seen' ? shown.map(i => i.key) : []).join()
  page.renew = () => {
    countTodo()
    if (!inSeen() && !inTodo() || view.similar || signature(items()) === listed) return
    const at = placeIn(list)
    refresh()
    if (at?.focus || at && view.scroll) put(at)
    else if (document.activeElement === document.body) land(list)
  }
  /** Remet un titre là où il était sous les yeux. */
  const put = ({ key, top, focus }) => {
    list.show?.(items().findIndex(i => i.key === key), top)
    if (focus) list.querySelector(`[data-key="${CSS.escape(key)}"] .open`)?.focus({ preventScroll: true })
  }
  requestAnimationFrame(() => {
    if (!page.isConnected) return
    refresh()
    if (!place) return land(list)
    put(place)
  }) // la liste mesure sa place, elle doit d'abord être à l'écran
  return page
}

const filmStarted = m => { const { position, watched } = filmProgress(m); return watched || position > 0 }

/** Genre et acteurs lus sur les fiches, quand le fournisseur ne les met pas dans son catalogue. */
const sheets = new Map()
const SOME = 12

/** Lit des fiches, trois à la fois ; passé l'heure `late`, on se contente de ce qu'on a. */
async function readSheets(kind, waiting, late, wanted = () => true) {
  const readers = [1, 2, 3].map(async () => {
    for (let item; Date.now() < late && wanted() && (item = waiting.shift());) {
      const details = await api.details(kind, item.id).catch(() => null)
      sheets.set(item.key, sheetOf(details, item))
    }
  })
  await Promise.race([Promise.all(readers), new Promise(done => setTimeout(done, Math.max(0, late - Date.now())))])
}

const sheetOf = (details, item) => ({ genre: details?.genre ?? item.genre, people: [details?.cast, details?.director].filter(Boolean).join(', ') || item.people })
const lacking = i => !sheets.has(i.key) && !genreMask(i.genre)
/** Film ou série déjà commencé. */
function begun(kind) {
  if (kind === 'movie') return filmStarted
  const recents = new Set(state.user.recents.map(r => r.key))
  return item => allOf(item).some(i => state.user.episodes[i.id] || recents.has(i.key))
}

const offers = new WeakMap()
/** Titres du catalogue qu'on peut proposer, vus ou non ; préparés une fois, car il y en a des dizaines de milliers. */
function offered(kind, catalog, abroad) {
  const asked = [abroad, state.user.grouped, state.user.quality].join()
  if (offers.get(catalog)?.asked !== asked) {
    const names = Object.fromEntries(catalog.all.map(c => [c.id, c.name]))
    offers.set(catalog, { asked, names, items: suitable(grouped(catalog.items), { names, started: () => false, foreign: abroad ? () => false : isForeign, everywhere: true }) })
  }
  return offers.get(catalog)
}

/**
 * Titres jamais vus qui ressemblent à celui-ci, hors de sa saga. Si le fournisseur ne donne pas les genres, on lit quelques fiches,
 * gardées pour les suivantes ; `wanted` devient faux quand la fiche est quittée.
 */
async function alikeTo(item, details, wanted) {
  const { kind } = item
  const catalog = catalogs[kind]?.catalog ?? await catalogOf(kind)
  await new Promise(done => setTimeout(done, 60)) // la fiche d'abord
  if (!wanted()) return []
  const names = Object.fromEntries(catalog.all.map(c => [c.id, c.name]))
  const abroad = isForeign(item.name, names[item.category])
  if (!suitable([item], { names, started: () => false, foreign: () => false, everywhere: true }).length) return []
  const others = kind === 'movie' ? [...saga(item, films(), state.user.quality), ...(sagaLine(item)?.released ?? [])] : []
  const family = new Set([...allOf(item), ...others.flatMap(allOf)].map(i => i.key))
  const started = begun(kind)
  const pool = offered(kind, catalog, abroad).items.filter(i => !family.has(i.key) && !started(i))
  sheets.set(item.key, sheetOf(details, item))
  const search = () => similar(pool, [item], { names, known: sheets, nameOf: i => shownName([i]), random: () => 0, liked: tasted(catalog, 1), disliked: tasted(catalog, -1), start: [] })
  let found = search()
  if (genreMask(sheets.get(item.key).genre) && found.filter(f => f.sure).length < 6) {
    await readSheets(kind, found.map(f => f.item).filter(lacking).slice(0, 18), Date.now() + 6000, wanted)
    found = search()
  }
  return found.filter(f => !f.vague).slice(0, 20).map(f => f.item)
}

/** Films ou séries jamais vus qui ressemblent à ceux qu'on a vus. */
async function similarTo(kind, catalog, names, { genre, year, rating }) {
  const { watched } = state.user
  const movie = kind === 'movie'
  const seen = movie ? grouped(seenFilms(catalog.items, watched), true) : seenSeries(catalog.items, tracked(), watched)
  const pool = suitable(grouped(applyFilters(catalog.items, { genre, year, rating })), { names, started: begun(kind), foreign: isForeign, everywhere: true })
  const search = () => similar(pool, seen, { names, known: sheets, nameOf: i => shownName([i]), sagaOf: i => (movie && films() ? saga(i, films(), state.user.quality) : []), liked: tasted(catalog, 1), disliked: tasted(catalog, -1) })
  const last = [...new Map([...seen.slice(0, SOME), ...tasted(catalog, 1).slice(0, SOME), ...tasted(catalog, -1).slice(0, SOME)].map(i => [i.key, i])).values()]
  if (!last.some(lacking) && search().filter(f => f.sure).length >= SOME) return search()
  // Pas de genres au catalogue : on lit les fiches des derniers titres vus, puis celles des titres qui ont le plus de chances de leur ressembler.
  const late = Date.now() + 9000
  await readSheets(kind, last.filter(lacking), late)
  await readSheets(kind, [...search().map(f => f.item), ...draw(surprises(pool, { started: () => false }), SOME * 4)].filter(lacking).slice(0, SOME * 4), late)
  return search()
}

/** « Surprends-moi » : un film au hasard dans la liste affichée ; « Un autre film » passe au suivant. */
function surprise(movies, everywhere, names) {
  const picked = draw(surprises(movies, { names, started: m => filmStarted(m) || tasteOf(m) < 0, foreign: isForeign, everywhere }), 200)
  if (!picked.length) return toast(movies.length ? 'Vous avez déjà vu ou commencé tous les films de cette liste.' : 'Aucun film dans cette liste.')
  showDetails(picked[0], { drawn: picked })
}

/** Tri, genre, année et note ; un choix que le serveur ne permet pas n'apparaît pas. */
function filterBar(kind, choices, view, onchange, ideas) {
  const active = () => Object.values(view.filters).some(Boolean)
  const count = h('span.muted')
  const reset = h('button.pill', { onclick: () => { view.filters = {}; selects.forEach(s => { s.value = '' }); changed() } }, '✕ Effacer')
  const changed = sorted => { reset.hidden = !active(); onchange(sorted) }
  const selects = [['sort', 'Trier', 'Ordre habituel'], ['genre', 'Genre', 'Tous les genres'], ['year', 'Année', 'Toutes les années'], ['rating', 'Note', 'Toutes les notes']]
    .filter(([name]) => choices[name].length)
    .map(([name, label, none]) => {
      const select = h('select', { 'aria-label': label, onchange: () => { view.filters[name] = select.value; select.dataset.on = String(Boolean(select.value)); changed(name === 'sort') } },
        [['', none], ...choices[name]].map(([value, text]) => h('option', { value }, text)))
      select.value = view.filters[name] ?? ''
      return select
    })
  reset.hidden = !active()
  const [one, many] = kind === 'movie' ? ['film', 'films'] : ['série', 'séries']
  return { active, bar: h('.filters', {}, ideas, selects, reset, count), count: (n, more) => { count.textContent = [n.toLocaleString('fr-FR'), n > 1 ? many : one, more && (n > 1 ? `${more}s` : more)].filter(Boolean).join(' ') } }
}

/** À l'ouverture des séries : annonce les nouveaux épisodes de celles qu'on a commencées. */
async function announceEpisodes(token) {
  for (let more = true; more && state;) {
    const next = await api.newEpisodes().catch(() => ({ found: [] }))
    more = next.more
    // Les épisodes de ces séries viennent d'arriver : on sait lesquelles sont vues.
    await refreshSaved()
    if (token === screen) next.found.length ? redrawPosters() : document.querySelector('.catalog')?.renew()
    if (!senior()) showNewEpisodes(next.found, token)
  }
}

function showNewEpisodes(all, token) {
  // Une série regardée en deux versions ne s'annonce que dans la dernière.
  const found = all.filter(f => tracked()[f.item.id])
  if (!found.length || token !== screen || document.querySelector('dialog')) return
  let handled = false // « Voir » ne fait pas oublier les autres séries
  const row = ({ item, episodes }) => {
    const names = episodes.slice(0, 3).map(e => `S${e.season} É${e.number}`).join(', ')
    const more = episodes.length - 3
    const line = h('.new-row', {},
      h('button.new-open', { onclick: () => { handled = true; box.close(); detailsCache.delete(item.key); showDetails(item, { season: episodes[0].season }) } },
        poster(imagesOf(item), shownName([item]), 'series'),
        h('.grow', {}, h('b.clip', {}, shownName([item])),
          h('small', {}, `${episodes.length > 1 ? `${episodes.length} épisodes` : '1 épisode'} · ${names}${more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''}` : ''}`)),
        h('span.go', { 'aria-hidden': 'true' }, '›')),
      h('button.quiet', { title: 'Ne plus annoncer cette série', 'aria-label': `Ne plus suivre ${shownName([item])}`, onclick: async () => {
        await leaveSeries(allOf(item)).catch(e => toast(e.message))
        redrawPosters()
        line.remove()
        if (!box.querySelector('.new-row')) box.close()
      } }, 'Ne plus suivre'))
    return line
  }
  const box = h('dialog.programme.news-box', {
    onclick: e => { if (e.target === box) box.close() },
    onclose: () => {
      box.remove()
      if (handled) return
      all.forEach(f => detailsCache.delete(f.item.key))
      api.announced(all.map(f => f.item.id)).catch(() => {})
    },
  }, h('div', {}, h('.new-head', {}, h('h1', {}, 'Nouveaux épisodes'), h('button.quiet', { 'aria-label': 'Fermer', onclick: () => box.close() }, '✕')),
    h('.new-list', {}, found.map(row))))
  document.body.append(box)
  box.showModal()
}

/** Seules les lignes visibles existent : fluide même avec 100 000 titres. */
function virtualList(list, items, kind, view, cellOf = item => posterCell(item)) {
  const live = kind === 'live'
  const spacer = h('.spacer')
  const cells = new Map()
  let columns, width, height, epgTimer
  list.replaceChildren(spacer)

  function measure() {
    const room = spacer.clientWidth
    const size = Math.max(142, innerWidth / 12) // marge comprise ; un peu plus grand sur un grand écran
    columns = live ? 1 : Math.max(2, Math.floor((room + 14) / size))
    width = live ? room : (room - 14 * (columns - 1)) / columns
    height = live ? 66 : width * 1.5 + 58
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
      const cell = live ? channelCell(items, i) : cellOf(items[i])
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
  /** Met un titre à `top` pixels du haut de la liste. */
  list.show = (index, top) => {
    if (index < 0) return
    list.scrollTop = Math.floor(index / columns) * height - top
    draw()
  }
  list.onscroll = draw
  list.resizer?.disconnect()
  let known = list.clientWidth
  list.resizer = new ResizeObserver(() => {
    if (!spacer.isConnected) return
    if (list.clientWidth !== known) {
      known = list.clientWidth
      const first = Math.round(list.scrollTop / height) * columns // le premier titre visible le reste
      measure()
      list.scrollTop = Math.floor(first / columns) * height
    }
    draw()
  })
  list.resizer.observe(list)
}

function star(item) {
  const on = isFavorite(item)
  const button = h('button.star', { 'aria-pressed': String(on), 'aria-label': `Favori : ${item.name}`, onclick: () => toggleFavorite(item, button) }, on ? '★' : '☆')
  return button
}

/** Le catalogue chargé a pu mettre à jour les favoris et l'historique enregistrés. */
async function refreshSaved() {
  const user = await api.overview()
  if (user && state) Object.assign(state.user, { favorites: user.favorites, recents: user.recents, numbers: user.numbers, actors: user.actors, newWorks: user.newWorks, watched: user.watched, episodes: user.episodes })
}

const isFavorite = item => allOf(item).some(i => state.favorites.has(i.key))

async function toggleFavorite(item, button) {
  const kept = allOf(item).filter(i => state.favorites.has(i.key))
  for (const one of kept.length ? kept : [item]) state.user.favorites = await api.toggleFavorite(bare(one))
  state.favorites = new Set(state.user.favorites.map(f => f.key))
  const on = isFavorite(item)
  button?.setAttribute('aria-pressed', String(on))
  if (button) button.textContent = on ? '★' : '☆'
  return on
}

// --- Numéros de chaînes ---

const numberOf = item => state.user.numbers.find(n => n.item.key === item.key)?.number
/** Numéro d'une chaîne, à côté de son étoile ; un clic le choisit. */
function numberButton(item) {
  const button = h('button.num', { onclick: () => chooseNumber(item) })
  button.draw = () => {
    const number = numberOf(item)
    button.textContent = number ?? 'N°'
    button.classList.toggle('on', Boolean(number))
    button.title = number ? 'Changer le numéro' : 'Donner un numéro à cette chaîne'
    button.setAttribute('aria-label', `${number ? `Numéro ${number}` : 'Donner un numéro'} : ${item.name}`)
  }
  button.draw()
  return button
}

function chooseNumber(item) {
  const { numbers } = state.user
  const now = numberOf(item)
  const field = h('input.number', { inputmode: 'numeric', maxlength: 3, value: now ?? freeNumber(numbers), 'aria-label': 'Numéro de la chaîne' })
  const note = h('p.muted')
  const save = h('button.pill.primary', { type: 'submit' }, 'Enregistrer')
  const check = () => {
    field.value = field.value.replace(/\D/g, '').replace(/^0+/, '')
    const taken = numbers.find(n => n.number === Number(field.value) && n.item.key !== item.key)
    note.textContent = taken ? `Le ${field.value} est déjà sur ${taken.item.name} : il passera sur cette chaîne.` : 'Tapez ensuite ce numéro, depuis n\'importe quel écran ou pendant une chaîne, pour la regarder.'
    save.disabled = !field.value
  }
  const apply = async number => {
    try { state.user.numbers = await api.setNumber(bare(item), number) } catch (e) { return toast(e.message) }
    box.close()
    if (state.tab === 'channels') return showTab('channels', item.key)
    document.querySelectorAll('.num').forEach(b => b.draw?.())
  }
  field.addEventListener('input', check)
  // Clavier AZERTY : la rangée du haut donne les chiffres sans Maj.
  field.addEventListener('keydown', e => {
    const digit = /^Digit/.test(e.code) && !e.ctrlKey && !e.altKey && !e.metaKey && digitOf(e)
    if (!digit) return
    e.preventDefault()
    if (field.value.length - (field.selectionEnd - field.selectionStart) >= 3) return
    field.setRangeText(digit, field.selectionStart, field.selectionEnd, 'end')
    check()
  })
  const box = h('dialog.programme.numbering', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('form', { onsubmit: e => { e.preventDefault(); apply(Number(field.value)) } },
      h('h1', {}, `Numéro de ${item.name}`), field, note,
      h('.row', {}, save,
        now && h('button.pill', { type: 'button', onclick: () => apply(null) }, 'Enlever le numéro'),
        h('button.pill', { type: 'button', onclick: () => box.close() }, 'Annuler'))))
  check()
  document.body.append(box)
  box.showModal()
  field.select()
}

const dial = new Dial({
  numbers: () => state.user.numbers,
  show: said => {
    const place = document.getElementById('dial')
    place.hidden = !said
    if (!said) return
    place.replaceChildren(h('b', {}, said.typed), h('span', {}, said.name ?? (said.missing ? 'Aucune chaîne sur ce numéro' : '')))
    if (said.missing) place.append(h('small', {}, 'Dans Direct, cliquez sur « N° » à côté d\'une chaîne pour lui en donner un.'))
  },
  go: (items, index) => play(items.map(i => entry(i, 'live')), index),
})
addEventListener('keydown', e => {
  if (!state || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.matches?.('input, select') || document.querySelector('dialog[open]')) return
  const digit = digitOf(e)
  if (digit) { e.preventDefault(); dial.type(digit) }
  // Tant qu'un numéro est affiché, Entrée et Échap ne concernent que lui.
  else if (e.key === 'Enter' ? dial.confirm() : e.key === 'Escape' && dial.cancel()) { e.preventDefault(); e.stopImmediatePropagation() }
}, true)

/** Signale les chaînes dont le fournisseur garde les enregistrements. */
const replayIcon = ({ replay }) => replay > 0 && h('span.replay', { role: 'img', title: `Replay : ${replayDays(replay)}`, 'aria-label': `Replay : ${replayDays(replay)}` }, '↺')
const replayDays = days => `${days} jour${days > 1 ? 's' : ''}`

function channelCell(items, index, corner = star) {
  const item = items[index]
  const info = h('.info', {}, h('.clip', {}, item.name))
  const cell = h('.cell.channel', { 'data-key': item.key },
    h('button.open', {
      onclick: () => play(items.map(i => entry(i, 'live')), index),
    }, art(item.image, item.name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()), info), replayIcon(item), numberButton(item), corner(item))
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

/** Avancement d'un film ou d'un épisode : { position, ratio, watched }. */
function progressOf(key) {
  const { positions, durations, watched } = state.user
  const position = positions[key] ?? 0
  return { position, ratio: position && durations[key] ? Math.min(1, position / durations[key]) : 0, watched: !position && Boolean(watched[key]) }
}
const progressBar = ratio => ratio > 0 && h('.progress', { role: 'img', 'aria-label': `Vu à ${Math.round(ratio * 100)} %` }, h('i', { style: `width:${ratio * 100}%` }))

/** @param nextOf épisode à regarder, pour une série à finir */
function posterCell(item, open = openPoster, corner = star, nextOf) {
  const cell = h('.cell.poster', { 'data-key': item.key })
  return redrawn(cell, item, () => posterParts(item, open, corner, nextOf?.()))
}

function posterParts(item, open, corner, next) {
  const all = allOf(item)
  const name = shownName(all)
  const image = poster(imagesOf(item), name, item.kind)
  if (item.kind === 'movie') {
    const { ratio, watched } = filmProgress(item)
    if (watched) image.append(h('.seen', {}, '✓ Vu'))
    else if (ratio) image.append(progressBar(ratio))
  } else if (next) image.append(h('.seen', { title: 'Prochain épisode' }, `▶ S${next.season} É${next.number}`), progressBar(next.ratio) || '')
  else if (finished(trackOf(item), state.user.watched)) image.append(h('.seen', {}, '✓ Vue'))
  const fresh = senior() ? 0 : newCount(trackOfSeries(item), progressOf)
  if (fresh) image.append(h('.neuf', {}, fresh > 1 ? `${fresh} nouveaux` : '1 nouveau'))
  else if (!senior() && isNewWork(all)) image.append(h('.neuf', {}, 'Nouveau'))
  const marks = posterTags(all).join(' · ')
  if (all.length > 1) image.append(h('.mark', {}, marks ? `${marks} ×${all.length}` : `${all.length} versions`))
  else if (marks) image.append(h('.mark', {}, marks))
  return [h('button.open', { onclick: () => open(item) }, image, next ? h('.name.short', {}, name) : h('.name', {}, name),
    next && h('.left', {}, next.left > 1 ? `Reste ${next.left} épisodes` : 'Reste 1 épisode')), corner(item)]
}

/** Série à finir : le prochain épisode, combien il en reste, et une croix pour ceux qui l'abandonnent. */
const todoCell = item => posterCell(item, openPoster, abandon, () => upNext(trackOf(item), progressOf))
const abandon = item => h('button.star.cross', { title: 'Retirer de « Séries à finir »', 'aria-label': `Retirer de « Séries à finir » : ${shownName([item])}`, onclick: async e => {
  const cell = e.currentTarget.closest('.cell')
  const page = document.querySelector('.catalog')
  const place = [...cell.parentElement.children].indexOf(cell)
  try { await leaveSeries(allOf(item)) } catch (x) { return toast(x.message) }
  toast(`« ${shownName([item])} » est retirée et ses nouveaux épisodes ne seront plus annoncés, sauf si vous la reprenez.`, 'Annuler', async () => {
    state.user.episodes = await api.refollow(item.id)
    document.querySelector('.catalog')?.renew()
  })
  page.renew()
  const crosses = page.querySelectorAll('.list .cross')
  crosses[Math.min(place, crosses.length - 1)]?.focus({ preventScroll: true })
} }, '✕')

// --- Guide des programmes (EPG) ---

const MINUTE = 60_000
const GUIDE = { hours: 12, perMinute: 5, row: 66 }
const hour = ms => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** Ce que le fournisseur propose comme programme TV. */
const guideText = ({ step, channels, message }) => ({
  short: 'Fourni par votre serveur', table: 'Fourni par votre serveur',
  xmltv: `Fourni par votre serveur pour ${channels} chaîne${channels > 1 ? 's' : ''}`,
  none: 'Votre fournisseur n\'envoie aucun programme',
  error: `Impossible à lire. ${message ?? ''}`.trim(),
})[step] ?? 'Vérification…'
const freeText = count => (count ? `. Guide gratuit pour ${count} chaîne${count > 1 ? 's françaises' : ' française'}` : '')

/** Nom à montrer dans le guide, où la place manque : « |FR|FHD|= TF1 » devient « TF1 ». */
const guideName = name => name.replace(/^\s*[|[(]\s*(?:[a-z0-9]{2,4}\s*[|\])][\s|[(]*)+[=:>-]*\s*/i, '').trim() || name

function guidePage(catalog) {
  const view = (state.guide ??= { category: catalog.categories[0]?.id ?? '#all' })
  const start = Math.floor(Date.now() / (30 * MINUTE)) * 30 * MINUTE
  const end = start + GUIDE.hours * 60 * MINUTE
  const x = ms => (ms - start) / MINUTE * GUIDE.perMinute
  const width = x(end)
  const select = h('select', { 'aria-label': 'Catégorie' },
    [{ id: '#all', name: 'Toutes les chaînes' }, { id: '#fav', name: 'Favoris' }, ...shownCategories(catalog)]
      .map(c => h('option', { value: c.id, selected: c.id === view.category }, c.name)))
  const times = h('.g-times', { style: `width:${width}px` },
    Array.from({ length: GUIDE.hours * 2 }, (_, i) => h('span', { style: `left:${i * 30 * GUIDE.perMinute}px` }, hour(start + i * 30 * MINUTE))))
  const line = h('.g-now')
  const rows = h('.g-rows', { style: `width:calc(var(--chan) + ${width}px)` }, line)
  const grid = h('.g-grid', {}, h('.g-head', {}, h('.g-corner', {}, new Date(start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })), times), rows)
  const cells = new Map()
  let items, timer

  const jump = minutes => grid.scrollBy({ left: minutes * GUIDE.perMinute, behavior: 'smooth' })
  const toNow = () => grid.scrollTo({ left: Math.max(0, x(Date.now()) - 60), behavior: 'smooth' })
  const tick = () => { line.style.left = `calc(var(--chan) + ${x(Date.now())}px)` }
  tick()
  const clockTimer = setInterval(() => (line.isConnected ? tick() : clearInterval(clockTimer)), 30_000)

  function programmes(index, list) {
    const item = items[index]
    const shown = list.filter(p => p.end > start && p.start < end)
    if (!shown.length) return [h('.g-none', {}, h('span', {}, 'Pas de programme fourni pour cette chaîne'))]
    const now = Date.now()
    requestAnimationFrame(markReminders)
    return shown.map(p => {
      const left = Math.max(0, x(p.start))
      return h(p.start <= now && p.end > now ? 'button.g-show.on' : 'button.g-show', {
        'data-reminder': reminderKey(item, p),
        style: `left:${left}px;width:${Math.max(6, Math.min(width, x(p.end)) - left - 3)}px`,
        title: `${p.title} (${hour(p.start)} – ${hour(p.end)})`, onclick: () => showProgramme(p, items, index),
      }, h('span', {}, h('b', {}, p.title), h('small', {}, `${hour(p.start)} – ${hour(p.end)}`)))
    })
  }

  function row(index) {
    const item = items[index]
    const track = h('.g-track', { style: `width:${width}px` })
    const el = h('.g-row', { style: `top:${index * GUIDE.row}px` },
      h('button.g-chan', { title: `Regarder ${item.name}`, onclick: () => play(items.map(i => entry(i, 'live')), index) },
        art(item.image, guideName(item.name).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()), h('span', {}, guideName(item.name)), replayIcon(item)), track)
    let asked = false
    el.load = async () => {
      if (asked) return
      asked = true
      const list = await api.guide(item.id).catch(() => [])
      track.replaceChildren(...programmes(index, list))
      asks.done++
      if (list.length) asks.found++
      explain()
    }
    return el
  }

  function draw() {
    if (!grid.isConnected) return
    const first = Math.max(0, Math.floor(grid.scrollTop / GUIDE.row) - 2)
    const last = Math.min(items.length, Math.ceil((grid.scrollTop + grid.clientHeight) / GUIDE.row) + 2)
    for (const [i, el] of cells) if (i < first || i >= last) { el.remove(); cells.delete(i) }
    for (let i = first; i < last; i++) if (!cells.has(i)) { const el = row(i); cells.set(i, el); rows.append(el) }
    clearTimeout(timer) // pas de requête pour les chaînes qui ne font que défiler
    timer = setTimeout(() => cells.forEach(el => el.load()), 350)
  }

  // Sans aucun programme, dire pourquoi une bonne fois plutôt que sur chaque ligne.
  const notice = h('p.g-notice', { role: 'status', hidden: true })
  const asks = { done: 0, found: 0 } // chaînes de la catégorie déjà demandées, et celles qui ont un programme
  async function explain() {
    if (asks.found || asks.done < Math.min(4, items.length)) { notice.hidden = true; return }
    const status = await api.guideStatus().catch(() => ({}))
    if (asks.found) return
    notice.hidden = false
    notice.textContent = status.step === 'error' ? `${guideText(status)}.`.replace(/\.\.$/, '.')
      : status.step === 'none' ? "Votre fournisseur n'envoie aucun programme." : "Votre fournisseur n'envoie pas de programme pour ces chaînes. Essayez une autre catégorie."
  }
  setTimeout(async () => {
    if (!grid.isConnected || asks.done || !items.length) return
    notice.hidden = false
    notice.textContent = 'Recherche du programme TV… La première fois, cela peut prendre une minute.'
  }, 2500)

  const empty = h('p.muted.g-empty', {}, "Aucune chaîne ici. Ajoutez des favoris avec l'étoile, dans Direct.")
  function fill() {
    view.category = select.value
    items = view.category === '#all' ? catalog.items : view.category === '#fav'
      ? state.user.favorites.filter(i => i.kind === 'live') : catalog.items.filter(i => i.category === view.category)
    cells.forEach(el => el.remove())
    cells.clear()
    Object.assign(asks, { done: 0, found: 0 })
    notice.hidden = true
    rows.style.height = `${items.length * GUIDE.row}px`
    empty.hidden = items.length > 0
    grid.hidden = !items.length
    grid.scrollTop = 0
    draw()
  }
  select.addEventListener('change', fill)
  grid.addEventListener('scroll', draw)
  new ResizeObserver(draw).observe(grid)
  requestAnimationFrame(() => { fill(); rows.querySelector('.g-chan')?.focus({ preventScroll: true }) })
  requestAnimationFrame(markReminders)
  return h('.epg', {},
    h('.g-bar', {}, h('h1', {}, 'Guide TV'), select, h('button.pill.g-bell', { onclick: showReminders }, icon('bell'), h('span', {}, 'Rappels')),
      h('.row', {}, h('button.pill', { 'aria-label': 'Reculer de deux heures', onclick: () => jump(-120) }, '‹'),
        h('button.pill', { onclick: toNow }, 'Maintenant'),
        h('button.pill', { 'aria-label': 'Avancer de deux heures', onclick: () => jump(120) }, '›'))),
    notice, empty, grid)
}

const reminderKey = (item, programme) => `${item.key}@${programme.start}`

/** Cloches de la grille et compteur du bouton. */
function markReminders() {
  const keys = new Set(state?.user.reminders.map(r => r.key))
  document.querySelectorAll('.g-show').forEach(el => el.classList.toggle('bell', keys.has(el.dataset.reminder)))
  const label = document.querySelector('.g-bell span')
  if (label) label.textContent = keys.size ? `Rappels (${keys.size})` : 'Rappels'
}

async function toggleReminder(reminder) {
  try {
    state.user.reminders = await api.toggleReminder(reminder)
    markReminders()
  } catch (e) { toast(e.message) }
  return state.user.reminders.some(r => r.key === reminder.key)
}

function showReminders() {
  const list = h('.o-list')
  const draw = () => list.replaceChildren(...(state.user.reminders.length ? state.user.reminders.map(r => h('.o-row', {},
    h('span', {}, h('b', {}, r.title), h('small.muted', {}, `${r.item.name} · ${new Date(r.start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })} à ${hour(r.start)}`)),
    h('button.pill', { 'aria-pressed': String(Boolean(r.auto)), title: "La chaîne s'ouvre d'elle-même au début de l'émission", onclick: async () => { await toggleReminder({ ...r, auto: !r.auto }); draw() } }, r.auto ? '✓ Zapper tout seul' : 'Zapper tout seul'),
    h('button.pill', { 'aria-label': `Supprimer : ${r.title}`, onclick: async () => { await toggleReminder(r); draw() } }, 'Supprimer')))
    : [h('p.muted', {}, 'Aucun rappel. Cliquez sur une émission à venir, puis sur « Me prévenir » ou « Zapper tout seul ».')]))
  draw()
  const box = h('dialog.programme', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('div', {}, h('h1', {}, 'Rappels'), list, h('.row', {}, h('button.pill', { onclick: () => box.close() }, 'Fermer'))))
  document.body.append(box)
  box.showModal()
}

/** Zap automatique : le bandeau compte les secondes, et disparaît une fois la chaîne ouverte ou refusée. */
function announceZap(zap) {
  const old = document.querySelector('.announce.zap')
  if (!zap) return old?.remove()
  const { reminder: { title, item }, left } = zap
  const text = `${item.name} s'ouvre dans ${left} s`
  if (old) return void (old.querySelector('small').textContent = text)
  wakeUp()
  document.body.append(h('.announce.zap', { role: 'alert' }, icon('bell'),
    h('div', {}, h('b', {}, title), h('small.muted', {}, text)),
    h('button.pill.primary', { onclick: () => api.endZap(true) }, '▶ Maintenant'),
    h('button.pill', { onclick: () => api.endZap(false) }, 'Rester ici')))
}

/** Bandeau affiché quand une émission commence. */
function announce({ item, title }) {
  const close = () => { banner.remove(); clearTimeout(timer) }
  const banner = h('.announce', { role: 'alert' }, icon('bell'),
    h('div', {}, h('b', {}, title), h('small.muted', {}, `Ça commence sur ${item.name}`)),
    h('button.pill.primary', { onclick: () => { close(); play([entry(item, 'live')], 0) } }, '▶ Regarder'),
    h('button.pill', { onclick: close }, 'Ignorer'))
  const timer = setTimeout(close, 120_000)
  document.body.append(banner)
}

/** État des mises à jour, tenu à jour tant que la page Paramètres est ouverte. */
let update = null
function updateLine() {
  const text = h('span.muted', { role: 'status' })
  const button = h('button.pill')
  const line = h('.row.update', {}, button, text)
  let version = ''
  line.draw = message => {
    const ready = update?.step === 'ready'
    button.textContent = ready ? 'Redémarrer et installer' : 'Rechercher une mise à jour'
    button.classList.toggle('primary', ready)
    button.disabled = update?.step === 'loading'
    text.textContent = ready ? `La version ${update.version} est prête.`
      : update ? `Téléchargement de la version ${update.version}… ${update.percent} %` : message ?? `Vous avez la version ${version}. L'app cherche une mise à jour toutes les heures.`
  }
  button.onclick = async () => {
    if (update?.step === 'ready') return api.installUpdate()
    button.disabled = true
    text.textContent = 'Recherche…'
    try { update = await api.checkUpdate(); line.draw(`Vous avez la dernière version (${version}).`) } catch (e) { line.draw(e.message) }
  }
  api.version().then(v => { version = v.version; update = v.update; line.draw() })
  line.draw('')
  return line
}

/** Ce qui a changé, version par version. */
function showNews(title, list, onRead) {
  const versions = h('.versions', {}, list.map(v => [h('h2', {}, `Version ${v.version}`), h('ul', {}, v.changes.map(c => h('li', {}, c)))]).flat())
  const box = h('dialog.programme.whats-new', {
    onclose: () => { box.remove(); onRead?.() },
    // Un seul bouton : les flèches font défiler le texte.
    onkeydown: e => {
      const step = { ArrowDown: 90, ArrowUp: -90 }[e.key]
      if (step) { e.preventDefault(); versions.scrollBy({ top: step, behavior: 'smooth' }) }
    },
  }, h('div', {}, h('h1', {}, title), versions, h('button.pill.primary', { autofocus: true, onclick: () => box.close() }, 'Compris')))
  document.body.append(box)
  box.showModal()
}

/** Après une mise à jour, une seule fois : le résumé depuis la version d'avant. */
async function welcomeNews() {
  const { list, since } = await api.news()
  if (!list.length) return
  await new Promise(done => showNews(since ? `Ce qui a changé depuis la version ${since.replace(/\.0$/, '')}` : 'Quoi de neuf', list, () => { api.newsRead(); done() }))
}

/** Mise à jour prête : elle ne s'installe que si on le demande. */
function announceUpdate({ version }) {
  const banner = h('.announce.new-version', { role: 'alert' },
    h('div', {}, h('b', {}, `Iptv-Zko ${version} est prête`), h('small.muted', {}, "L'app redémarre pour l'installer. Vous pouvez aussi le faire plus tard, dans Paramètres.")),
    h('button.pill.primary', { onclick: e => { e.currentTarget.disabled = true; api.installUpdate() } }, 'Redémarrer'),
    h('button.pill', { onclick: () => api.postponeUpdate() }, 'Plus tard'))
  document.body.append(banner)
}

function showProgramme(programme, items, index) {
  const item = items[index]
  const reminder = { key: reminderKey(item, programme), item: bare(item), title: programme.title, start: programme.start, end: programme.end }
  const hint = h('small.muted')
  const [remind, zap] = [false, true].map(auto => h('button.pill', { onclick: async () => { await toggleReminder({ ...reminder, auto }); label() } }))
  const label = () => {
    const kept = state.user.reminders.find(r => r.key === reminder.key)
    remind.textContent = kept && !kept.auto ? '✓ Me prévenir' : 'Me prévenir'
    zap.textContent = kept?.auto ? '✓ Zapper tout seul' : 'Zapper tout seul'
    remind.setAttribute('aria-pressed', String(Boolean(kept && !kept.auto)))
    zap.setAttribute('aria-pressed', String(Boolean(kept?.auto)))
    hint.textContent = !kept ? '« Zapper tout seul » : la chaîne s\'ouvre d\'elle-même au début de l\'émission.'
      : kept.auto ? `À ${hour(programme.start)}, la chaîne s'ouvrira toute seule si l'app est ouverte.` : "Le rappel s'affiche si l'app est ouverte à ce moment-là."
  }
  label()
  const box = h('dialog.programme', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('div', {},
      h('h1', {}, programme.title),
      h('p.muted', {}, `${items[index].name} · ${hour(programme.start)} – ${hour(programme.end)} · ${Math.round((programme.end - programme.start) / MINUTE)} min`),
      h('p', {}, programme.description || 'Pas de résumé fourni.'),
      h('.row', {},
        h('button.pill.primary', { onclick: () => { box.close(); play(items.map(i => entry(i, 'live')), index) } }, '▶ Regarder la chaîne'),
        programme.start > Date.now() && remind, programme.start > Date.now() && zap,
        h('button.pill', { onclick: () => box.close() }, 'Fermer')), programme.start > Date.now() && hint))
  document.body.append(box)
  box.showModal()
}

// --- Favoris, reprise et recherche, tous types confondus ---

const KINDS = { live: 'Chaînes', movie: 'Films', series: 'Séries' }
const SHOWN = 60

/** @param first garder la version de film présente dans la liste, comme un favori ; @param corner bouton du coin, l'étoile sinon */
function shelves(items, first, corner) {
  return Object.entries(KINDS).flatMap(([kind, label]) => {
    const all = grouped(items.filter(i => i.kind === kind), first)
    if (!all.length) return []
    const shown = all.slice(0, SHOWN)
    const cells = shown.map((item, i) => (kind === 'live' ? channelCell(shown, i, corner) : posterCell(item, undefined, corner)))
    if (kind === 'live') cells.slice(0, 20).forEach(c => c.loadEpg())
    return [
      h('h2', {}, label, h('small', {}, all.length > SHOWN ? `${SHOWN} affichés sur ${all.length}` : all.length)),
      h(kind === 'live' ? '.shelf.channels' : '.shelf', {}, cells),
    ]
  })
}

function libraryPage(name) {
  const items = state.user[name]
  return h('.page', {},
    h('h1', {}, name === 'favorites' ? 'Favoris' : 'Reprendre'),
    items.length ? shelves(items, true, name === 'recents' ? cross : undefined) : h('p.muted', {}, name === 'favorites'
      ? "Aucun favori. Cliquez sur l'étoile d'un titre pour l'ajouter." : "Rien pour l'instant. Ce que vous regardez apparaîtra ici."))
}

/** Sort un titre de « Reprendre » : un film perd aussi sa position, comme s'il n'avait pas été commencé. */
const cross = item => h('button.star.cross', { title: 'Retirer de « Reprendre »', 'aria-label': `Retirer de « Reprendre » : ${item.kind === 'live' ? item.name : shownName([item])}`, onclick: async e => {
  const cell = e.currentTarget.closest('.cell')
  const place = [...cell.parentElement.children].indexOf(cell)
  const name = item.kind === 'live' ? item.name : shownName(allOf(item))
  try {
    const { removed, ...left } = await api.forget(allOf(item).map(i => i.key))
    Object.assign(state.user, left)
    toast(`« ${name} » est retiré.`, 'Annuler', async () => {
      Object.assign(state.user, await api.restore(removed))
      if (state.tab === 'recents' && !detailsItem) showTab('recents', item.key)
    })
  } catch (x) { return toast(x.message) }
  if (!cell.isConnected) return
  const { parentElement: shelf } = cell
  cell.remove()
  if (!shelf.children.length) return showTab('recents')
  const left = grouped(state.user.recents.filter(i => i.kind === item.kind), true).length
  shelf.previousElementSibling.querySelector('small').textContent = left > SHOWN ? `${shelf.children.length} affichés sur ${left}` : shelf.children.length
  shelf.children[Math.min(place, shelf.children.length - 1)].querySelector('.cross').focus({ preventScroll: true })
} }, '✕')

/** Chaînes numérotées, dans l'ordre, puis les autres favorites. */
function channelsPage() {
  const channels = myChannels(state.user.numbers, state.user.favorites)
  const cells = channels.map((_, i) => channelCell(channels, i))
  cells.slice(0, 40).forEach(c => c.loadEpg())
  return h('.page', {}, h('h1', {}, 'Mes chaînes'), cells.length ? h('.shelf.channels', {}, cells)
    : h('p.muted', {}, "Aucune chaîne préférée. Dans Direct, cliquez sur l'étoile d'une chaîne pour l'ajouter ici, ou sur « N° » pour lui donner un numéro."))
}

/** Acteurs préférés : un clic donne leur filmographie. */
function actorsPage() {
  const { actors } = state.user
  return h('.page', {}, h('h1', {}, 'Mes acteurs'),
    !actors.length && h('p.muted', {}, "Aucun acteur préféré. Ouvrez la page d'un acteur, depuis la fiche d'un film ou la recherche, puis cliquez sur « ☆ Ajouter à mes acteurs »."),
    h('.troupe', {}, actors.map(person => {
      const box = face(person, () => showPerson(person))
      const n = newWorksOf([person]).length
      setCount(box, n, n > 1 ? `${n} nouveaux titres` : '1 nouveau titre')
      return box
    }),
      h('button.face.more', { onclick: () => showTab('search') }, h('.portrait', {}, '+'), h('b', {}, 'Chercher un acteur'))))
}

/** Derniers films et séries ajoutés par le fournisseur. */
function newsPage() {
  const token = screen
  const results = h('.results', {}, h('.spinner'))
  api.latest().then(items => {
    if (token !== screen) return
    results.replaceChildren(...(items.length ? shelves(items)
      : [h('p.muted', {}, "Votre fournisseur n'indique pas les dates d'ajout : impossible de trouver les nouveautés.")]))
    land(results)
  }, e => { if (token === screen) results.replaceChildren(failure(e.message, () => showTab('news'))) })
  return h('.page', {}, h('h1', {}, 'Nouveautés'), results)
}

function searchPage() {
  const token = screen
  const input = h('input', { type: 'search', value: state.query, placeholder: 'Rechercher une chaîne, un film, une série ou un acteur', 'aria-label': 'Rechercher partout' })
  const results = h('.results')
  const faces = h('.faces')
  let catalogs
  let back = left !== null // retour d'une fiche : la sélection va sur son titre, pas dans le champ

  async function run() {
    const query = state.query.trim()
    const actors = findActors(faces, query)
    if (!query) return results.replaceChildren(h('p.muted', {}, 'Tapez un titre, une chaîne ou un acteur pour chercher dans tout le catalogue.'))
    if (!catalogs) {
      results.replaceChildren(h('.spinner'))
      catalogs = Promise.allSettled(Object.keys(KINDS).map(kind => catalogOf(kind)))
    }
    const loaded = await catalogs
    if (token !== screen || query !== state.query.trim()) return
    const found = shelves(loaded.flatMap(c => (!c.value ? [] : c.value.items[0]?.kind === 'live' ? matching(c.value.items, query) : find(c.value.items, query))))
    const failed = loaded.find(c => c.reason)
    const nothing = h('p.muted', {}, nothingFor(query, { looking: mayBeActor(query) }))
    results.replaceChildren(
      ...(failed ? [h('p.error', {}, `Recherche incomplète. ${failed.reason.message}`)] : []),
      ...(found.length ? found : [nothing]))
    if (back) { back = false; land(results) }
    if (found.length) return
    const people = await actors ?? []
    const his = await firstOf(people)
    if (token !== screen || query !== state.query.trim()) return
    if (!his) { nothing.textContent = nothingFor(query, { actors: people }); return }
    results.replaceChildren(h('p.muted', {}, `Films et séries avec ${his.actor.name}`), ...shelves([...his.movie, ...his.series]))
    if (document.activeElement === document.body) land(results)
  }

  const typed = async (text, done) => {
    clearTimeout(timer)
    input.value = state.query = text
    await run()
    if (done) land(results)
  }
  let timer
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); land(results) } })
  input.addEventListener('input', () => { state.query = input.value; clearTimeout(timer); timer = setTimeout(run, 250) })
  run()
  if (!back) requestAnimationFrame(() => input.focus())
  return h('.page', {}, h('.search-line', {}, input, phoneButton(input, typed)), faces, results)
}

// --- Fiche film / série ---

let detailsItem = null

/** Quitte la fiche : on revient sur celle d'avant si on était dans une saga, sinon la sélection revient sur son affiche. */
function leaveDetails() {
  const { item, person, from, back } = detailsItem
  if (!back) nearby.clear()
  if (back) reopen(back, back.person ? from ?? item.key : person ? `person:${person.name}` : `saga:${item.key}`)
  else showTab(state.tab, from ?? item?.key ?? (state.tab === 'actors' ? `person:${person.name}` : null))
}
/** Rouvre une fiche ou la page d'un acteur, telle qu'on l'avait laissée. */
const reopen = (place, focus) => (place.person ? showPerson(place.person, { ...place, focus }) : showDetails(place.item, { ...place, focus }))

/**
 * @param season saison à montrer ; @param drawn films tirés au hasard par « Surprends-moi », celui-ci en tête
 * @param from affiche d'où l'on vient ; @param back fiche d'où l'on vient ; @param focus bouton à sélectionner ; @param like fiche d'une autre version, en attendant la sienne
 */
async function showDetails(item, { season, drawn, from, back, focus, like } = {}) {
  const token = ++screen
  detailsItem = { item, season, drawn, from, back }
  const series = item.kind === 'series'
  const name = cleanName(item.name)
  const why = !back && state.tab === item.kind && state.views[item.kind]?.similar?.because?.get(from ?? item.key) // « Parce que vous avez vu… »
  const page = h(series ? '.fiche.series' : '.fiche')
  const keep = focus ?? (document.activeElement.dataset.id === 'lucky' ? 'lucky' : 'main') // on peut enchaîner les films sans bouger
  root.replaceChildren(page)

  /** Grande image du titre, fondue vers la gauche où se trouve le texte ; à défaut, l'affiche rendue floue. */
  function background(picture, backdrop) {
    const image = (url, name) => { const img = h(`img${name}`, { alt: '', onerror: () => img.remove() }); img.src = url; return img }
    return h('.fond', {}, picture && image(picture, '.flou'), backdrop && image(backdrop, ''))
  }

  /** Résumé en quelques lignes ; s'il est coupé, un bouton l'affiche en entier. */
  function plot(text) {
    const p = h('p.plot', {}, text)
    const more = h('button.more', { hidden: true, onclick: () => {
      const box = h('dialog.programme', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
        h('div', {}, h('p', {}, text), h('.row', {}, h('button.pill.primary', { autofocus: true, onclick: () => box.close() }, 'Fermer'))))
      document.body.append(box)
      box.showModal()
    } }, 'Lire la suite')
    new ResizeObserver(() => { more.hidden = p.scrollHeight <= p.clientHeight + 2 }).observe(p)
    return h('div', {}, p, more)
  }

  function render(details, error) {
    const picture = item.image ?? details?.image
    const rating = details?.rating ?? item.rating
    // Plusieurs versions : le titre est celui du film, et leurs boutons disent le reste.
    const film = indexOf(item.kind)?.of.get(item.key)
    const several = film?.items.length > 1
    const chips = [details?.date?.slice(0, 4) || (several && film.year), details?.duration && readableDuration(details.duration), rating && `★ ${rating}`]
      .filter(Boolean).map(t => h('b.chip', {}, t))
    const actions = h('.row')
    if (!series) {
      const seen = allOf(item).filter(i => progressOf(i.key).watched)
      const { position } = progressOf(item.key)
      const film = () => [filmEntry(item, details?.ext)]
      if (senior()) actions.append(h('button.pill.primary', { 'data-id': 'main', onclick: () => play(film(), 0) }, position ? '▶ Reprendre' : '▶ Regarder'), ...(position ? [h('button.pill', { 'data-id': 'again', onclick: () => play(film(), 0, true) }, '↺ Depuis le début')] : []))
      else actions.append(h('button.pill.primary', { 'data-id': 'main', onclick: () => launch(film(), 0) }, '▶ Lire'),
        h('button.pill', { 'data-id': 'watched', onclick: async () => {
          if (seen.length) for (const i of seen) await setWatched(i.key, false)
          else await setWatched(item.key, true)
          render(details, error)
        } }, seen.length ? 'Marquer comme non vu' : '✓ Marquer comme vu'))
    }
    // En mode senior, une série s'ouvre sur l'épisode à regarder.
    const next = series && senior() && details?.seasons?.length ? nextEpisode(details.seasons, episodeProgress(item)) : null
    if (next) actions.append(h('button.pill.primary', { 'data-id': 'main', onclick: () => {
      const queue = episodeQueue(item, details.seasons)
      play(queue, queue.findIndex(q => q.key === keyOf(next.episode)))
    } }, `▶ ${progressOf(keyOf(next.episode)).position ? 'Reprendre' : 'Regarder'} S${next.season} É${next.episode.number}`))
    const favorite = h('button.pill', { 'data-id': series && !next ? 'main' : 'favorite', onclick: async () => label(await toggleFavorite(item)) })
    const label = on => { favorite.textContent = on ? '★ Retirer des favoris' : '☆ Ajouter aux favoris' }
    label(isFavorite(item))
    actions.append(favorite, ...(senior() ? [] : tasteButtons(item)))
    const preview = !senior() && details?.trailer && h('button.pill', { 'data-id': 'trailer', onclick: () => api.trailer(details.trailer, name.title).catch(e => toast(e.message)) }, 'Bande-annonce')
    if (preview) actions.querySelector('[data-id=main]').after(preview)
    if (drawn?.length > 1) actions.append(h('button.pill.lucky', { 'data-id': 'lucky', onclick: () => {
      const [, ...rest] = drawn
      showDetails(rest[0], { drawn: [...rest, item] })
    } }, icon('dice'), 'Un autre film'))
    const about = [
      h('h1', {}, several ? film.title : name.title),
      h('.chips', {}, !several && name.tags.map(t => h('b.chip.strong', {}, t)), chips, series && airingChip(details), details?.genre && h('span', {}, details.genre)),
      why && h('p.because', {}, why),
      !series && viewing(item), !series && endsAt(details), !senior() && versionBar(details), !series && actions,
      details?.plot && plot(details.plot),
      !series && details?.director && h('p.muted.clip', {}, `Réalisation : ${details.director}`),
      series && actions,
      // Un film reste lisible même si sa fiche ne se charge pas.
      error ? h('.row', {}, h('span.muted', {}, `Fiche indisponible. ${error}`), h('button.pill', { onclick: () => showDetails(item, detailsItem) }, 'Réessayer')) : !details && h('.spinner'),
    ]
    const focused = page.contains(document.activeElement) ? document.activeElement.dataset.id : keep
    const others = !series && !senior() && sagaRow()
    const cast = senior() ? null : castRow(details, item)
    page.classList.toggle('with-saga', Boolean(others || (cast && !cast.hidden)))
    page.replaceChildren(background(picture, details?.backdrop),
      h('button.retour', { 'aria-label': 'Retour', onclick: leaveDetails }, icon('back')),
      h('.corps', {}, h('.presentation', {}, poster([picture, ...imagesOf(item)], shownName(allOf(item)), item.kind), h('.about', {}, about)), series ? details?.seasons && episodes(details, picture) : null, cast, others, near))
    lookAlike(details)
    ;(page.querySelector(`[data-id="${focused}"]`) ?? page.querySelector('[data-id=main]')).focus()
  }

  /** « Terminée en 2013 », « Saison 3 annoncée »… ; rien tant qu'on n'est pas sûr. */
  function airingChip(details) {
    if (!details?.seasons) return null
    const chip = h('b.chip.airing', { hidden: true })
    const show = text => { chip.textContent = text ?? ''; chip.hidden = !text }
    if (airingCache.has(item.key)) show(airingCache.get(item.key))
    else {
      const { title, year } = readFilm(item.name, item.year || 0)
      const owned = Math.max(0, ...details.seasons.map(s => s.number))
      api.airing({ title, year: Number(details.date?.slice(0, 4)) || year, tmdb: details.tmdb ?? item.tmdb, owned })
        .then(text => { airingCache.set(item.key, text); show(text) }, () => {}) // sans réponse, la fiche se passe de cette étiquette
    }
    return chip
  }

  /** Les versions de ce titre ; celle qu'on choisit donne la qualité à proposer d'abord pour les autres. */
  function versionBar(details) {
    const index = indexOf(item.kind)
    const choices = index ? versions(item, index) : []
    const mine = choices.find(v => v.item.key === item.key)
    return choices.length > 1 && h('.choices', { role: 'group', 'aria-label': 'Version' }, choices.map(v => {
      const on = v.item.key === item.key
      return h('button.pill', { 'aria-pressed': String(on), 'data-id': on ? 'version' : null, onclick: () => {
        if (on) return
        // Une série prise en VOSTFR plutôt qu'en VF ne dit rien de la qualité qu'on préfère.
        if (!series || v.language === mine.language) {
          state.user.quality = v.quality
          api.setQuality(v.quality).catch(() => {})
        }
        showDetails(v.item, { ...detailsItem, focus: 'version', like: details && { ...details, seasons: null } })
      } }, v.label)
    }))
  }

  /** Les films de la même saga ; pour les plus connues, dans l'ordre des sorties ou dans celui de l'histoire, au choix. */
  function sagaRow() {
    const line = sagaLine(item)
    if (!line) return titleRow('Dans la même saga', films() ? saga(item, films(), state.user.quality) : [])
    const label = `Dans la même saga\u00A0: ${line.name}`
    if (!line.story) return titleRow(label, line.released.filter(i => i.key !== item.key))
    const row = titleRow(label, line.released)
    const list = row.querySelector('.saga-list')
    const show = () => {
      const story = state.user.storyOrder
      list.replaceChildren(...(story ? [...line.story, ...line.loose] : line.released).map((i, n) => titleCard(i, story && n < line.story.length ? n + 1 : null)))
      for (const b of orders.children) b.setAttribute('aria-pressed', String((b.dataset.id === 'story') === story))
      // Sa place dans la saga d'abord, avec les films d'avant et d'après.
      requestAnimationFrame(() => {
        const mine = list.querySelector('.here')
        if (!list.contains(document.activeElement)) list.scrollLeft = mine.offsetLeft - (list.clientWidth - mine.offsetWidth) / 2
      })
    }
    const order = (id, text) => h('button.pill', { 'data-id': id, onclick: () => {
      state.user.storyOrder = id === 'story'
      api.setStoryOrder(state.user.storyOrder).catch(() => {})
      show()
    } }, text)
    const orders = h('.choices', { role: 'group', 'aria-label': 'Ordre des films' }, order('released', 'Ordre de sortie'), order('story', "Ordre de l'histoire"))
    row.querySelector('h2').replaceWith(h('.saga-head', {}, h('h2', {}, label), orders))
    show()
    return row
  }

  /** Rangée d'affiches vers d'autres fiches ; `Échap` ramène ici. */
  const titleRow = (label, list) => list.length > 0 && h('.saga', {}, h('h2', {}, label), h('.saga-list', {}, list.map(i => titleCard(i))))

  /** @param number place dans l'histoire de la saga */
  function titleCard(i, number) {
    const here = detailsItem
    const same = i.key === item.key
    const open = () => (same ? page.querySelector('[data-id=main]').focus() : showDetails(i, { back: here }))
    return redrawn(h(same ? 'button.saga-film.here' : 'button.saga-film', { 'data-id': `saga:${i.key}`, 'aria-current': same ? 'true' : null, onclick: open }), i, () => {
        const film = indexOf(i.kind)?.of.get(i.key)
        const title = film ? film.title : shownName([i])
        const image = poster(imagesOf(i), shownName(film ? film.items : [i]), i.kind)
        const { ratio, watched } = i.kind === 'movie' ? filmProgress(i) : { watched: finished(trackOf(i), state.user.watched) }
        if (watched) image.append(h('.seen', {}, i.kind === 'movie' ? '✓ Vu' : '✓ Vue'))
        else if (ratio) image.append(progressBar(ratio))
        if (number) image.append(h('.rank', {}, number))
        return [image, h('b', {}, title), h('small.muted', {}, same ? 'Ce film' : (film || i).year || '')]
    })
  }

  /** Titres semblables : cherchés une fois la fiche affichée, et gardés pour quand on y revient. */
  const near = h('.near')
  function lookAlike(details) {
    const show = list => {
      const row = titleRow(series ? 'Séries similaires' : 'Films similaires', list)
      if (!row) return
      near.replaceChildren(row)
      page.classList.add('with-saga')
    }
    const kept = !senior() && nearby.get(item.key)
    if (kept) return show(kept)
    if (near.asked || !details || senior()) return
    near.asked = true
    alikeTo(item, details, () => token === screen).then(list => {
      if (token !== screen) return
      nearby.set(item.key, list)
      show(list)
    }, () => {})
  }

  /** « Se termine à 22:47 », tenu à jour tant que la fiche est affichée. */
  function endsAt(details) {
    const { position } = progressOf(item.key)
    const total = secondsOf(details?.duration) || state.user.durations[item.key] || 0
    if (total <= position) return null
    const line = h('p.muted.ends')
    const tell = () => { line.textContent = `Se termine à ${hour(Date.now() + (total - position) * 1000)} si vous le ${position ? 'reprenez' : 'lancez'} maintenant` }
    tell()
    const timer = setInterval(() => (line.isConnected ? tell() : clearInterval(timer)), 15_000)
    return line
  }

  /** Saisons, puis les épisodes en vignettes, ouverts sur celui à regarder. */
  function episodes({ seasons, fresh = [], backdrop }, picture) {
    if (!seasons.length) return h('p.muted.empty', {}, 'Aucun épisode disponible.')
    const queue = episodeQueue(item, seasons)
    const place = h('.saisons')
    /** Ses clés, dans cette version et dans celles où il a été vu : on l'oublie partout à la fois. */
    const everywhere = (e, number) => [keyOf(e), ...(elsewhere(item).get(`${number}-${e.number}`) ?? [])]

    function card(e, number) {
      const key = keyOf(e)
      const { position, ratio, watched } = episodeProgress(item)(e, number)
      const image = poster([e.image, backdrop, picture], name.title, 'series')
      image.append(h('b.number', {}, e.number))
      if (!watched && !position && fresh.includes(`${number}-${e.number}`)) image.append(h('span.badge', {}, 'Nouveau'))
      if (ratio) image.append(progressBar(ratio))
      const mark = async () => {
        if (!watched) await setWatched(key, true, item)
        else await setAllWatched(everywhere(e, number), false, item)
        const updated = card(e, number)
        line.replaceWith(updated)
        return updated
      }
      const line = h(watched ? '.episode.watched' : '.episode', {},
        h('button.open', { onclick: () => launch(queue, queue.findIndex(q => q.key === key)) }, image,
          h('b.clip', {}, episodeTitle(e.title, e.number)),
          h('small.muted', {}, watched ? 'Vu' : position ? `Arrêté à ${clock(position)}` : e.duration ? readableDuration(e.duration) : `Épisode ${e.number}`)),
        h('button.check', {
          'aria-pressed': String(watched), title: watched ? 'Marquer comme non vu' : 'Marquer comme vu', 'aria-label': `Vu : ${e.title}`,
          onclick: async () => (await mark()).querySelector('.check').focus(),
        }, '✓'))
      episodeMenus.set(line, at => quickBox(at, `S${number} É${e.number} · ${episodeTitle(e.title, e.number)}`, close => [
        h('button.pill.primary', { autofocus: true, onclick: () => { close(); launch(queue, queue.findIndex(q => q.key === key)) } }, `▶ ${position ? `Reprendre à ${clock(position)}` : 'Lire'}`),
        h('button.pill', { onclick: async () => { close(); (await mark()).querySelector('.open').focus() } }, watched ? 'Marquer comme non vu' : '✓ Marquer comme vu'),
        h('button.pill', { onclick: () => { close(); reach(item, seasons, e, () => { if (place.isConnected) draw(number, null, e) }) } }, "J'en suis là", h('small', {}, "Les épisodes d'avant passent en vus")),
      ]))
      return line
    }

    function draw(number, focus, chosen) {
      const progress = episodeProgress(item)
      const next = nextEpisode(seasons, progress)
      const current = seasons.find(s => s.number === number) ?? seasons.find(s => s.number === next.season)
      const cards = current.episodes.map(e => card(e, current.number))
      const list = h('.episodes', { onwheel: e => {
        // La molette fait défiler les vignettes, puis la page une fois au bout.
        const before = list.scrollLeft
        list.scrollLeft += e.deltaY
        if (list.scrollLeft !== before) e.preventDefault()
      } }, cards)
      const keys = current.episodes.map(keyOf)
      const seen = current.episodes.every(e => progress(e, current.number).watched)
      const whole = h('button.pill.whole', { 'data-id': 'saison-vue', 'aria-pressed': String(seen), onclick: async () => {
        if (await setAllWatched(seen ? current.episodes.flatMap(e => everywhere(e, current.number)) : keys, !seen, item)) draw(current.number, 'saison-vue')
      } }, seen ? 'Marquer la saison comme non vue' : '✓ Marquer la saison comme vue')
      place.replaceChildren(h('.season-line', {}, h('.seasons', {}, seasons.map(s => h(s === current ? 'button.pill.primary' : 'button.pill', {
        'data-id': `saison${s.number}`, onclick: () => { season = detailsItem.season = s.number; draw(s.number, `saison${s.number}`) },
      }, `Saison ${s.number}`))), h('small.muted.tip', {}, "Clic droit sur un épisode : « J'en suis là »"), whole), list)
      const first = cards[Math.max(0, current.episodes.indexOf(next.episode))]
      first.querySelector('.open').dataset.id = 'next'
      requestAnimationFrame(() => {
        list.scrollLeft = first.offsetLeft - list.firstChild.offsetLeft
        place.querySelector('.seasons .primary').scrollIntoView({ inline: 'nearest', block: 'nearest' })
        const now = document.activeElement
        // L'épisode à regarder est sélectionné, sauf si on a déjà bougé ; en mode senior, le gros bouton le lance déjà.
        if (focus) place.querySelector(`[data-id="${focus}"]`).focus()
        else if (chosen) cards[current.episodes.indexOf(chosen)].querySelector('.open').focus({ preventScroll: true })
        else if (now === document.body || now.dataset.id === 'main' && !senior()) first.querySelector('.open').focus({ preventScroll: true })
      })
    }
    draw(season)
    return place
  }

  let shown = detailsCache.get(item.key)
  render(shown ?? like) // affiché tout de suite, la fiche complète suivra
  // Ouverte depuis les favoris, avant l'arrivée du catalogue : versions et saga s'ajoutent ensuite.
  if (!indexOf(item.kind)) catalogOf(item.kind).then(() => { if (token === screen) render(shown) }, () => {})
  if (shown) return openedTitle(item)
  try {
    const details = await api.details(item.kind, item.id)
    detailsCache.set(item.key, details)
    shown = details
    if (token !== screen) return
    render(details)
    openedTitle(item)
  } catch (e) {
    if (token === screen) render(null, e.message)
  }
}

const detailsCache = new Map()
const nearby = new Map() // titres semblables de chaque fiche ouverte, jusqu'au retour à la liste

// --- Acteurs (voir actors.js) ---

/** Photo ronde d'un acteur ; ses initiales en attendant, ou s'il n'en a pas. */
function portrait({ name, photo }) {
  const box = h('.portrait', {}, h('span', {}, initials(name)))
  if (photo) {
    const img = h('img', { alt: '' })
    box.append(img)
    loadPhoto(img, photo)
  }
  return box
}

const photos = { busy: 0, waiting: [] }
/** Quatre photos à la fois, et avec patience : Wikimedia refuse un moment ceux qui demandent trop vite. */
function loadPhoto(img, url) {
  const next = () => { while (photos.busy < 4 && photos.waiting.length) { photos.busy++; photos.waiting.shift()() } }
  const addresses = [url, url, url, otherPhoto(url)]
  let tried = 0
  const go = () => { img.src = addresses[tried] }
  const over = () => { photos.busy--; next() }
  img.onload = over
  img.onerror = () => {
    over()
    if (++tried === addresses.length) return img.remove()
    setTimeout(() => { photos.waiting.push(go); next() }, 1200 * tried)
  }
  photos.waiting.push(go)
  next()
}

/** Bouton d'un acteur : sa photo et son nom. */
const face = (person, onclick) => h('button.face', { 'data-id': `person:${person.name}`, onclick }, portrait(person), h('b', {}, person.name))

const castCache = new Map()
const airingCache = new Map()
/** Les acteurs, sous la fiche d'un titre : leurs noms tout de suite, leurs photos ensuite. */
function castRow(details, item) {
  if (!details) return null
  const token = screen
  const list = h('.cast-list')
  const row = h('.cast', {}, h('h2', {}, 'Acteurs'), list)
  const draw = people => {
    const id = list.contains(document.activeElement) && document.activeElement.dataset.id
    row.hidden = !people.length
    list.replaceChildren(...people.map(person => face(person, () => showPerson(person, { back: detailsItem }))))
    if (id) list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  }
  const kept = castCache.get(item.key)
  draw(kept ?? castNames(details.cast).map(name => ({ id: null, name, photo: null })))
  if (!kept) api.cast({ cast: details.cast, tmdb: details.tmdb ?? item.tmdb, series: item.kind === 'series' }).then(people => {
    castCache.set(item.key, people)
    if (token === screen && row.isConnected) draw(people)
  }, () => {}) // sans Internet hors du fournisseur, les noms suffisent
  return row
}

const mayBeActor = query => query.trim().length > 2
/** Rien de ce nom ; `looking` : reste à voir si c'est un acteur ; `actors` : c'en est un, sans titre dans le catalogue. */
const nothingFor = (query, { looking, actors } = {}) => (looking ? `Aucun titre pour « ${query} ». Recherche parmi les acteurs…`
  : actors?.length ? 'Aucun de ses titres dans votre catalogue. Choisissez l\'acteur pour voir toute sa filmographie.' : `Aucun résultat pour « ${query} ».`)

/** Acteurs trouvés pour une recherche, au-dessus des titres ; null si la recherche a changé entre-temps. */
async function findActors(row, query) {
  const asked = row.asked = query.trim()
  if (!mayBeActor(asked)) { row.replaceChildren(); return [] }
  row.querySelector('p')?.remove()
  await new Promise(done => setTimeout(done, 350))
  if (row.asked !== asked) return null
  const found = await api.people(asked).catch(() => [])
  if (row.asked !== asked) return null
  row.replaceChildren(...found.map(p => h('button.pill.found', { onclick: () => showPerson(p) }, portrait(p), p.name)))
  return found
}

/** Titres d'un acteur dans le catalogue, une version de chacun, et ceux qui n'y sont pas. `sure` : un titre où il joue. */
async function ofActor(person, kinds = ['movie', 'series'], sure) {
  const [works, ...lists] = await Promise.allSettled([person.id ? api.works(person.id) : [], ...kinds.map(k => catalogOf(k))])
  const catalogs = Object.fromEntries(kinds.flatMap((k, i) => (lists[i].value ? [[k, titles(lists[i].value)]] : [])))
  const found = filmography(works.value ?? [], person.name, catalogs)
  // Le titre dont on vient en fait partie, même si la base ne le sait pas.
  const own = sure && catalogs[sure.kind]?.index.of.get(sure.key)
  if (own && !found[sure.kind].includes(own)) found[sure.kind].unshift(own)
  const one = kind => found[kind].flatMap(film => (state.user.grouped ? oneEach(film.items, catalogs[kind].index, { quality: state.user.quality }) : film.items))
  return { movie: one('movie'), series: one('series'), missing: found.missing, error: works.reason, waiting: lists.find(l => l.reason)?.reason }
}

/** Titres du premier de ces acteurs que le catalogue connaisse ; null s'il n'y en a pas parmi les plus connus. */
async function firstOf(actors, kinds) {
  for (const actor of actors.slice(0, 3)) {
    const his = await ofActor(actor, kinds).catch(() => null)
    if (his && his.movie.length + his.series.length) return { ...his, actor }
  }
  return null
}

const ACTORS_EVERY = 12 * 3600_000
/** Cherche si le catalogue a de nouveaux titres des acteurs préférés, deux fois par jour. Rend vrai s'il y a quelque chose à annoncer. */
async function watchActors(user) {
  const mine = () => state === user
  if (!mine() || !user.user.actors.length) return false
  const news = await api.actorNews()
  const now = Date.now()
  const late = now - news.at > ACTORS_EVERY
  const known = Object.fromEntries(user.user.actors.flatMap(a => (news.known[actorKey(a)] ? [[actorKey(a), news.known[actorKey(a)]]] : [])))
  const wanted = user.user.actors.filter(a => late || !known[actorKey(a)])
  if (!wanted.length) return false
  const pending = [...news.pending]
  // Un serveur lent met plus de temps que ça à rendre ses listes : comparer les anciennes ferait attendre l'annonce jusqu'à demain.
  await Promise.all(['movie', 'series'].map(async kind => { await catalogOf(kind); await api.updated(kind) }))
  if (!mine()) return false
  const [movies, series] = await Promise.all([catalogOf('movie'), catalogOf('series')])
  if (!mine()) return false
  const lists = { movie: titles(movies), series: titles(series) }
  for (const actor of wanted) {
    let works
    // Sans réponse, on ne sait pas ce qui est nouveau : ce sera pour la prochaine fois.
    try { works = actor.id ? await api.works(actor.id) : [] } catch { continue }
    if (!mine()) return false
    const found = newWorks(known[actorKey(actor)], filmography(works, actor.name, lists), (news.at || now) / 1000 - 3 * 86_400)
    known[actorKey(actor)] = found.known
    for (const { kind, film } of found.fresh) {
      const same = pending.find(p => film.items.some(i => i.key === p.item.key))
      if (same) { if (!same.actors.includes(actor.name)) same.actors.push(actor.name); continue }
      pending.push({ actors: [actor.name], item: bare(oneEach(film.items, lists[kind].index, { quality: state.user.quality })[0]) })
    }
  }
  const added = pending.filter(p => !news.pending.includes(p))
  const unopened = [...(await api.actorNews()).unopened.filter(n => !added.some(a => a.item.key === n.item.key)), ...added].slice(-50)
  await api.setActorNews({ at: late ? now : news.at, known, pending: pending.slice(-20), unopened })
  if (mine()) state.user.newWorks = unopened
  return pending.length > 0
}

/** Sur l'accueil : annonce les nouveaux titres des acteurs préférés, une seule fois. */
async function announceWorks() {
  const token = screen
  const news = await api.actorNews().catch(() => null)
  const found = news?.pending.filter(p => p.actors.some(name => state.user.actors.some(a => a.name === name))) ?? []
  if (!found.length || senior() || token !== screen || state?.tab !== 'home' || document.querySelector('dialog')) return
  let left = [] // en ouvrir un garde les autres pour le retour
  const box = h('dialog.programme.news-box', {
    onclick: e => { if (e.target === box) box.close() },
    onclose: () => { box.remove(); api.setActorNews({ at: news.at, known: news.known, pending: left }).catch(() => {}) },
  }, h('div', {}, h('.new-head', {}, h('h1', {}, 'Du nouveau avec vos acteurs'), h('button.quiet', { 'aria-label': 'Fermer', onclick: () => box.close() }, '✕')),
    h('.new-list', {}, found.map(({ actors, item }) => h('.new-row', {}, h('button.new-open', { onclick: () => { left = found.filter(p => p.item !== item); box.close(); openPoster(item) } },
      poster(imagesOf(item), shownName([item]), item.kind),
      h('.grow', {}, h('b.clip', {}, shownName([item])), h('small.clip', {}, `${item.kind === 'series' ? 'Série' : 'Film'} avec ${new Intl.ListFormat('fr').format(actors)}`)),
      h('span.go', { 'aria-hidden': 'true' }, '›')))))))
  document.body.append(box)
  box.showModal()
}

/** Page d'un acteur : ses titres dans le catalogue, puis le reste de sa filmographie. */
async function showPerson(person, { back, focus } = {}) {
  const token = ++screen
  detailsItem = { person, back }
  const here = detailsItem
  const note = h('p.muted', {}, 'Recherche de sa filmographie…')
  const star = h('button.pill', { onclick: async () => { state.user.actors = await api.toggleActor(person); label() } })
  const loved = () => state.user.actors.some(a => samePerson(a, person))
  const label = () => { star.textContent = loved() ? '★ Retirer de mes acteurs' : '☆ Ajouter à mes acteurs' }
  label()
  const head = h('.identity', {}, portrait(person), h('div', {}, h('h1', {}, person.name), note, star))
  const body = h('.results', {}, h('.spinner'))
  root.replaceChildren(h('.fiche.person', {}, h('button.retour', { 'aria-label': 'Retour', onclick: leaveDetails }, icon('back')), h('.filmo', {}, head, body)))
  root.querySelector('.retour').focus({ focusVisible: false })
  // Nom donné par le fournisseur seul : on cherche de qui il s'agit.
  let lost = false
  if (!person.id) {
    const found = (await api.people(person.name).catch(() => { lost = true; return [] })).find(p => plain(p.name) === plain(person.name))
    if (token !== screen) return
    if (found) {
      person = here.person = { ...found, name: person.name }
      head.firstChild.replaceWith(portrait(person))
    }
  }
  if (loved()) api.renewActor(person).then(actors => { state.user.actors = actors; label() }, () => {})
  const { movie, series, missing, error } = await ofActor(person, undefined, back?.item)
  if (token !== screen) return
  // Ses nouveaux titres ne sont plus à compter, leurs affiches restent signalées ici. Sans sa filmographie, ils n'y sont pas : on les compte encore.
  const fresh = error || lost ? [] : newWorksOf([person])
  if (fresh.length) {
    fresh.forEach(n => seeing.add(n.item.key))
    api.openedWorks({ actor: person.name }).then(left => { state.user.newWorks = left }, () => {})
  }
  const count = (n, one, many) => n > 0 && `${n} ${n > 1 ? many : one}`
  const mine = [count(movie.length, 'film', 'films'), count(series.length, 'série', 'séries')].filter(Boolean).join(' et ')
  note.textContent = mine ? `${mine} dans votre catalogue` : 'Aucun titre dans votre catalogue'
  const shelf = (label, items) => (items.length ? [h('h2', {}, label, h('small', {}, items.length)), h('.shelf', {}, items.map(i => posterCell(i, item => openPoster(item, here))))] : [])
  body.replaceChildren(...shelf('Films', movie), ...shelf('Séries', series),
    ...(missing.length ? [h('h2', {}, 'Le reste de sa filmographie', h('small', {}, missing.length)), h('p.muted', {}, 'Ces titres ne sont pas chez votre fournisseur, ou sous un autre nom.'),
      h('ul.absent', {}, missing.map(w => h('li', {}, h('b', {}, w.title), h('small.muted', {}, [w.year || '', w.series && 'série'].filter(Boolean).join(' · ')))))] : []),
    ...(error || lost ? [h('.row', {}, h('span.muted', {}, 'Sa filmographie complète est indisponible pour le moment.'), h('button.pill', { onclick: () => showPerson(person, here) }, 'Réessayer'))] : []),
    ...(person.id ? [h('p.source', {}, 'Filmographie : Wikidata. Photos : Wikimedia Commons.')] : []))
  const target = focus && body.querySelector(`[data-key="${CSS.escape(focus)}"] .open`)
  const now = document.activeElement
  if (target) target.focus()
  else if (now === document.body || now.matches('.retour')) (body.querySelector('.open') ?? star).focus({ preventScroll: true })
}

// --- Lecture ---

const bare = ({ plain: _, ...item }) => item
const entry = (item, type) => ({ type, id: item.id, ext: item.ext, key: item.key, title: type === 'live' ? item.name : shownName([item]), item: bare(item) })
/** Un film, avec ses autres versions : on peut en changer sans quitter la vidéo. `ext` : le format lu sur sa fiche. */
function filmEntry(item, ext) {
  const film = entry({ ...item, ext: item.ext ?? ext }, 'movie')
  const others = films() ? versions(item, films()) : []
  return { ...film, versions: others.map(({ item: i, label, quality }) => ({ label, quality, ...(i.key === item.key ? film : entry(i, 'movie')) })) }
}

async function play(queue, index, restart = false) {
  try {
    await api.play(queue, index, restart)
    if (queue[index].type === 'series') await settle(queue[index].item)
  } catch (e) { toast(e.message) }
}

/** Lance un film ou un épisode ; s'il a été commencé, demande d'abord où reprendre. */
function launch(queue, index) {
  const { key, title } = queue[index]
  const { position, ratio } = progressOf(key)
  if (!position || senior()) return play(queue, index)
  const choose = restart => () => { box.close(); play(queue, index, restart) }
  const box = h('dialog.programme.resume', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('div', {},
      h('h1', {}, title),
      h('p.muted', {}, `Vous vous étiez arrêté à ${clock(position)}.`), progressBar(ratio),
      h('button.pill.primary', { onclick: choose(false), autofocus: true }, `▶ Reprendre à ${clock(position)}`),
      h('button.pill', { onclick: choose(true) }, '↺ Depuis le début')))
  document.body.append(box)
  box.showModal()
}

async function setWatched(key, on, item) {
  try {
    state.user.episodes = await api.setWatched(key, on, item && bare(item))
    if (on && item) await settle(item)
  } catch (e) { return toast(e.message) }
  if (on) { state.user.watched[key] = Date.now(); delete state.user.positions[key] } else delete state.user.watched[key]
}

/** Plusieurs épisodes d'un coup ; rend vrai si c'est fait. */
async function setAllWatched(keys, on, item) {
  try {
    state.user.episodes = await api.setSeasonWatched(keys, on, bare(item))
    if (on) await settle(item)
  } catch (e) { return toast(e.message) }
  for (const key of keys) {
    if (on) { state.user.watched[key] = Date.now(); delete state.user.positions[key] } else delete state.user.watched[key]
  }
  return true
}

/** « J'en suis là » : les épisodes d'avant passent en vus, ceux d'après ne le sont plus. `redraw` : l'écran à remettre à jour. */
async function reach(item, seasons, episode, redraw) {
  const all = seasons.flatMap(s => s.episodes.map(e => ({ e, code: `${s.number}-${e.number}`, season: s.number })))
  const at = all.findIndex(a => a.e === episode)
  const others = elsewhere(item)
  const keys = list => list.flatMap(a => [keyOf(a.e), ...(others.get(a.code) ?? [])])
  try {
    const { previous, ...now } = await api.reach({ before: all.slice(0, at).map(a => keyOf(a.e)), here: keys([all[at]]), after: keys(all.slice(at + 1)) }, bare(item))
    Object.assign(state.user, now)
    const left = await settle(item)
    toast(`C'est noté : vous en êtes à S${all[at].season} É${episode.number}.`, 'Annuler', async () => {
      Object.assign(state.user, await api.unreach(previous))
      for (const id of left) state.user.episodes = await api.refollow(id)
      redraw()
    })
  } catch (e) { return toast(e.message) }
  redraw()
}

const keyOf = episode => `episode:${episode.id}`
/** Toute la série : le dernier épisode d'une saison enchaîne sur la suivante. */
const episodeQueue = (item, seasons) => seasons.flatMap(s => s.episodes.map(e => {
  const label = `S${s.number} É${e.number} · ${episodeTitle(e.title, e.number)}`
  return { type: 'series', id: e.id, ext: e.ext, key: keyOf(e), label, title: `${cleanName(item.name).title} · ${label}`, item: bare(item) }
}))

// --- Menu rapide ---

const onShow = new WeakMap() // affiche à l'écran → { item, draw }

/** Remplit une affiche, et garde de quoi la redessiner sur place quand son titre change d'état. */
function redrawn(cell, item, parts) {
  const draw = () => {
    const focused = cell !== document.activeElement && cell.contains(document.activeElement)
    cell.replaceChildren(...parts().filter(Boolean))
    if (focused) cell.querySelector('.open')?.focus({ preventScroll: true })
  }
  onShow.set(cell, { item, draw })
  draw()
  return cell
}

/** Un titre a été vu, commencé ou mis en favori sans passer par sa fiche. */
function redrawPosters() {
  document.querySelector('.catalog')?.renew()
  for (const cell of document.querySelectorAll('.poster, .saga-film')) onShow.get(cell)?.draw()
}

// Clic droit sur une affiche, ou touche Menu du clavier.
addEventListener('contextmenu', e => {
  if (senior()) return // un clic droit fait par erreur n'ouvre rien
  const episode = e.target.closest?.('.episode')
  if (episodeMenus.has(episode) && !document.querySelector('dialog[open]')) {
    e.preventDefault()
    return episodeMenus.get(episode)(e)
  }
  const cell = e.target.closest?.('.poster, .saga-film')
  if (!cell || !onShow.has(cell) || document.querySelector('dialog[open]')) return
  e.preventDefault()
  quickMenu(onShow.get(cell).item, cell, e)
})

const episodeMenus = new WeakMap() // vignette d'un épisode → de quoi ouvrir son menu

/** Petit menu à l'endroit du clic ; `parts` reçoit de quoi le fermer et donne ses boutons. */
function quickBox({ clientX, clientY }, title, parts) {
  const box = h('dialog.programme.quick', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() }, oncontextmenu: e => { e.preventDefault(); if (e.target === box) box.close() } },
    h('div', {}, h('b', {}, title), parts(() => box.close())))
  document.body.append(box)
  box.showModal()
  const { width, height } = box.getBoundingClientRect()
  box.style.left = `${Math.max(12, Math.min(clientX, innerWidth - width - 12))}px`
  box.style.top = `${Math.max(12, Math.min(clientY, innerHeight - height - 12))}px`
  return box
}

/** Lire, marquer comme vu, favori, avis et bande-annonce, sans ouvrir la fiche. */
function quickMenu(item, cell, at) {
  const series = item.kind === 'series'
  const one = startedOf(item) // la version déjà commencée
  const { position } = series ? {} : progressOf(one.key)
  const drop = cell.querySelector('.cross') // « Reprendre » et « Séries à finir » savent aussi retirer un titre
  let details = detailsCache.get(one.key), failed, wanted
  const loaded = details ? Promise.resolve(details) : api.details(one.kind, one.id).then(d => { detailsCache.set(one.key, details = d) }, e => { failed = e.message }).then(() => { draw(); return details })

  const nextOf = () => (details?.seasons.length ? nextEpisode(details.seasons, episodeProgress(one)) : null)
  const keys = () => details.seasons.flatMap(s => s.episodes.map(keyOf))
  const allSeen = () => { const progress = episodeProgress(one); return keys().length > 0 && details.seasons.every(s => s.episodes.every(e => progress(e, s.number).watched)) }
  const seenFilms = () => allOf(item).filter(i => progressOf(i.key).watched)
  const isSeen = () => (!series ? seenFilms().length > 0 : details ? allSeen() : finished(trackOf(item), state.user.watched))

  /** Attend la fiche s'il la faut ; faux si on a refermé le menu entre-temps, ou si elle n'arrive pas. */
  const ready = async () => {
    wanted = true
    draw()
    await loaded
    if (!box.open) return false
    box.close()
    if (!details) toast(failed)
    return Boolean(details)
  }
  const start = restart => async () => {
    if (!series) {
      if (!one.ext && !details) { wanted = true; draw(); await loaded; if (!box.open) return }
      box.close()
      return play([filmEntry(one, details?.ext)], 0, restart)
    }
    if (!await ready()) return
    const next = nextOf()
    if (!next) return toast('Aucun épisode disponible.')
    const queue = episodeQueue(one, details.seasons)
    play(queue, queue.findIndex(q => q.key === keyOf(next.episode)))
  }
  const mark = async () => {
    const on = !isSeen()
    if (series) { if (!await ready() || !await setAllWatched(on ? keys() : [...keys(), ...[...elsewhere(one).values()].flat()], on, one)) return } else {
      box.close()
      if (on) await setWatched(one.key, true)
      else for (const i of seenFilms()) await setWatched(i.key, false)
    }
    const place = [...cell.parentElement?.children ?? []].indexOf(cell)
    redrawPosters()
    if (cell.isConnected) return
    // Le titre a quitté cette catégorie : la sélection passe à son voisin.
    const left = document.querySelectorAll('.catalog .list .poster')
    left[Math.min(place, left.length - 1)]?.querySelector('.open').focus({ preventScroll: true })
  }

  const watch = h('button.pill.primary', { autofocus: true, onclick: start(false) })
  const again = position > 0 && h('button.pill', { onclick: start(true) }, '↺ Depuis le début')
  const seen = h('button.pill', { onclick: mark })
  const favorite = h('button.pill', { onclick: async () => { box.close(); await toggleFavorite(item); redrawPosters() } }, isFavorite(item) ? '★ Retirer des favoris' : '☆ Ajouter aux favoris')
  const preview = h('button.pill', { onclick: () => { box.close(); api.trailer(details.trailer, cleanName(one.name).title).catch(e => toast(e.message)) } })
  function draw() {
    const next = series && nextOf()
    const known = next ? { season: next.season, number: next.episode.number } : series && upNext(trackOf(item), progressOf)
    const resume = next ? progressOf(keyOf(next.episode)).position > 0 : position > 0
    watch.textContent = wanted && !details && !failed ? 'Chargement…' : `▶ ${resume ? 'Reprendre' : 'Lire'}${known ? ` S${known.season} É${known.number}` : resume ? ` à ${clock(position)}` : ''}`
    seen.textContent = `${isSeen() ? 'Marquer' : '✓ Marquer'} ${series ? 'la série ' : ''}comme ${isSeen() ? 'non ' : ''}${series ? 'vue' : 'vu'}`
    preview.disabled = !details?.trailer
    preview.textContent = details?.trailer ? 'Bande-annonce' : details || failed ? 'Pas de bande-annonce' : 'Bande-annonce…'
  }
  draw()
  const box = quickBox(at, shownName(allOf(item)), close => [watch, again, seen, favorite, h('.pair', {}, tasteButtons(item, close)), preview,
    drop && h('button.pill', { onclick: () => { close(); drop.click() } }, `✕ ${drop.title}`)])
}

/** Ligne d'état d'un film sur sa fiche. */
function viewing(item) {
  const { key } = item
  const { position, ratio } = progressOf(key)
  if (!position && allOf(item).some(i => progressOf(i.key).watched)) return h('p.watched-line', {}, '✓ Déjà vu')
  return position > 0 && h('.viewing', {}, h('p.muted', {}, ratio ? `Arrêté à ${clock(position)} sur ${clock(state.user.durations[key])}` : `Arrêté à ${clock(position)}`), progressBar(ratio))
}

/** Fiche à rouvrir après la lecture : la version du film a pu changer dans le lecteur. */
function asPlayed(place) {
  const film = place.item?.kind === 'movie' && films()?.of.get(place.item.key)
  const last = state.user.recents[0]
  return film && last && films().of.get(last.key) === film ? { ...place, item: film.items.find(i => i.key === last.key) } : place
}

api.onProblem(toast)
api.onUpdate(state => {
  update = state
  document.querySelector('.update')?.draw()
  document.querySelector('.announce.new-version')?.remove()
  if (state?.announce) announceUpdate(state)
})
api.onReminder(async reminder => {
  if (!state) return
  wakeUp()
  announce(reminder)
  const user = await api.overview()
  if (user && state) { state.user.reminders = user.reminders; markReminders() }
})
api.onZap(async zap => {
  if (!state) return
  const first = zap && !document.querySelector('.announce.zap')
  announceZap(zap)
  if (!first) return
  const user = await api.overview()
  if (user && state) { state.user.reminders = user.reminders; markReminders() }
})
api.onState(async playing => {
  if (playing || !state) return
  // Lecteur fermé : positions et historique ont changé.
  const user = await api.overview()
  if (!user) return
  Object.assign(state.user, user)
  if (detailsItem) reopen(asPlayed(detailsItem))
  else if (state.tab === 'recents') showTab('recents')
  else if (state.tab === 'home') {
    const old = document.querySelector('.tile.recents')
    const chosen = old === document.activeElement
    const fresh = resumeTile()
    old.replaceWith(fresh)
    if (chosen) fresh.focus({ focusVisible: false })
  } else redrawPosters()
})

// Échap revient d'un niveau : fiche, liste, accueil.
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !state || document.querySelector('dialog[open]') || (e.target.matches?.('input') && e.target.value)) return
  e.preventDefault() // sinon ce même appui refermerait la question qui s'ouvre
  if (detailsItem) leaveDetails()
  else if (state.views[state.tab]?.similar) document.querySelector('.catalog')?.unlook()
  else if (state.tab !== 'home') showTab('home')
  else askQuit()
})

/** Revient à l'accueil d'où qu'on soit. */
function goHome() {
  if (state && !document.querySelector('dialog[open]') && (detailsItem || state.tab !== 'home')) showTab('home')
}
api.onHome(goHome)
// La touche de l'accueil, au choix dans les paramètres ; pendant une vidéo, c'est le lecteur qui la reçoit.
addEventListener('keydown', e => {
  const key = state?.user.keys.home.page
  if (!key || e.ctrlKey || e.altKey || e.metaKey || e.repeat || document.querySelector('dialog[open]')) return
  const letter = key.length === 1
  if (letter ? e.key.toLowerCase() !== key.toLowerCase() : e.key !== key) return
  // Quand on écrit, une lettre s'écrit et Début va au début du texte.
  if (e.target.matches?.('select:open') || (e.target.matches?.('input') && (letter || e.target.value))) return
  e.preventDefault()
  goHome()
})

/** Un appui de trop sur Échap ne ferme pas l'app : elle demande d'abord. */
function askQuit() {
  const box = h('dialog.programme.resume', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('div', {}, h('h1', {}, "Voulez-vous vraiment quitter l'application ?"),
      h('button.pill.primary', { autofocus: true, onclick: () => box.close() }, 'Rester'),
      h('button.pill', { onclick: () => api.quit() }, 'Quitter')))
  document.body.append(box)
  box.showModal()
}

// Les flèches passent d'un élément à l'autre, comme une télécommande.
addEventListener('keydown', e => {
  if (!/^Arrow/.test(e.key) || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
  const from = document.activeElement
  const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
  if (from.matches('select:open') || (sideways && from.matches('input') && from.value)) return
  const scope = document.querySelector('dialog[open]') ?? document.body
  // De haut en bas, on reste dans le menu de gauche ou dans la page.
  const beside = el => sideways || from === document.body || Boolean(el.closest('nav')) === Boolean(from.closest('nav'))
  const spots = [...scope.querySelectorAll('button:enabled, input, select')].filter(el => el !== from && beside(el) && el.checkVisibility())
  const to = from === document.body ? spots[0] : spots[nextSpot(from.getBoundingClientRect(), spots.map(el => el.getBoundingClientRect()), e.key)]
  if (!to) return
  e.preventDefault()
  to.focus({ focusVisible: true })
  if (to.matches(MENU)) ring('move')
})
addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches?.('select')) { e.preventDefault(); e.target.showPicker() }
})

// --- Compte ---

function accountPage() {
  const { name, server, username, info } = state.user
  const rows = {
    Serveur: server, Identifiant: username,
    Statut: /^trial$/i.test(info.status) ? 'Essai' : !info.status || /^active$/i.test(info.status) ? 'Actif' : info.status,
    Expiration: expiration(info),
  }
  if (info.maxConnections) rows.Connexions = `${info.activeConnections ?? 0} sur ${info.maxConnections}`
  const replay = h('dd', {}, 'Vérification…')
  catalogOf('live').then(({ items }) => {
    const days = items.map(i => i.replay ?? 0).filter(Boolean)
    replay.textContent = days.length ? `${days.length} chaîne${days.length > 1 ? 's' : ''} sur ${items.length}, jusqu'à ${replayDays(Math.max(...days))}`
      : 'Aucune chaîne proposée par votre fournisseur'
  }, e => { replay.textContent = e.message })
  const guide = h('dd', {}, 'Vérification…')
  api.guideStatus(true).then(s => { guide.textContent = guideText(s) + freeText(s.free) }, e => { guide.textContent = e.message })
  return h('.page', {},
    h('h1', {}, name),
    h('dl', {}, Object.entries(rows).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]), h('dt', {}, 'Replay'), replay, h('dt', {}, 'Guide TV'), guide),
    h('.row', {},
      h('button.pill', { onclick: () => showTab('settings') }, 'Paramètres'),
      h('button.pill', { onclick: () => showTab('retro') }, 'Votre rétro'),
      h('button.pill', { onclick: e => refreshCatalogs(e.currentTarget) }, 'Actualiser les catalogues'),
      h('button.pill', { onclick: switchAccount }, 'Changer de compte')))
}

// --- Paramètres ---

const PLAYER_KEYS = [
  ['Clic', 'Pause (films et séries)'], ['F ou double-clic', 'Plein écran'], ['I', 'Mini-fenêtre, qui reste visible par-dessus les autres'], ['Échap', "Quitter le plein écran ou la mini-fenêtre, puis revenir à l'app"], ['Haut / Bas', 'Changer de chaîne (volume dans un film)'],
  ['Page préc. / suiv.', 'Chaîne ou épisode précédent, suivant'], ['Gauche / Droite', 'Reculer, avancer'],
  ['Tab ou clic droit', 'Liste des chaînes'], ['0 à 9', 'Chaîne par son numéro'], ['Entrée', "Épisode suivant, quand le bouton s'affiche"],
  ['Espace', 'Pause'], ['M', 'Couper le son'], ['A / S', 'Piste audio, sous-titres'], ['V', "Autre version d'un film"], ['Z', "Remplir l'écran"], ['R', 'Relancer le flux'],
]

/** Un réglage : son nom, ce qu'il change et ses choix ; `name` : sa place dans state.user. */
function setting(title, help, name, save, options) {
  const row = h('.row', { role: 'group', 'aria-label': title })
  const draw = () => row.replaceChildren(...options.map(([value, label]) => h(state.user[name] === value ? 'button.pill.primary' : 'button.pill', {
    'aria-pressed': String(state.user[name] === value),
    onclick: async () => {
      try { await save(value) } catch (e) { return toast(e.message) }
      state.user[name] = value
      draw()
      row.querySelector('.primary').focus()
      if (name === 'sounds') ring('open')
    },
  }, label)))
  draw()
  return h('.setting', {}, h('b', {}, title), h('p.muted', {}, help), row)
}

/**
 * Une touche au choix : celle proposée, une autre à appuyer, ou aucune.
 * @param name son rôle dans state.user.keys ; @param usual la touche proposée : nom mpv, nom dans la page et texte du bouton
 */
function keySetting(name, title, help, usual) {
  const row = h('.row.key-choice', { role: 'group', 'aria-label': title })
  const save = async pressed => {
    state.user.keys = await api.setKey(name, pressed)
    for (const each of document.querySelectorAll('.key-choice')) each.draw() // une touche libérée ici peut revenir à l'autre réglage
    row.querySelector('.primary').focus()
  }
  const draw = () => {
    const { key, label } = state.user.keys[name]
    const other = key && key !== usual.key
    row.replaceChildren(...[
      [key === usual.key, usual.text, () => save({ key: usual.page })],
      [other, other ? `Autre touche : ${label}` : 'Une autre touche…', () => askKey(save, () => row.querySelector('.primary').focus())],
      [!key, 'Désactivée', () => save(null)],
    ].map(([on, text, pick]) => h(on ? 'button.pill.primary' : 'button.pill', { 'aria-pressed': String(Boolean(on)), onclick: () => Promise.resolve(pick()).catch(e => toast(e.message)) }, text)))
    document.querySelector(`.chosen-key.${name}`)?.replaceWith(keyLine(name))
  }
  row.draw = draw
  draw()
  return h('.setting', {}, h('b', {}, title), h('p.muted', {}, help), row)
}

const KEY_USES = { recall: "Revenir à la chaîne d'avant", home: "Revenir à l'accueil de l'app" }
/** Une touche au choix dans la liste des touches ; cachée quand il n'y en a pas. */
function keyLine(name) {
  const { key, label } = state.user.keys[name]
  return h(`div.chosen-key.${name}`, { hidden: !key }, h('dt', {}, h('kbd', {}, label)), h('dd', {}, KEY_USES[name]))
}

/** Attend qu'on appuie sur la touche voulue ; `save` refuse celles qui servent déjà. */
function askKey(save, done) {
  const note = h('p.muted', { role: 'status' }, "Échap pour annuler.")
  const box = h('dialog.programme.press', { onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close() } },
    h('div', {}, h('h1', {}, 'Appuyez sur la touche de votre choix'), note, h('.row', {}, h('button.pill', { onclick: () => box.close() }, 'Annuler'))))
  box.addEventListener('keydown', async e => {
    if (e.key === 'Escape' || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) return
    // Entrée et Tab gardent leur rôle : le bouton Annuler doit rester accessible au clavier.
    if (e.key === 'Enter' || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.repeat) return
    try {
      await save({ key: e.key, code: e.code, control: e.ctrlKey, alt: e.altKey, meta: e.metaKey })
      box.close()
      done()
    } catch (error) { note.textContent = error.message }
  })
  document.body.append(box)
  box.showModal()
}

function settingsPage() {
  const group = (id, title, ...content) => h('section.group', {}, h('h2', {}, icon(id), title), ...content)
  const simple = group('senior', 'Mode senior', setting('Une app plus simple', "Un accueil avec quatre grands boutons, tout en plus gros et beaucoup moins de choix à l'écran. Rien n'est perdu : tout revient quand vous le désactivez.",
    'senior', async on => {
      await api.setSenior(on)
      state.user.senior = on
      state.views = {}
      state.allSettings = false
      dress()
      setTimeout(() => { showTab('settings'); toast(on ? 'Mode senior activé.' : 'Mode senior désactivé : toute l\'app est de retour.') })
    }, [[false, 'Désactivé'], [true, 'Activé']]))
  const updates = () => group('refresh', 'Mises à jour', updateLine(),
    h('.row', {}, h('button.pill', { onclick: async () => showNews('Quoi de neuf', await api.versions()) }, 'Quoi de neuf')))
  if (senior() && !state.allSettings) {
    return h('.page', {}, h('h1', {}, 'Paramètres'), simple, updates(),
      h('.row', {}, h('button.pill', { onclick: () => { state.allSettings = true; showTab('settings') } }, 'Afficher tous les réglages'), h('button.pill', { onclick: () => showTab('account') }, 'Compte')))
  }
  return h('.page', {}, h('h1', {}, 'Paramètres'), simple,
    h('.settings', {},
      h('div', {},
        group('live', 'Image',
          setting('Image des chaînes', "Si votre Wi-Fi est faible, « Image stable » prend plus d'avance : une chaîne met quelques secondes de plus à s'ouvrir, puis s'arrête moins souvent pour charger.",
            'stable', api.setStable, [[false, 'Ouverture rapide'], [true, 'Image stable']]),
          setting('Format du direct', "Essayez HLS si les chaînes coupent souvent. L'app bascule seule si un format échoue.",
            'format', api.setFormat, [['ts', 'MPEG-TS'], ['m3u8', 'HLS']]),
          setting('Infos de la chaîne', 'Un petit panneau pendant le direct : qualité reçue, débit, coupures, et si un souci vient de chez vous ou du serveur.',
            'infos', api.setInfos, [[false, 'Masquées'], [true, 'Affichées']])),
        group('sound', 'Son',
          setting('Son Dolby et DTS', "« Décodé par l'app » marche partout. « D'origine » l'envoie tel quel à un ampli ou à une barre de son, pour garder le surround ; le volume se règle alors sur l'ampli. Si un film devient muet, revenez sur « Décodé par l'app ».",
            'original', api.setOriginalSound, [[false, "Décodé par l'app"], [true, "D'origine"]]),
          setting('Sons du menu', "Un petit son quand on choisit une icône du menu ou de l'accueil.",
            'sounds', api.setMenuSounds, [[true, 'Activés'], [false, 'Coupés']])),
        group('switch', "Chaîne d'avant", keySetting('recall', 'Touche pour y revenir',
          "Pendant une chaîne, elle ramène à celle que vous regardiez juste avant. Appuyez encore pour revenir. Échap quitte toujours la chaîne.",
          { key: 'BS', page: 'Backspace', text: 'Retour arrière' })),
        group('home', "Retour à l'accueil", keySetting('home', "Touche de l'accueil",
          "Elle ramène à l'accueil de l'app d'où que vous soyez, même pendant une chaîne ou un film. La touche Début porte souvent une flèche ↖ ou le mot « Home ».",
          { key: 'HOME', page: 'Home', text: 'Début' }))),
      h('div', {},
        group('posters', 'Affichage',
          setting('Affiches des films et des séries', 'Un titre proposé en 4K, en VF et en VOSTFR peut prendre une seule affiche : la version se choisit alors sur sa fiche.',
            'grouped', api.setGrouped, [[true, 'Une par titre'], [false, 'Une par version']]),
          setting('Écran de veille', "Après ce temps sans toucher à rien, des affiches de films défilent avec l'heure. Jamais pendant une vidéo.",
            'rest', api.setRest, [[3, '3 min'], [5, '5 min'], [10, '10 min'], [0, 'Jamais']]),
          setting('Lecteur vidéo', 'Le changement compte à partir de la prochaine vidéo.',
            'separate', api.setSeparate, [[false, "Dans l'app"], [true, 'Fenêtre à part']])),
        group('power', 'Démarrage',
          setting("À l'allumage du PC", "L'application peut s'ouvrir toute seule, dès que Windows a démarré.",
            'atLogin', api.setAtLogin, [[false, 'Ne rien faire'], [true, "Ouvrir l'application"]]),
          setting("À l'ouverture de l'application", "Afficher l'accueil, ou relancer tout de suite la dernière chaîne regardée.",
            'startLast', api.setStartLast, [[false, "L'accueil"], [true, 'La dernière chaîne']]),
          setting('Intro', "La courte animation jouée quand l'application s'ouvre. Une touche ou un clic la passe.",
            'intro', api.setIntro, [['sound', 'Avec le son'], ['mute', 'Sans le son'], ['off', 'Désactivée']]),
          h('.setting', {}, h('b', {}, 'Réglage guidé'), h('p.muted', {}, 'Trois questions pour régler les affiches, le démarrage et vos chaînes préférées.'),
            h('.row', {}, h('button.pill', { onclick: async () => { await showWelcome(true); if (state?.tab === 'settings') showTab('settings') } }, 'Commencer')))),
        updates())),
    group('keys', 'Touches du lecteur', h('dl.keys', {}, keyLine('recall'), keyLine('home'), PLAYER_KEYS.map(([k, v]) => h('div', {}, h('dt', {}, h('kbd', {}, k)), h('dd', {}, v))))))
}

async function refreshCatalogs(button) {
  button.disabled = true
  detailsCache.clear()
  toast('Actualisation des catalogues…')
  try {
    for (const kind of Object.keys(KINDS)) await catalogOf(kind, true)
    toast('Catalogues à jour.')
  } catch (e) { toast(e.message) }
  button.disabled = false
}

async function switchAccount() {
  dial.cancel()
  hangUp()
  await api.disconnect()
  state = null
  catalogs = {}
  detailsItem = null
  screen++
  const { accounts } = await api.start()
  accounts.length ? showAccounts(accounts) : showForm(accounts)
}

const newsRead = introDone.then(welcomeNews).catch(() => {})
start()
