'use strict'
// Ce qui a changé d'une version à l'autre. nouveautes.json sert aux deux applications et à la page de téléchargement :
// un texte pour tous, ou { pc, android } quand il ne concerne qu'un côté ou s'y dit autrement.

/** Versions montrées quand on ignore laquelle était installée avant. */
const LATEST = 3

/** Ordre de deux versions ; « 1.24 » et « 1.24.0 » sont la même. */
function compare(a, b) {
  const [x, y] = [a, b].map(v => v.split('.').map(Number))
  return [0, 1, 2].reduce((found, i) => found || (x[i] ?? 0) - (y[i] ?? 0), 0)
}

/** Versions qui changent quelque chose de ce côté, la plus récente d'abord. */
const forSide = (all, side) => all
  .map(({ version, changes }) => ({ version, changes: changes.map(c => (typeof c === 'string' ? c : c[side])).filter(Boolean) }))
  .filter(v => v.changes.length)

/**
 * Ce que l'utilisateur n'a pas encore vu.
 * @param previous dernière version ouverte ici, si on la connaît ; @param used l'application servait déjà
 */
function unseen(versions, current, previous, used) {
  const upTo = versions.filter(v => compare(v.version, current) <= 0)
  if (previous) return upTo.filter(v => compare(v.version, previous) > 0)
  return used ? upTo.slice(0, LATEST) : []
}

module.exports = { compare, forSide, unseen }
