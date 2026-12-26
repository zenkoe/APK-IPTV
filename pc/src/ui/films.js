'use strict'
// Versions d'un même film (4K, HD, VF, VOSTFR…) et films d'une même saga, d'après leur nom. Chargé par la page, et par les tests.
{
  const { clean, foreign, flat } = typeof module === 'undefined' ? { clean: cleanName, foreign: isForeign, flat: plain }
    : { clean: require('./titles').cleanName, foreign: require('./titles').isForeign, flat: require('./search').plain }

  const QUALITIES = { '4K': '4K', UHD: '4K', '2160P': '4K', FHD: 'Full HD', '1080P': 'Full HD', HD: 'HD', '720P': 'HD', SD: 'SD', '480P': 'SD', CAM: 'CAM', HDCAM: 'CAM', TS: 'CAM', HDTS: 'CAM' }
  const LANGUAGES = { FR: 'VF', VF: 'VF', VFF: 'VF', VFQ: 'VF', VFI: 'VF', FRENCH: 'VF', TRUEFRENCH: 'VF', MULTI: 'MULTI', VOSTFR: 'VOSTFR', VOST: 'VOSTFR', SUBFR: 'VOSTFR', STFR: 'VOSTFR', VO: 'VO', EN: 'VO', ENG: 'VO' }
  const EXTRAS = new Set(['HDR', 'HDR10', 'HDR10+', 'DV', '3D', 'HEVC', 'H265', 'X265', 'ATMOS'])
  const IGNORED = new Set(['H264', 'X264', 'WEBRIP', 'WEB-DL', 'WEBDL', 'BLURAY', 'BDRIP', 'BRRIP', 'DVDRIP', 'HDRIP', 'HDLIGHT'])
  const isTag = word => word in QUALITIES || word in LANGUAGES || EXTRAS.has(word) || IGNORED.has(word)
  /** Écrits en minuscules, ces mots restent des étiquettes ; « cam » ou « ts » peuvent faire partie d'un titre. */
  const ANY_CASE = /^(?:4k|2160p|1080p|720p|480p|vostfr|multi|webrip|bluray|x26[45]|h26[45])$/i

  const FIRST = /^(?:(FR|VF|VOSTFR|VOST|MULTI|VO|EN|FHD|HD)\s*[-:]\s+|(HD|SD|FHD|UHD|4K|3D|VF|VOSTFR|VOST|MULTI)\s+)(?=\S)/ // « FR - Titre », « HD Titre » ; pas « IT - », qui est aussi un film
  const YEAR = /^(?:19|20)\d\d$/
  const GROUPED = /\s*[([]([^()[\]]{1,24})[)\]]\s*$/
  const LAST = /[\s|_-]+([\w+-]{2,10})\s*\|?\s*$/

  /** Titre sans étiquettes ni année ; `known` : année donnée par le fournisseur. */
  function readFilm(name, known = 0) {
    let { tags, title } = clean(name)
    tags = [...tags]
    let year = 0
    for (let first; (first = FIRST.exec(title));) { tags.push(first[1] ?? first[2]); title = title.slice(first[0].length) }
    for (;;) {
      const grouped = GROUPED.exec(title)
      const last = !grouped && LAST.exec(title)
      const rest = title.slice(0, (grouped || last)?.index).trim()
      if (!(grouped || last) || !rest) break
      const words = grouped ? grouped[1].split(/[\s/,|]+/).filter(Boolean) : [last[1]]
      if (words.length === 1 && YEAR.test(words[0]) && !year && (grouped || Number(words[0]) === known || /\s-\s+\d+\s*$/.test(title))) year = Number(words[0])
      else if (words.length && words.every(w => (w === w.toUpperCase() || ANY_CASE.test(w)) && isTag(w.toUpperCase()))) tags.push(...words.map(w => w.toUpperCase()))
      else break
      title = rest.replace(/[\s|_-]+$/, '') || rest
    }
    return { title, year: year || known, tags: [...new Set(tags)] }
  }

  const pick = (tags, table) => tags.map(t => table[t]).find(Boolean) ?? ''
  /** Ce qui distingue une version : { language, quality, extras }. */
  function traits(tags) {
    const extras = tags.filter(t => !(t in QUALITIES) && !(t in LANGUAGES) && !IGNORED.has(t))
    return { language: pick(tags, LANGUAGES), quality: pick(tags, QUALITIES), extras }
  }

  const words = title => flat(title).replace('³', ' 3').split(/[^\p{L}\p{N}]+/u).filter(w => w && w !== 'et' && w !== 'and')
  /** Le même pour tous les noms d'un titre : « Fast & Furious » et « Fast and Furious ». */
  const titleKey = title => words(title).join(' ')

  /**
   * Regroupe les films d'un catalogue. Deux films du même titre mais d'années différentes restent séparés.
   * @param names nom de chaque catégorie
   * @returns { films, of } ; `of` donne le film { title, year, items } d'une clé
   */
  function filmIndex(movies, names = {}) {
    const byTitle = new Map()
    for (const item of movies) {
      const read = readFilm(item.name, item.year || 0)
      const key = titleKey(read.title) || item.key
      const list = byTitle.get(key)
      list ? list.push([item, read]) : byTitle.set(key, [[item, read]])
    }
    const films = []
    const of = new Map()
    for (const list of byTitle.values()) {
      const years = new Set(list.map(([, r]) => r.year).filter(Boolean))
      const groups = years.size < 2 ? [list] : [...Map.groupBy(list, ([, r]) => r.year).values()]
      for (const group of groups) {
        const film = { title: group[0][1].title, year: Math.max(...group.map(([, r]) => r.year)), items: group.map(([item]) => item), names }
        films.push(film)
        for (const item of film.items) of.set(item.key, film)
      }
    }
    return { films, of }
  }

  const ORDER = ['Full HD', 'HD', '', 'SD', '4K', 'CAM'] // la 4K demande un appareil puissant : seulement si on l'a déjà choisie
  /** Plus c'est petit, mieux c'est : français d'abord, puis la qualité préférée. */
  function score(item, names, quality) {
    const { language, quality: own, extras } = traits(readFilm(item.name).tags)
    const spoken = { VF: 0, MULTI: 0, VOSTFR: 2, VO: 3 }[language] ?? (foreign(item.name, names[item.category]) ? 4 : 1)
    return spoken * 100 + (extras.includes('3D') ? 50 : 0) + (own === quality ? 0 : 1 + ORDER.indexOf(own))
  }
  const best = (items, names, quality) => items.map(i => [score(i, names, quality), i]).reduce((a, b) => (b[0] < a[0] ? b : a))[1]

  /** Une entrée par film, à la place de la première rencontrée. @param first garder celle-ci au lieu de choisir la meilleure version */
  function oneEach(items, index, { quality, first } = {}) {
    const groups = new Map()
    for (const item of items) {
      const film = index.of.get(item.key) ?? item.key
      const group = groups.get(film)
      group ? group.push(item) : groups.set(film, [item])
    }
    return [...groups].map(([film, group]) => (first || group.length < 2 ? group[0] : best(group, film.names, quality)))
  }

  /** Versions d'un film, la meilleure d'abord : [{ item, label, quality, language }]. Leur ordre ne dépend pas du choix en cours. */
  function versions(item, index) {
    const film = index.of.get(item.key)
    if (!film || film.items.length < 2) return []
    const used = new Map()
    return film.items.map(i => [score(i, film.names), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => {
      const { language, quality: own, extras } = traits(readFilm(i.name).tags)
      const label = [language, own, ...extras].filter(Boolean).join(' ') || 'Normale'
      const count = (used.get(label) ?? 0) + 1
      used.set(label, count)
      return { item: i, label: count > 1 ? `${label} (${count})` : label, quality: own, language }
    })
  }

  /** Étiquettes à montrer sur l'affiche : la langue, français d'abord, ou le pays annoncé (« PL »), puis la 4K si une version l'a. */
  function posterTags(items) {
    const tags = items.map(i => readFilm(i.name).tags)
    const languages = tags.map(t => pick(t, LANGUAGES))
    const language = ['VF', 'MULTI', 'VOSTFR', 'VO'].find(l => languages.includes(l)) ?? tags.flat().find(t => !isTag(t) && foreign(`|${t}|`))
    return [language, tags.some(t => pick(t, QUALITIES) === '4K') && '4K'].filter(Boolean)
  }

  /** Titre à montrer pour un film ou une série, sans étiquettes. L'année reste quand le fournisseur l'écrit : elle distingue deux « Dune ». */
  function shownName(items) {
    const read = items.map(i => readFilm(i.name, i.year || 0))
    const { title } = read[0]
    const year = read.find((r, i) => r.year && items[i].name.includes(r.year) && !title.includes(r.year))?.year
    return year ? `${title} (${year})` : title
  }

  // --- Sagas ---

  const NUMBER = '(?:\\d{1,4}|[ivx]{1,5})'
  const PART = '(?:partie|chapitre|volume|vol|episode|part|chapter|acte|tome|volet)'
  const ENDING = new RegExp(`(?:\\s+${PART}\\s+(?:${NUMBER}|une?|deux|trois|quatre|one|two|three)|\\s+(?:\\d+(?:e|eme|ere?)|premiere?|deuxieme|seconde?|troisieme|quatrieme|derniere?)\\s+${PART}|\\s+${NUMBER})$`)
  const COMMON = new Set('dans pour avec sans tout tous toute toutes cette notre votre leur mais plus tres very york angeles film petit petite grand grande monde histoire bien mise from with this that your'.split(' '))

  /** Début commun aux films d'une saga : { base, name }. `name` : les deux premiers mots marquants, comme « harry potter ». */
  function sagaOf(title) {
    const head = flat(title).replace(/mission\s*:\s*impossible/, 'mission impossible').split(/\s*:\s+|\s+[-–—|]\s+/)[0]
    const list = words(head)
    let base = list.join(' ')
    for (let shorter; (shorter = base.replace(ENDING, '')) !== base && shorter;) base = shorter
    const strong = list.flatMap((w, i) => (w.length > 3 && !COMMON.has(w) && !/^\d+$/.test(w) ? [i] : []))
    return { base, name: strong.length > 1 && strong[1] < 4 ? list.slice(0, strong[1] + 1).join(' ') : null }
  }

  /** Version à proposer d'un autre film de la saga ; rien s'il n'est que dans une autre langue, sauf si `item` l'est aussi. */
  function sagaVersion(film, item, own, quality) {
    const one = best(film.items, film.names, quality)
    return foreign(item.name, own.names[item.category]) || !foreign(one.name, film.names[one.category]) ? one : null
  }
  /** Les autres films de la saga, du plus ancien au plus récent. */
  function saga(item, index, quality) {
    const film = index.of.get(item.key)
    if (!film) return []
    for (const f of index.films) f.saga ??= sagaOf(f.title)
    const { base, name } = film.saga
    const named = name ? index.films.filter(f => f.saga.name === name) : []
    const same = new Set([...index.films.filter(f => f.saga.base === base), ...(named.length > 2 ? named : [])])
    same.delete(film)
    const list = [...same].map(f => ({ film: f, item: sagaVersion(f, item, film, quality) })).filter(s => s.item)
    const dated = list.every(s => s.film.year)
    return list.sort((a, b) => (dated ? a.film.year - b.film.year : 0) || a.film.title.localeCompare(b.film.title, 'fr', { numeric: true, sensitivity: 'base' }))
      .slice(0, 24).map(s => s.item)
  }

  const films = { readFilm, titleKey, filmIndex, oneEach, versions, posterTags, shownName, sagaOf, sagaVersion, saga }
  if (typeof module !== 'undefined') module.exports = films
  else Object.assign(globalThis, films)
}
