'use strict'

const HOURS = 3600_000
const code = (season, number) => `${season}-${number}`
/** Épisodes d'une fiche, repérés par saison et numéro : un fichier remplacé par le fournisseur n'est pas un nouvel épisode. */
const episodesOf = seasons => seasons.flatMap(s => s.episodes.map(e => ({ code: code(s.number, e.number), season: s.number, number: e.number, title: e.title })))

/** Série commencée : ce qui existe déjà n'est pas nouveau. */
const start = (item, episodes, now) => ({ item, known: episodes.map(e => e.code), fresh: [], pending: [], modified: item.added, checked: now })

/** Compare avec la liste d'épisodes à jour. `fresh` : à signaler sur la fiche ; `pending` : à annoncer. */
function update(entry, episodes, item, now) {
  const known = new Set(entry.known)
  const added = episodes.filter(e => !known.has(e.code))
  return {
    ...entry, item, modified: item.added, checked: now,
    known: [...entry.known, ...added.map(e => e.code)],
    fresh: [...entry.fresh, ...added.map(e => e.code)],
    pending: [...entry.pending, ...added],
  }
}

/** Le serveur date la dernière modification d'une série ; s'il l'oublie, on regarde quand même toutes les 6 heures. */
const needsCheck = (entry, item, now) => !entry.off && (entry.modified !== item.added || now - entry.checked > 6 * HOURS)

module.exports = { episodesOf, start, update, needsCheck }
