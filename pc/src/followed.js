'use strict'

const HOURS = 3600_000
const code = (season, number) => `${season}-${number}`
/** Épisodes d'une fiche, repérés par saison et numéro : un fichier remplacé par le fournisseur n'est pas un nouvel épisode. */
const episodesOf = seasons => seasons.flatMap(s => s.episodes.map(e => ({ id: e.id, code: code(s.number, e.number), season: s.number, number: e.number, title: e.title })))

/** Ses épisodes, dans l'ordre : `ids` pour savoir lesquels sont vus, `codes` pour les nommer. */
const listed = episodes => ({ ids: episodes.map(e => e.id), codes: episodes.map(e => e.code) })

/** Saison et numéro de chaque épisode retenu. Avant la 1.38 ils n'étaient pas notés : `known` les donne, tant qu'aucun épisode n'a disparu. */
function codesOf({ ids, codes, known }) {
  if (codes || known.length !== ids?.length) return codes ?? null
  return [...known].sort((a, b) => { const [s, n] = a.split('-'), [t, m] = b.split('-'); return s - t || n - m })
}

/** Série commencée : ce qui existe déjà n'est pas nouveau. */
const start = (item, episodes, now) => ({ item, ...listed(episodes), known: episodes.map(e => e.code), fresh: [], pending: [], modified: item.added, checked: now })

/** Compare avec la liste d'épisodes à jour. `fresh` : à signaler sur la fiche ; `pending` : à annoncer ; `unopened` : à compter tant que la fiche n'est pas ouverte. */
function update(entry, episodes, item, now) {
  const known = new Set(entry.known)
  const added = episodes.filter(e => !known.has(e.code))
  return {
    ...entry, item, ...listed(episodes), modified: item.added, checked: now,
    known: [...entry.known, ...added.map(e => e.code)],
    fresh: [...entry.fresh, ...added.map(e => e.code)],
    pending: [...entry.pending, ...added],
    unopened: [...entry.unopened ?? [], ...added.map(e => e.code)],
  }
}

/** Le serveur date la dernière modification d'une série ; s'il l'oublie, on regarde quand même toutes les 6 heures. Avant la 1.35, les épisodes n'étaient pas retenus. */
const needsCheck = (entry, item, now) => !entry.ids || !codesOf(entry) || !entry.off && (entry.modified !== item.added || now - entry.checked > 6 * HOURS)

module.exports = { episodesOf, listed, codesOf, start, update, needsCheck }
