'use strict'
const { categoryLabels } = require('./ui/categories')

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

/**
 * Listes proposées dans le lecteur : celle qu'on regarde, mes chaînes (numérotées puis favorites), tout, puis chaque catégorie.
 * La liste qu'on regarde n'est ajoutée que si aucune autre ne lui correspond. `index` : liste à montrer d'abord.
 */
function channelLists(playing, current, mine, { categories, all, items }) {
  const lists = [{ title: 'Mes chaînes', items: mine }, { title: 'Toutes les chaînes', items }]
  const groups = new Map(categories.map(c => [c.id, []]))
  for (const item of items) groups.get(item.category)?.push(item)
  const labels = categoryLabels(all ?? categories)
  for (const c of categories) lists.push({ title: labels.get(c.id), items: groups.get(c.id) })
  const filled = lists.filter(l => l.items.length)
  const same = filled.findIndex(l => l.items.length === playing.length && l.items.every((item, i) => item.key === playing[i].key))
  if (same >= 0) return { lists: filled, index: same }
  if (playing.length > 1) return { lists: [{ title: 'Liste en cours', items: playing }, ...filled], index: 0 }
  // Chaîne ouverte seule, par un rappel par exemple : on montre sa catégorie.
  const category = items.find(i => i.key === current.key)?.category
  const index = filled.findIndex(l => l.items === groups.get(category))
  return index >= 0 ? { lists: filled, index } : { lists: [{ title: 'Liste en cours', items: playing }, ...filled], index: 0 }
}

/** Une chaîne et ses voisines, pour zapper : mes chaînes si elle en fait partie, sinon sa catégorie. */
function neighbours(channel, mine, items) {
  for (const list of [mine, items.filter(i => i.category === channel.category)]) {
    const index = list.findIndex(i => i.key === channel.key)
    if (index >= 0 && list.length > 1) return { items: list, index }
  }
  return { items: [channel], index: 0 }
}

module.exports = { arrange, latest, sortReminders, channelLists, neighbours }
