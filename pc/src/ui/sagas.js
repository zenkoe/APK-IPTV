'use strict'
// Sagas dont l'histoire ne suit pas l'ordre des sorties, d'après sagas.json. Mêmes règles que sur Android (Sagas.kt).
{
  const { titleKey, sagaOf, sagaVersion, saga } = typeof module === 'undefined' ? globalThis : require('./films')

  const PARTS = new Set(['partie', 'chapitre', 'volume', 'vol', 'episode', 'part', 'chapter', 'acte', 'tome', 'volet'])
  const COUNTS = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', premier: '1', premiere: '1', deuxieme: '2', second: '2', seconde: '2' }
  const ARTICLES = new Set(['le', 'la', 'les', 'l'])
  const word = w => COUNTS[w] ?? w.replace(/^(\d+)(?:ere?|re|e|eme|st|nd)$/, '$1')

  /** « Star Wars, épisode IV : Un nouvel espoir » et « Star Wars 4 - Un nouvel espoir » donnent « star wars 4 un nouvel espoir ». */
  function sagaKey(title) {
    const list = titleKey(title).split(' ').filter(w => !PARTS.has(w)).map(word)
    return (list.length > 1 && ARTICLES.has(list[0]) ? list.slice(1) : list).join(' ')
  }

  /**
   * Lit sagas.json : [{ name, starts, films: [[numéro TMDB, année et mois de sortie, noms]] }], les films dans l'ordre de l'histoire.
   * Noms : « x » le titre entier, « =x » seulement si l'année est connue, « +x » la fin d'un titre qui commence par l'un des `starts`.
   */
  function readSagas(list) {
    const table = { ids: new Map(), names: new Map(), starts: new Map(), heads: new Set() }
    for (const { name, starts, films } of list) {
      const all = { name }
      const places = films.map(([tmdb, date, names], rank) => {
        const place = { saga: all, rank, date, tails: [] }
        table.ids.set(String(tmdb), place)
        for (const text of names.split('|')) {
          if (text[0] === '+') { place.tails.push(text.slice(1)); continue }
          const key = text.replace(/^=/, '')
          table.names.set(key, [...(table.names.get(key) ?? []), { place, sure: key === text }])
          table.heads.add(key.split(' ')[0])
        }
        return place
      })
      for (const start of starts) { table.starts.set(start, [...(table.starts.get(start) ?? []), ...places]); table.heads.add(start.split(' ')[0]) }
    }
    return table
  }

  /** Place d'un film dans l'histoire de sa saga ; null si elle n'est pas sûre. */
  function placeOf(film, table) {
    for (const { tmdb } of film.items) if (table.ids.has(tmdb)) return table.ids.get(tmdb)
    film.saga ??= sagaOf(film.title)
    const first = film.saga.base.split(' ')
    if (!table.heads.has(word(first[0])) && !(ARTICLES.has(first[0]) && first[1] && table.heads.has(word(first[1])))) return null
    const key = sagaKey(film.title)
    // Sans année ni numéro, un titre court est trop courant pour être sûr.
    const unknown = !film.year && !film.items.some(i => i.tmdb)
    const near = (place, gap = 1) => Math.abs(film.year - Math.floor(place.date / 100)) <= gap
    const long = key.includes(' ') || key.length > 7 || table.starts.has(key)
    let found = (table.names.get(key) ?? []).filter(n => (film.year ? near(n.place, n.sure ? 2 : 1) : unknown && n.sure && long)).map(n => n.place)
    if (!found.length) {
      let longest = 0
      for (const [start, places] of table.starts) {
        if (!key.startsWith(`${start} `)) continue
        for (const place of places) {
          if (film.year ? !near(place) : !unknown) continue
          for (const tail of place.tails) {
            if (tail.length < longest || key.length <= start.length + tail.length || !key.endsWith(` ${tail}`)) continue
            if (tail.length > longest) { longest = tail.length; found = [] }
            if (!found.includes(place)) found.push(place)
          }
        }
      }
    }
    if (found.length > 1) found = found.filter(p => Math.floor(p.date / 100) === film.year)
    return found.length === 1 ? found[0] : null
  }

  /** Place de chaque film du catalogue qui en a une, cherchée une seule fois. */
  const placesIn = (index, table) => (index.places ??= new Map(index.films.flatMap(f => { const place = placeOf(f, table); return place ? [[f, place]] : [] })))

  /**
   * La saga d'un film dans les deux ordres, lui compris : { name, released, story, loose }, ou null si on ne la connaît pas.
   * `released` : par date de sortie. `story` : dans l'ordre de l'histoire, null s'il n'y change rien ; `loose` : ceux dont on n'y connaît pas la place.
   */
  function storyline(item, index, table, quality) {
    const film = index.of.get(item.key)
    const places = film && placesIn(index, table)
    const mine = places?.get(film)
    if (!mine) return null
    // Le même film peut être au catalogue sous deux titres : on n'en montre qu'un.
    const copies = new Map([[mine, [item]]])
    for (const [f, place] of places) if (place.saga === mine.saga && place !== mine) copies.set(place, [...(copies.get(place) ?? []), ...f.items])
    const list = [...copies].map(([place, items]) => ({ item: sagaVersion({ items, names: film.names }, item, film, quality), date: place.date, rank: place.rank })).filter(o => o.item)
    const loose = saga(item, index, quality).map(i => ({ film: index.of.get(i.key), item: i })).filter(o => !places.has(o.film))
      .map(o => ({ ...o, date: o.film.year ? o.film.year * 100 + 13 : Infinity }))
    const story = [...list].sort((a, b) => a.rank - b.rank)
    return {
      name: mine.saga.name,
      released: [...list, ...loose].sort((a, b) => (a.date === b.date ? a.rank - b.rank || 0 : a.date - b.date)).map(o => o.item),
      story: story.some((o, i) => i && o.date < story[i - 1].date) ? story.map(o => o.item) : null,
      loose: loose.map(o => o.item),
    }
  }

  const sagas = { sagaKey, readSagas, placeOf, placesIn, storyline }
  if (typeof module !== 'undefined') module.exports = sagas
  else Object.assign(globalThis, sagas)
}
