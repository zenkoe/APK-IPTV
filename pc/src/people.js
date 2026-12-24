'use strict'
// Acteurs : photos, filmographies et recherche, d'après Wikidata (la base de Wikipédia), gratuite et sans compte.

const SERVICE = 'https://query.wikidata.org/sparql'
const USER_AGENT = 'IPTVPlayer/1.0 (Windows)'
const { castNames } = require('./ui/actors')
const LANGUAGES = ['fr', 'mul', 'en']
const PHOTO = 250 // une des largeurs que Wikimedia garde prêtes

/** Texte à mettre entre guillemets dans une question. */
const quote = s => `"${s.replace(/[\\"]/g, '\\$&').replace(/\s+/g, ' ')}"`
const plain = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().trim()
const idOf = uri => /Q\d+$/.exec(uri ?? '')?.[0] ?? null
const isId = id => /^Q\d+$/.test(id)

/** Adresse d'une photo de Wikimedia, à la bonne taille. */
function photoOf(url) {
  const file = /\/Special:FilePath\/(.+)$/.exec(url ?? '')?.[1]
  return file && !/\.(?:svg|tiff?|pdf|webm|ogv)$/i.test(file) ? `${process.env.IPTV_PHOTOS || 'https://commons.wikimedia.org'}/wiki/Special:FilePath/${file}?width=${PHOTO}` : null
}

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

const bySearch = text => `SELECT ?p ?pLabel (SAMPLE(?i) AS ?photo) (MAX(?n) AS ?known) WHERE {
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; wikibase:limit 30.
    bd:serviceParam mwapi:search ${quote(text)}; mwapi:language "fr". ?p wikibase:apiOutputItem mwapi:item.
  }
  ?p wdt:P31 wd:Q5; wikibase:sitelinks ?n. ${PLAYS}
  OPTIONAL { ?p wdt:P18 ?i }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANGUAGES.join(',')}". }
} GROUP BY ?p ?pLabel`

const worksOf = id => `SELECT ?w (SAMPLE(?f) AS ?fr) (SAMPLE(?e) AS ?en) (SAMPLE(?m) AS ?mul) (SAMPLE(?o) AS ?original) (MIN(YEAR(?d)) AS ?year)
  (SAMPLE(?a) AS ?movie) (SAMPLE(?b) AS ?show) (GROUP_CONCAT(DISTINCT ?t; separator=" ") AS ?types) WHERE {
  ?w wdt:P161 wd:${id}; wdt:P31 ?t.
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
const parseSearch = rows => labelled(rows).sort((a, b) => known(b) - known(a)).slice(0, 8).map(r => person(r, value(r, 'pLabel')))

// Séries, mini-séries, feuilletons, dessins animés, émissions ; un épisode seul n'est pas un titre à montrer.
const SHOWS = new Set(['Q5398426', 'Q1259759', 'Q526877', 'Q581714', 'Q117467246', 'Q15416', 'Q63952888', 'Q3464665', 'Q1366112', 'Q21664088'])
const HIDDEN = new Set(['Q21191270', 'Q3464665', 'Q7889', 'Q7725634', 'Q482994', 'Q134556'])

/** Films et séries d'un acteur, du plus récent au plus ancien : { title, titles, year, series, tmdb }. */
function parseWorks(rows) {
  const works = rows.map(row => {
    const titles = [...new Set(['fr', 'mul', 'original', 'en'].map(n => value(row, n)).filter(Boolean))]
    const types = (value(row, 'types') ?? '').split(' ').map(idOf)
    const series = types.some(t => SHOWS.has(t)) || Boolean(value(row, 'show') && !value(row, 'movie'))
    return { title: titles[0], titles, year: Number(value(row, 'year')) || 0, series, tmdb: value(row, series ? 'show' : 'movie'), hidden: types.some(t => HIDDEN.has(t)) }
  })
  return works.filter(w => w.title && !w.hidden).map(({ hidden, ...work }) => work).sort((a, b) => (b.year || 9999) - (a.year || 9999) || a.title.localeCompare(b.title, 'fr'))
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
    const wanted = String(text).replace(/\s+/g, ' ').trim().slice(0, 60)
    return wanted.length > 2 && /\p{L}/u.test(wanted) ? parseSearch(await this.ask(bySearch(wanted.toLowerCase()))) : []
  }

  async works(id) { return isId(id) ? parseWorks(await this.ask(worksOf(id))) : [] }
}

module.exports = { People, photoOf, parseNames, parseCast, parseSearch, parseWorks }
