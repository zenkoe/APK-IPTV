'use strict'

/** Catalogue tel que réglé par l'utilisateur : catégories choisies en tête, catégories masquées retirées avec leurs titres. */
function arrange({ categories, items }, { pinned = [], hidden = [] } = {}) {
  const out = new Set(hidden)
  const rank = new Map(pinned.map((id, i) => [id, i]))
  const sorted = [...categories].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || 0)
  return {
    all: categories,
    categories: sorted.filter(c => !out.has(c.id)),
    items: out.size ? items.filter(i => !out.has(i.category)) : items,
  }
}

/** Derniers titres ajoutés ; vide si le serveur ne donne pas les dates. */
const latest = (items, count) => items.filter(i => i.added).sort((a, b) => b.added - a.added).slice(0, count)

/** Sépare les rappels à annoncer de ceux à garder ; ceux des émissions déjà finies disparaissent. */
function sortReminders(reminders, now) {
  return {
    due: reminders.filter(r => r.start <= now && r.end > now),
    left: reminders.filter(r => r.start > now),
  }
}

module.exports = { arrange, latest, sortReminders }
