'use strict'
// « Déjà vus » et « Déjà vues » : tout ce qu'on a regardé, du dernier vu au plus ancien. Chargé par la page et par les tests.

/** Moment où chaque titre a été vu. Avant la 1.35 il n'était pas noté : l'ordre d'enregistrement en tient lieu. */
const seenRanks = watched => new Map(Object.entries(watched).map(([key, at], i) => [key, at === true ? i : at]))

const lastSeenFirst = (items, rankOf) => items.map(item => ({ item, rank: rankOf(item) })).filter(e => e.rank !== undefined)
  .sort((a, b) => b.rank - a.rank).map(e => e.item)

/** Films vus jusqu'au bout, ou marqués comme vus. */
function seenFilms(items, watched) {
  const ranks = seenRanks(watched)
  return lastSeenFirst(items, item => ranks.get(item.key))
}

/** Épisodes vus dans les autres versions (VF, VOSTFR…) d'une série : leur saison et numéro → leurs clés. @param versions identifiants des versions, elle comprise */
function seenElsewhere(id, versions, episodes, watched) {
  const found = new Map()
  for (const other of versions) if (other !== id) (episodes[other]?.codes ?? []).forEach((code, i) => {
    const key = `episode:${episodes[other].ids[i]}`
    if (watched[key]) found.has(code) ? found.get(code).push(key) : found.set(code, [key])
  })
  return found
}

/**
 * Séries commencées, une seule fois chacune : dans la version regardée en dernier, où `also` retient les épisodes vus dans les autres.
 * @param versionsOf identifiants des versions d'une série, elle comprise
 */
function oneVersion(episodes, versionsOf, watched, recents) {
  const order = new Map(recents.map((r, i) => [r.key, i]))
  const rank = id => (episodes[id].off ? 1e9 : 0) + (order.get(`series:${id}`) ?? 1e6)
  const kept = {}
  for (const id of Object.keys(episodes)) {
    const mine = versionsOf(id).filter(v => episodes[v])
    if (mine.length < 2) kept[id] = episodes[id]
    else if (mine.reduce((a, b) => (rank(b) < rank(a) ? b : a)) === id) kept[id] = { ...episodes[id], also: seenElsewhere(id, mine, episodes, watched) }
  }
  return kept
}

/** Séries dont on a vu au moins un épisode. `episodes` : { ids, codes, off, also } de chaque série commencée. */
function seenSeries(items, episodes, watched) {
  const ranks = seenRanks(watched)
  return lastSeenFirst(items, ({ id }) => {
    const { ids = [], also } = episodes[id] ?? {}
    const seen = [...ids.map(e => `episode:${e}`), ...[...also?.values() ?? []].flat()].map(key => ranks.get(key)).filter(r => r !== undefined)
    return seen.length ? seen.reduce((a, b) => Math.max(a, b)) : undefined
  })
}

/** Vrai si tous les épisodes d'une série sont vus. */
const finished = (episodes, watched) => Boolean(episodes?.ids.length) && episodes.ids.every((id, i) => watched[`episode:${id}`] || episodes.also?.has(episodes.codes?.[i]))

/**
 * Où on en est d'une série : { season, number, left, ratio }, l'épisode à regarder étant celui en cours, sinon celui qui suit le dernier vu.
 * null si elle n'est pas commencée, s'il ne reste rien à voir, ou si on ne la suit plus. `progress` donne { position, watched }.
 */
function upNext({ ids, codes, off, also } = {}, progress) {
  if (off || !codes) return null
  const all = ids.map((id, i) => { const p = progress(`episode:${id}`); return p.position > 0 || !also?.has(codes[i]) ? p : { ...p, watched: true } })
  const last = all.findLastIndex(p => p.watched || p.position > 0)
  const next = last >= 0 && all[last].position > 0 ? last : last + 1
  if (last < 0 || next >= ids.length) return null
  const [season, number] = codes[next].split('-').map(Number)
  return { season, number, left: ids.length - next, ratio: all.filter(p => p.watched).length / ids.length }
}

/** Combien d'épisodes sont arrivés depuis la dernière ouverture de la fiche, sans compter ceux déjà commencés ou vus. Aucun si la série n'est pas « à finir » : on ne les y trouverait pas. */
function newCount(entry, progress) {
  if (!entry?.unopened?.length || !upNext(entry, progress)) return 0
  return entry.unopened.filter(code => {
    const i = entry.codes.indexOf(code)
    if (i < 0 || entry.also?.has(code)) return false
    const { position, watched } = progress(`episode:${entry.ids[i]}`)
    return !position && !watched
  }).length
}

/**
 * Dernier titre qu'on peut reprendre : un film en cours, ou une série dont il reste un épisode à voir.
 * { item, next, position, ratio }, `next` venant de upNext pour une série ; null s'il n'y en a pas.
 */
function toResume(recents, episodes, progress) {
  for (const item of recents) {
    const series = item.kind === 'series' && episodes[item.id]
    const next = series ? upNext(series, progress) : null
    if (item.kind !== 'movie' && !next) continue
    const { position, ratio } = progress(next ? `episode:${series.ids.at(-next.left)}` : item.key)
    if (next || position > 0) return { item, next, position, ratio }
  }
  return null
}

/** Séries commencées et pas terminées, la dernière regardée d'abord. */
function unfinished(items, episodes, progress, watched, recents) {
  const ranks = seenRanks(watched)
  const order = new Map(recents.map((r, i) => [r.key, -i]))
  const lastSeen = item => episodes[item.id].ids.reduce((max, id) => Math.max(max, ranks.get(`episode:${id}`) ?? -1), -1)
  return items.filter(i => upNext(episodes[i.id], progress)).map(item => ({ item, recent: order.get(item.key) ?? -Infinity, seen: lastSeen(item) }))
    .sort((a, b) => (a.recent === b.recent ? b.seen - a.seen : b.recent - a.recent)).map(e => e.item)
}

if (typeof module !== 'undefined') module.exports = { seenFilms, seenSeries, seenElsewhere, oneVersion, finished, upNext, newCount, toResume, unfinished }
