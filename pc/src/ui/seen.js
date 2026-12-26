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

/** Séries dont on a vu au moins un épisode. `episodes` : { ids, codes, off } de chaque série commencée. */
function seenSeries(items, episodes, watched) {
  const ranks = seenRanks(watched)
  return lastSeenFirst(items, ({ id }) => {
    const seen = (episodes[id]?.ids ?? []).map(e => ranks.get(`episode:${e}`)).filter(r => r !== undefined)
    return seen.length ? seen.reduce((a, b) => Math.max(a, b)) : undefined
  })
}

/** Vrai si tous les épisodes d'une série sont vus. */
const finished = (episodes, watched) => Boolean(episodes?.ids.length) && episodes.ids.every(id => watched[`episode:${id}`])

/**
 * Où on en est d'une série : { season, number, left, ratio }, l'épisode à regarder étant celui en cours, sinon celui qui suit le dernier vu.
 * null si elle n'est pas commencée, s'il ne reste rien à voir, ou si on ne la suit plus. `progress` donne { position, watched }.
 */
function upNext({ ids, codes, off } = {}, progress) {
  if (off || !codes) return null
  const all = ids.map(id => progress(`episode:${id}`))
  const last = all.findLastIndex(p => p.watched || p.position > 0)
  const next = last >= 0 && all[last].position > 0 ? last : last + 1
  if (last < 0 || next >= ids.length) return null
  const [season, number] = codes[next].split('-').map(Number)
  return { season, number, left: ids.length - next, ratio: all.filter(p => p.watched).length / ids.length }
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

if (typeof module !== 'undefined') module.exports = { seenFilms, seenSeries, finished, upNext, toResume, unfinished }
