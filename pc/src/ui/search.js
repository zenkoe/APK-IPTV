'use strict'
// Recherche et filtres des films et séries. Chargé par la page, et par les tests.

const plain = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()
const wordsOf = s => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Titres contenant tous les mots, dans l'ordre d'origine. */
function matching(items, query) {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return items.filter(i => { const n = (i.plain ??= plain(i.name)); return words.every(w => n.includes(w)) })
}

/** Vrai si `a` devient `b` en `max` corrections au plus (lettre en trop, en moins, changée, ou deux inversées). */
function close(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false
  let before = [], row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    if (Math.min(...next) > max) return false
    before = row
    row = next
  }
  return row[b.length] <= max
}

/** Films ou séries, du plus proche au plus lointain : titre, puis acteurs et réalisateur ; sinon, titres à une faute près. */
function find(items, query) {
  const words = wordsOf(query)
  if (!words.length) return items
  const whole = words.join(' ')
  const ranks = [[], [], [], []]
  for (const item of items) {
    const name = (item.plain ??= plain(item.name))
    if (words.every(w => name.includes(w))) {
      const spaced = ` ${wordsOf(name).join(' ')} `
      ranks[spaced.startsWith(` ${whole}`) ? 0 : words.every(w => spaced.includes(` ${w}`)) ? 1 : 2].push(item)
    } else if (item.people) {
      const people = ` ${wordsOf(item.people).join(' ')}`
      if (words.every(w => people.includes(` ${w}`))) ranks[3].push(item)
    }
  }
  const found = ranks.flat()
  if (found.length) return found
  return items.filter(item => {
    const name = wordsOf(item.plain)
    return words.every(w => name.some(n => n.includes(w) || (w.length > 3 && (close(w, n, w.length > 7 ? 2 : 1)))))
  })
}

const SORTS = {
  added: (a, b) => b.added - a.added,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
  name: (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base', numeric: true }),
}
const genresOf = item => (item.genre ? item.genre.split(/[,/|;&]/).map(g => g.trim()).filter(Boolean) : [])
const inYears = (year, choice) => (choice.endsWith('s') ? Math.floor(year / 10) === parseInt(choice) / 10 : year === Number(choice))

/** @param filters {sort, genre, year ('2025' ou '2010s'), rating} ; une valeur vide ne filtre rien. */
function applyFilters(items, { sort, genre, year, rating }) {
  const wanted = genre && plain(genre)
  const kept = !genre && !year && !rating ? items : items.filter(i => (!genre || genresOf(i).some(g => plain(g) === wanted))
    && (!year || inYears(i.year, year)) && (!rating || Number(i.rating) >= Number(rating)))
  return sort ? [...kept].sort(SORTS[sort]) : kept
}

/** Choix que ce catalogue permet : [valeur, libellé]. Une liste vide n'est pas proposée. */
function filterChoices(items) {
  const genres = new Map()
  const years = new Set()
  let rated = false, dated = false
  for (const item of items) {
    for (const g of genresOf(item)) {
      const entry = genres.get(plain(g)) ?? [g, 0]
      entry[1]++
      genres.set(plain(g), entry)
    }
    if (item.year) years.add(item.year)
    rated ||= Boolean(item.rating)
    dated ||= item.added > 0
  }
  const sorted = [...years].sort((a, b) => b - a)
  const recent = sorted.filter(y => y > sorted[0] - 5)
  const decades = new Set(sorted.slice(recent.length).map(y => Math.floor(y / 10) * 10))
  return {
    sort: [...(dated ? [['added', 'Derniers ajouts']] : []), ...(rated ? [['rating', 'Mieux notés']] : []), ...(years.size ? [['year', 'Plus récents']] : []), ['name', 'De A à Z']],
    genre: [...genres.values()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([g]) => [g, g]).sort((a, b) => a[1].localeCompare(b[1], 'fr')),
    year: [...recent.map(y => [String(y), String(y)]), ...[...decades].map(d => [`${d}s`, `Années ${d}`])],
    rating: rated ? [8, 7, 6, 5].map(n => [String(n), `${n} et plus`]) : [],
  }
}

if (typeof module !== 'undefined') module.exports = { plain, matching, find, applyFilters, filterChoices }
