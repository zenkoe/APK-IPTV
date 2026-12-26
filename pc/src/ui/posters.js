'use strict'
// Affiche dessinée pour un titre qui n'en a pas. Même calcul que Poster.kt : un titre a la même sur PC et sur la télé.

{
  const { key } = typeof module === 'undefined' ? { key: titleKey } : { key: require('./films').titleKey }
  /** Dégradés, du haut vers le bas : assez sombres pour un titre blanc. */
  const POSTER_COLORS = [
    ['#5b3fa8', '#1a1233'], ['#2f5fa8', '#0e1a33'], ['#a33a4a', '#2a0f18'], ['#2e8468', '#0c2420'], ['#a86a28', '#2c1a0c'],
    ['#a8478a', '#2a1026'], ['#2d8296', '#0b2229'], ['#56627a', '#141926'], ['#a8553a', '#2a130d'], ['#4450b5', '#12143a'],
  ]

  /** Largeur d'un mot, en part de la taille du texte : les capitales sont plus larges. */
  const width = word => word.split('').reduce((sum, c) => sum + (c === c.toLowerCase() ? 0.6 : 0.76), 0)

  /**
   * @param name titre affiché, avec ou sans son année : « Dune (2021) »
   * @returns {title, year, color} et `size`, la taille du titre en centièmes de la place en largeur : le mot le plus long y tient
   */
  function posterOf(name) {
    const [, title, year] = /^(.+?)(?:\s*\((\d{4})\))?$/s.exec(name) ?? [null, name, undefined]
    const text = key(title) || title
    let hash = 0
    for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0
    const size = title.length <= 12 ? 18 : title.length <= 24 ? 14 : title.length <= 40 ? 11.5 : 10
    const widest = Math.max(1, ...title.split(/[\s-]+/).map(width))
    return { title, year: year ?? '', color: (Math.imul(hash, 0x9e3779b1) >>> 16) % POSTER_COLORS.length, size: Math.max(6, Math.min(size, 98 / widest)) }
  }

  const posters = { POSTER_COLORS, posterOf }
  if (typeof module !== 'undefined') module.exports = posters
  else Object.assign(globalThis, posters)
}
