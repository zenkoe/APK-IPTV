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

/** Séries dont on a vu au moins un épisode. `episodes` : les épisodes de chaque série commencée. */
function seenSeries(items, episodes, watched) {
  const ranks = seenRanks(watched)
  return lastSeenFirst(items, ({ id }) => {
    const seen = (episodes[id] ?? []).map(e => ranks.get(`episode:${e}`)).filter(r => r !== undefined)
    return seen.length ? seen.reduce((a, b) => Math.max(a, b)) : undefined
  })
}

/** Vrai si tous les épisodes d'une série sont vus. */
const finished = (episodes, watched) => Boolean(episodes?.length) && episodes.every(id => watched[`episode:${id}`])

if (typeof module !== 'undefined') module.exports = { seenFilms, seenSeries, finished }
