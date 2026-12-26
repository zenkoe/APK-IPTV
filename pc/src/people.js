'use strict'
// Acteurs : photos, filmographies et recherche, d'après Wikidata (la base de Wikipédia), gratuite et sans compte.

const SERVICE = 'https://query.wikidata.org/sparql'
const USER_AGENT = 'IPTVPlayer/1.0 (Windows)'
const { createHash } = require('node:crypto')
const { castNames } = require('./ui/actors')
const LANGUAGES = ['fr', 'mul', 'en']
const PHOTO = 250 // une des largeurs que Wikimedia garde prêtes

/** Texte à mettre entre guillemets dans une question. */
const quote = s => `"${s.replace(/[\\"]/g, '\\$&').replace(/\s+/g, ' ')}"`
const plain = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().trim()
const idOf = uri => /Q\d+$/.exec(uri ?? '')?.[0] ?? null
const isId = id => /^Q\d+$/.test(id)

/**
 * Adresse directe de la petite version d'une photo de Wikimedia. Son rangement suit l'empreinte du nom du fichier ;
 * l'adresse donnée par Wikidata y mène aussi, mais en trois demandes, et le site en refuse vite trop à la fois.
 */
function photoOf(url) {
  const at = url?.indexOf('/Special:FilePath/') ?? -1
  if (at < 0 || /\.(?:svg|tiff?|pdf|webm|ogv)$/i.test(url)) return null
  if (!url.includes('//commons.wikimedia.org/')) return url // pour les essais
  let name = decodeURIComponent(url.slice(at + 18)).replace(/ /g, '_')
  name = name[0].toUpperCase() + name.slice(1)
  const sum = createHash('md5').update(name).digest('hex')
  const file = encodeURIComponent(name)
  return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${sum[0]}/${sum.slice(0, 2)}/${file}/${PHOTO}px-${file}`
}

const PATIENCE = 1500
const PLAYS = 'FILTER EXISTS { ?w wdt:P161 ?p }' // a joué au moins une fois : écarte les homonymes

const byNames = names => `SELECT ?name ?p (SAMPLE(?i) AS ?photo) (MAX(?n) AS ?known) WHERE {
  VALUES ?label { ${names.flatMap(n => LANGUAGES.map(l => `${quote(n)}@${l}`)).join(' ')} }
  ?p rdfs:label ?label; wikibase:sitelinks ?n. BIND(STR(?label) AS ?name) ${PLAYS}
  OPTIONAL { ?p wdt:P18 ?i }
} GROUP BY ?name ?p`

/** Acteurs d'un titre dont on connaît le numéro TMDB ; P4947 pour un film, P4983 pour une série. */
const byTitle = (tmdb, series) => `SELECT ?p ?pLabel (SAMPLE(?i) AS ?photo) (MAX(?n) AS ?known) (MIN(?o) AS ?rank) WHERE {
  ?f wdt:${series ? 'P4983' : 'P4947'} ${quote(String(tmdb))}; p:P161 ?s. ?s ps:P161 ?p. ?p wikibase:sitelinks ?n.
  OPTIONAL { ?s pq:P1545 ?r. BIND(xsd:integer(?r) AS ?o) } OPTIONAL { ?p wdt:P18 ?i }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANGUAGES.join(',')}". }
} GROUP BY ?p ?pLabel`

const words = text => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

const found = service => `SELECT ?p ?pLabel (SAMPLE(?i) AS ?photo) (MAX(?n) AS ?known) WHERE {
  SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; ${service} }
  ?p wdt:P31 wd:Q5; wikibase:sitelinks ?n. ${PLAYS} FILTER NOT EXISTS { ?p wdt:P106 wd:Q488111 }
  OPTIONAL { ?p wdt:P18 ?i }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANGUAGES.join(',')}". }
} GROUP BY ?p ?pLabel`

// Acteurs (Q488111) et films (Q185529) pour adultes : écartés, l'app se regarde en famille.
/** Par le début du nom, ou d'un surnom : « bebel » trouve Jean-Paul Belmondo. */
const byStart = text => found(`wikibase:api "EntitySearch"; wikibase:limit 50; mwapi:search ${quote(text)}; mwapi:language "fr" . ?p wikibase:apiOutputItem mwapi:item .`)
/** Dans tout le texte, ce qui trouve aussi un nom de famille. Métiers : acteur, de cinéma, de télévision, de doublage, de théâtre, humoriste. */
const byText = text => found(`wikibase:api "Generator"; wikibase:limit "once"; mwapi:generator "search"; mwapi:gsrlimit "50";
    mwapi:gsrsearch "${words(text).join(' ')}* haswbstatement:P106=Q33999|P106=Q10800557|P106=Q10798782|P106=Q2405480|P106=Q2259451|P106=Q245068" . ?p wikibase:apiOutputItem mwapi:title .`)

const worksOf = id => `SELECT ?w (SAMPLE(?f) AS ?fr) (SAMPLE(?e) AS ?en) (SAMPLE(?m) AS ?mul) (SAMPLE(?o) AS ?original) (MIN(YEAR(?d)) AS ?year)
  (SAMPLE(?a) AS ?movie) (SAMPLE(?b) AS ?show) (GROUP_CONCAT(DISTINCT ?t; separator=" ") AS ?types) WHERE {
  ?w wdt:P161|wdt:P725 wd:${id}; wdt:P31 ?t. FILTER NOT EXISTS { ?w wdt:P136 wd:Q185529 }
  OPTIONAL { ?w rdfs:label ?f FILTER(LANG(?f) = "fr") } OPTIONAL { ?w rdfs:label ?e FILTER(LANG(?e) = "en") } OPTIONAL { ?w rdfs:label ?m FILTER(LANG(?m) = "mul") }
  OPTIONAL { ?w wdt:P1476 ?o } OPTIONAL { ?w wdt:P577|wdt:P580 ?d }
  OPTIONAL { ?w wdt:P4947 ?a } OPTIONAL { ?w wdt:P4983 ?b }
} GROUP BY ?w`

const value = (row, name) => row[name]?.value || null
const person = (row, name) => ({ id: idOf(value(row, 'p')), name, photo: photoOf(value(row, 'photo')) })
const known = row => Number(value(row, 'known')) || 0

/** Les noms du fournisseur, dans son ordre, complétés d'une photo quand on trouve la personne. */
function parseNames(rows, names) {
  const found = new Map()
  for (const row of rows) {
    const key = plain(value(row, 'name') ?? '')
    if (!found.has(key) || known(found.get(key)) < known(row)) found.set(key, row) // le plus connu des homonymes
  }
  return names.map(name => (found.has(plain(name)) ? person(found.get(plain(name)), name) : { id: null, name, photo: null }))
}

const labelled = rows => rows.filter(r => idOf(value(r, 'p')) && value(r, 'pLabel') && !isId(value(r, 'pLabel')))
const parseCast = rows => labelled(rows)
  .sort((a, b) => (Number(value(a, 'rank')) || 999) - (Number(value(b, 'rank')) || 999) || known(b) - known(a)).slice(0, 20).map(r => person(r, value(r, 'pLabel')))

/** Les plus connus d'abord. La recherche dans tout le texte ramène aussi des gens d'un autre nom : écartés. */
function parseSearch(start, text, wanted) {
  const all = words(wanted)
  const named = name => { const own = words(name); return all.every(w => own.some(o => o.startsWith(w))) }
  const rows = [...labelled(start), ...labelled(text).filter(r => named(value(r, 'pLabel')))]
  return rows.filter((r, i) => rows.findIndex(o => value(o, 'p') === value(r, 'p')) === i)
    .sort((a, b) => known(b) - known(a)).slice(0, 8).map(r => person(r, value(r, 'pLabel')))
}

// Genres de Wikidata. Séries, mini-séries, séries d'animation, web-séries, émissions…
const SHOWS = new Set(['Q5398426', 'Q1259759', 'Q117467246', 'Q581714', 'Q526877', 'Q15416', 'Q63952888', 'Q1186399', 'Q113791292'])
// Films, films d'animation, téléfilms, courts métrages, éditions spéciales, documentaires.
const FILMS = new Set(['Q11424', 'Q24869', 'Q202866', 'Q29168811', 'Q20650540', 'Q506240', 'Q24862', 'Q17517379', 'Q1261214', 'Q93204'])
// Épisodes, saisons et pilotes : ce ne sont pas des titres à part.
const PARTS = new Set(['Q21191270', 'Q116048824', 'Q3464665', 'Q29197', 'Q653916'])

/**
 * Films et séries d'un acteur, du plus récent au plus ancien : { title, titles, year, series, tmdb }.
 * Le reste est écarté : sketchs, clips, jeux, personnages, sagas entières, projets sans date.
 */
function parseWorks(rows) {
  const seen = new Set()
  return rows.map(row => {
    const titles = [...new Set(['fr', 'mul', 'en', 'original'].map(n => value(row, n)).filter(Boolean))]
    const types = (value(row, 'types') ?? '').split(' ').map(idOf)
    const is = kinds => types.some(t => kinds.has(t))
    const series = is(SHOWS) || Boolean(value(row, 'show') && !value(row, 'movie'))
    const work = { title: titles[0], titles, year: Number(value(row, 'year')) || 0, series, tmdb: value(row, series ? 'show' : 'movie') }
    return work.title && !is(PARTS) && (work.tmdb || work.year && (series || is(FILMS))) ? work : null
  }).filter(Boolean).sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'fr'))
    .filter(w => { const same = `${w.title} ${w.year} ${w.series}`; return !seen.has(same) && seen.add(same) })
}

class People {
  constructor(fetch) {
    this.fetch = fetch
    this.answers = new Map()
  }

  /** Lignes de réponse ; une même question n'est posée qu'une fois. */
  ask(question) {
    const kept = this.answers.get(question)
    if (kept) return kept
    const answer = this.request(question)
    this.answers.set(question, answer)
    answer.catch(() => this.answers.delete(question)) // une panne ne se garde pas
    if (this.answers.size > 200) this.answers.delete(this.answers.keys().next().value)
    return answer
  }

  async request(question) {
    const response = await this.fetch(process.env.IPTV_PEOPLE || SERVICE, {
      method: 'POST', body: new URLSearchParams({ query: question }).toString(), signal: AbortSignal.timeout(20_000), cache: 'no-store',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    if (!response.ok) throw new Error(`Wikidata ${response.status}`)
    return (await response.json()).results.bindings
  }

  /** Acteurs d'un titre, avec leur photo : les noms du fournisseur s'il en donne, sinon ceux de Wikidata. */
  async cast({ cast, tmdb, series }) {
    const names = castNames(cast)
    if (names.length) return parseNames(await this.ask(byNames(names)), names)
    return /^\d+$/.test(tmdb ?? '') ? parseCast(await this.ask(byTitle(tmdb, series))) : []
  }

  async search(text) {
    const wanted = String(text).replace(/\s+/g, ' ').trim().slice(0, 60).toLowerCase()
    if (wanted.length < 3 || !/\p{L}/u.test(wanted)) return []
    // Le début du nom suffit souvent et l'autre recherche traîne parfois : elle n'a alors qu'un moment de plus.
    const first = this.ask(byStart(wanted)), second = this.ask(byText(wanted))
    const enough = first.then(rows => (rows.length ? new Promise(done => setTimeout(done, PATIENCE, [])) : second), () => second)
    const [start, all] = await Promise.allSettled([first, Promise.race([second, enough])])
    if (!start.value && !all.value) throw start.reason
    return parseSearch(start.value ?? [], all.value ?? [], wanted)
  }

  async works(id) { return isId(id) ? parseWorks(await this.ask(worksOf(id))) : [] }
}

module.exports = { SHOWS, quote, value, idOf, People, photoOf, parseNames, parseCast, parseSearch, parseWorks }
