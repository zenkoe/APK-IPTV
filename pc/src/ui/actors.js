'use strict'
// Films et séries d'un acteur, retrouvés dans le catalogue. Chargé par la page, et par les tests.
{
  const { key, people } = typeof module === 'undefined' ? { key: titleKey, people: plain } : { key: require('./films').titleKey, people: require('./search').plain }

  const near = (a, b) => !a || !b || Math.abs(a - b) < 2 // une année d'écart : sortie en France plus tard
  const head = title => title.split(/\s*:\s+|\s+[-–—]\s+/)[0]

  /** Titres du catalogue par nom, par début de nom et par numéro TMDB. `index` vient de filmIndex. */
  function titleTable(index) {
    const names = new Map(), heads = new Map(), numbers = new Map()
    const add = (map, k, film) => { if (k) map.has(k) ? map.get(k).push(film) : map.set(k, [film]) }
    for (const film of index.films) {
      add(names, key(film.title), film)
      if (head(film.title) !== film.title) add(heads, key(head(film.title)), film)
      for (const item of film.items) if (item.tmdb) add(numbers, item.tmdb, film)
    }
    return { names, heads, numbers }
  }

  /** Le film du catalogue qui correspond à ce titre, ou rien. */
  function lookup({ titles, year, tmdb }, { names, heads, numbers }) {
    const exact = tmdb && numbers.get(tmdb)
    if (exact) return exact
    const named = titles.flatMap(t => names.get(key(t)) ?? []).filter(f => near(f.year, year))
    if (named.length) return named.some(f => f.year === year) ? named.filter(f => f.year === year) : named
    // « Dune » et « Dune : Première partie » : seulement si l'année est la même.
    return year ? titles.flatMap(t => [...(heads.get(key(t)) ?? []), ...(head(t) !== t ? names.get(key(head(t))) ?? [] : [])]).filter(f => f.year === year) : []
  }

  /**
   * Ce que le catalogue a d'un acteur. @param works sa filmographie ; @param name son nom, cherché aussi dans la distribution donnée par le fournisseur
   * @param catalogs { movie, series } : { index, table } de chaque catalogue reçu
   * @returns { movie, series, missing } ; films de filmIndex, du plus récent au plus ancien, et titres absents
   */
  function filmography(works, name, catalogs) {
    const found = { movie: new Map(), series: new Map() }
    const missing = []
    for (const work of works) {
      const kind = work.series ? 'series' : 'movie'
      const films = catalogs[kind] ? lookup(work, catalogs[kind].table) : []
      for (const film of films) if (!found[kind].has(film)) found[kind].set(film, work.year || film.year)
      if (!films.length) missing.push(work)
    }
    const wanted = ` ${people(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `
    for (const kind of ['movie', 'series']) {
      for (const film of catalogs[kind]?.index.films ?? []) {
        if (!found[kind].has(film) && film.items.some(i => i.people && ` ${people(i.people).split(/[^\p{L}\p{N}]+/u).join(' ')} `.includes(wanted))) found[kind].set(film, film.year)
      }
    }
    const ordered = map => [...map].sort((a, b) => b[1] - a[1]).map(([film]) => film)
    return { movie: ordered(found.movie), series: ordered(found.series), missing }
  }

  /** Noms d'une distribution : « Vin Diesel, Jason Momoa (Dante) ». */
  const castNames = cast => {
    const names = (cast ?? '').split(/[,;|/•\n]+/).map(n => n.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()).filter(n => n.length > 1 && n.length < 60 && /\p{L}/u.test(n))
    return names.filter((n, i) => names.findIndex(m => people(m) === people(n)) === i).slice(0, 20)
  }

  /** « Vin Diesel » donne « VD », à la place d'une photo. */
  const initials = name => name.split(/[\s-]+/).filter(w => /^\p{L}/u.test(w)).map(w => w[0].toUpperCase()).filter((_, i, all) => i === 0 || i === all.length - 1).join('')

  /** Autre adresse d'une photo de Wikimedia, plus lente mais sûre : si l'adresse directe ne marche pas. */
  const otherPhoto = url => {
    const [, width, file] = /\/thumb\/.*\/(\d+)px-([^/]+)$/.exec(url) ?? []
    return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?width=${width}` : url
  }

  /** La même personne : par son numéro, ou par son nom quand l'un des deux n'en a pas. */
  const samePerson = (a, b) => (a.id && b.id ? a.id === b.id : people(a.name) === people(b.name))
  const kept = ({ id, name, photo }) => ({ id: id ?? null, name, photo: photo ?? null })
  /** Acteurs préférés avec celui-ci en plus, ou en moins s'il y était. */
  const toggleActor = (mine, person) => (mine.some(a => samePerson(a, person)) ? mine.filter(a => !samePerson(a, person)) : [...mine, kept(person)])
  /** Un préféré dont on n'avait que le nom : on garde ce qu'on sait maintenant de lui. */
  const renewActor = (mine, person) => (person.id ? mine.map(a => (samePerson(a, person) && (!a.id || !a.photo) ? { ...kept(person), name: a.name } : a)) : mine)

  const actorKey = person => person.id ?? people(person.name)
  /**
   * Compare les titres d'un acteur avec ceux qu'on lui connaissait. Une version de plus d'un film n'est pas une nouveauté.
   * @param known clés connues, rien la première fois : tout est alors retenu sans rien annoncer
   * @param his { movie, series } de filmography ; @param since en secondes : un titre ajouté avant n'est pas nouveau, on vient seulement d'apprendre qu'il y joue
   * @returns { known, fresh } ; `fresh` : [{ kind, film }]
   */
  function newWorks(known, his, since) {
    const all = ['movie', 'series'].flatMap(kind => his[kind].map(film => ({ kind, film, key: `${kind}:${key(film.title)}` })))
    const had = new Set(known ?? [])
    const fresh = known ? all.filter(w => !had.has(w.key) && w.film.items.some(i => !i.added || i.added >= since)) : []
    return { known: [...new Set([...had, ...all.map(w => w.key)])], fresh: fresh.map(({ kind, film }) => ({ kind, film })) }
  }

  const actors = { actorKey, newWorks, otherPhoto, titleTable, filmography, castNames, initials, samePerson, toggleActor, renewActor }
  if (typeof module !== 'undefined') module.exports = actors
  else Object.assign(globalThis, actors)
}
