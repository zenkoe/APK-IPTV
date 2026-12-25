'use strict'
// Films de « Surprends-moi ». Chargé par la page, et par les tests.

const ADULT = /\b(?:xxx|adulte?s?|porn\w*)\b|(?:\+|-)\s?18\b|\b18\s?\+|🔞/i
/** Moins de films que cela, et on verrait toujours les mêmes : on accepte une note plus basse. */
const ENOUGH = 5

/** Ce qu'on peut proposer : ni vu ni commencé ; dans tout le catalogue, rien pour adultes, et rien d'un autre pays s'il reste autre chose. */
function suitable(items, { names = {}, started, foreign, everywhere }) {
  let list = items.filter(m => !started(m))
  if (everywhere) {
    list = list.filter(m => !ADULT.test(names[m.category] ?? ''))
    const near = list.filter(m => !foreign(m.name, names[m.category]))
    if (near.length) list = near
  }
  return list
}

/**
 * Films parmi lesquels tirer au sort : ni vus ni commencés, et bien notés quand le fournisseur donne les notes.
 * @param names nom de chaque catégorie ; @param started film déjà vu ou commencé ; @param foreign (nom, catégorie) d'un autre pays
 * @param everywhere tout le catalogue : on évite alors les films pour adultes et ceux d'autres pays
 */
function surprises(movies, options) {
  const list = suitable(movies, options)
  for (const rating of [7, 6]) {
    const good = list.filter(m => Number(m.rating) >= rating)
    if (good.length >= ENOUGH) return good
  }
  return list
}

/** `count` éléments au hasard, dans un ordre au hasard. */
function draw(list, count, random = Math.random) {
  const left = [...list]
  return Array.from({ length: Math.min(count, left.length) }, () => {
    const i = Math.floor(random() * left.length)
    const picked = left[i]
    left[i] = left.at(-1)
    left.pop()
    return picked
  })
}

if (typeof module !== 'undefined') module.exports = { suitable, surprises, draw }
