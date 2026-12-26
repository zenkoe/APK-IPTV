'use strict'
// Une série est-elle terminée, ou une saison est-elle annoncée ? D'après Wikidata, comme les acteurs.
// Mêmes règles que sur Android (Airing.kt). Dans le doute, on ne dit rien.

const { titleKey } = require('./ui/films')
const { SHOWS, quote, value, idOf } = require('./people')

// Précision d'une date de Wikidata : l'année, le mois ou le jour.
const KEPT = { 9: 4, 10: 7, 11: 10 }
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

const date = (of, from, into) => `${of} ${from.map(p => `p:${p}`).join('|')} ?${into}s. ?${into}s a wikibase:BestRank; ${from.map(p => `psv:${p}`).join('|')} ?${into}v.
    ?${into}v wikibase:timeValue ?${into}; wikibase:timePrecision ?${into}p`

/** Les dates d'une série : une ligne par saison. */
const about = which => `SELECT * WHERE {
  ${which}
  OPTIONAL { ${date('?w', ['P582'], 'end')} }
  OPTIONAL {
    ?season p:P179 ?part; wdt:P31 wd:Q3464665. ?part ps:P179 ?w; pq:P1545 ?number.
    OPTIONAL { ${date('?season', ['P580', 'P577'], 'from')} }
    OPTIONAL { ${date('?season', ['P582'], 'to')} }
  }
}`
const byNumber = tmdb => about(`?w wdt:P4983 ${quote(tmdb)}.`)
const byId = id => about(`VALUES ?w { wd:${id} }`)

/** Les séries dont un nom commence ainsi. */
const byName = title => `SELECT ?w ?fr ?mul ?en ?original ?start WHERE {
  SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; wikibase:limit 50; mwapi:search ${quote(title)}; mwapi:language "fr" . ?w wikibase:apiOutputItem mwapi:item . }
  FILTER EXISTS { ?w wdt:P31 ?kind. VALUES ?kind { ${[...SHOWS].map(id => `wd:${id}`).join(' ')} } }
  ?w wdt:P580|wdt:P577 ?start.
  OPTIONAL { ?w rdfs:label ?fr FILTER(LANG(?fr) = "fr") } OPTIONAL { ?w rdfs:label ?mul FILTER(LANG(?mul) = "mul") } OPTIONAL { ?w rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?w wdt:P1476 ?original }
}`

/** Les lignes de chaque série trouvée. */
function bySeries(rows) {
  const all = new Map()
  for (const row of rows) {
    const id = idOf(value(row, 'w'))
    if (id) all.set(id, [...(all.get(id) ?? []), row])
  }
  return [...all.values()]
}

/** Numéro de la série de ce nom, sortie cette année-là à un an près ; null si plusieurs restent possibles. */
function named(rows, title, year) {
  const key = titleKey(title)
  const same = bySeries(rows).filter(all => all.some(r => ['fr', 'mul', 'en', 'original'].some(n => titleKey(value(r, n) ?? '') === key)))
  const gap = all => Math.min(...all.map(r => Math.abs(Number(value(r, 'start')?.slice(0, 4) ?? NaN) - year)).filter(n => n >= 0))
  const close = year ? same.filter(all => gap(all) <= 1) : same
  const exact = year ? close.filter(all => gap(all) === 0) : close
  const [found, ...others] = exact.length ? exact : close
  return found && !others.length ? idOf(value(found[0], 'w')) : null
}

const day = (row, name) => {
  const kept = KEPT[value(row, `${name}p`)]
  return kept && value(row, name) ? value(row, name).slice(0, kept) : null
}
const past = (when, today) => Boolean(when) && (when.length === 10 ? when <= today : when < today.slice(0, when.length))
const future = (when, today) => Boolean(when) && when > today.slice(0, when.length)

/** « le 6 janvier 2027 », « en mars 2027 » ou « en 2027 ». */
function inWords(when) {
  const [year, month, d] = when.split('-').map(Number)
  if (!month) return `en ${year}`
  return d ? `le ${d === 1 ? '1er' : d} ${MONTHS[month - 1]} ${year}` : `en ${MONTHS[month - 1]} ${year}`
}

/**
 * Ce qu'on sait dire de sûr : « Terminée en 2013 », « Saison 3 annoncée »… ou null.
 * `owned` : la dernière saison du fournisseur ; il n'y a plus à annoncer une saison qu'il a déjà. `today` : « 2026-12-26 ».
 */
function sayStatus(rows, owned, today) {
  const seasons = new Map()
  let end = null
  for (const row of rows) {
    const over = day(row, 'end')
    if (over && (!end || over > end)) end = over
    const number = Number(value(row, 'number'))
    if (!Number.isInteger(number) || number < 1) continue
    const season = seasons.get(number) ?? {}
    const from = day(row, 'from'), to = day(row, 'to')
    if (from && (!season.from || from < season.from)) season.from = from
    if (to && (!season.to || to > season.to)) season.to = to
    seasons.set(number, season)
  }
  const numbers = [...seasons.keys()].sort((a, b) => a - b)
  const last = numbers.findLast(n => past(seasons.get(n).from, today)) ?? 0
  const later = numbers.filter(n => n > last)

  const planned = later.find(n => future(seasons.get(n).from, today))
  if (planned) return planned > owned ? `Saison ${planned} prévue ${inWords(seasons.get(planned).from)}` : null
  if (last && future(seasons.get(last).to, today)) return `Saison ${last} en diffusion`
  // Une saison sortie après la fin : la série est revenue, et sa vraie fin n'est pas connue.
  if (past(end, today) && !(last && seasons.get(last).from.slice(0, 4) > end.slice(0, 4))) return `Terminée en ${end.slice(0, 4)}`
  // Une seule saison sans date, juste après une saison récente ; sinon ce sont des dates qui manquent.
  const recent = last && Number(today.slice(0, 4)) - Number(seasons.get(last).from.slice(0, 4)) <= 2
  return recent && !end && later.length === 1 && later[0] === last + 1 && !seasons.get(later[0]).from && later[0] > owned ? `Saison ${later[0]} annoncée` : null
}

/** `ask` pose une question à Wikidata ; `year` : année de sortie, 0 si on ne la connaît pas. */
async function airing(ask, { title, year, tmdb, owned }, today) {
  let rows = /^\d+$/.test(tmdb ?? '') ? bySeries(await ask(byNumber(tmdb))).sort((a, b) => b.length - a.length)[0] : null
  if (!rows) {
    const name = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
    const id = titleKey(name) && named(await ask(byName(name)), name, Number(year) || 0)
    rows = id ? await ask(byId(id)) : null
  }
  return rows ? sayStatus(rows, Number(owned) || 0, today) : null
}

module.exports = { airing, named, sayStatus, inWords }
