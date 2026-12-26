'use strict'
// « Films similaires » et « Séries similaires » : des titres jamais vus qui ressemblent à ceux qu'on a vus. Chargé par la page, et par les tests.
{
  const { flat, some } = typeof module === 'undefined' ? { flat: plain, some: draw } : { flat: require('./search').plain, some: require('./surprise').draw }

  /** Genres, en français ou en anglais, lus dans le genre donné par le fournisseur et dans le nom de la catégorie. */
  const GENRES = [/\baction\b/, /\b(?:aventures?|adventures?)\b/, /\b(?:animations?|animes?|mangas?|cartoons?)\b/, /\b(?:comed(?:ie|ies|y)|humour|sitcoms?)\b/,
    /\b(?:crimes?|polic(?:ier|iers|iere|ieres)|gangsters?|polars?)\b/, /\bdocumenta(?:ires?|ry|ries)\b/, /\b(?:drames?|dramas?|dramatiques?)\b/,
    /\b(?:famil(?:le|ial|iale|y)|enfants?|kids?|jeunesse|children)\b/, /\b(?:fantastiques?|fantasy|fantaisie)\b/, /\b(?:histoire|historiques?|history|historical|biographies?|biography|biopics?)\b/,
    /\b(?:horreurs?|horror|epouvante)\b/, /\b(?:musi(?:que|c|cal|cale|caux|cales)|concerts?)\b/, /\b(?:mysteres?|mystery)\b/, /\b(?:romances?|romantiques?|amour)\b/,
    /\b(?:science.?fiction|sci.?fi|sf)\b/, /\b(?:thrillers?|suspense)\b/, /\b(?:guerres?|war|militaires?)\b/, /\bwesterns?\b/, /\b(?:noel|christmas|xmas)\b/,
    /\b(?:realite|reality|talk|emissions?)\b/, /\b(?:sports?|football)\b/, /\b(?:spectacles?|stand.?up|theatre)\b/, /\b(?:telenovelas?|soap|feuilletons?)\b/]

  const read = new Map()
  /** Un bit par genre trouvé dans ce texte. */
  function genreMask(text) {
    if (!text) return 0
    if (!read.has(text)) read.set(text, GENRES.reduce((mask, genre, i) => (genre.test(flat(text)) ? mask | 1 << i : mask), 0))
    return read.get(text)
  }

  const SEEDS = 12 // derniers titres vus dont on part, et autant d'autres au hasard
  const MOST = 60 // titres proposés
  const ENOUGH = 24 // quand on n'est pas sûr du genre, on en propose moins
  const NEAR = 150 // titres de même genre dont on compare aussi les acteurs
  const people = text => flat(text ?? '').split(/[,;|/•\n]+/).map(n => n.trim()).filter(n => n.length > 4)

  /**
   * Titres qui ressemblent à ceux qu'on a vus : { item, because, loved, sure, vague }. `because` : nom du titre vu, `loved` s'il a un « J'aime » ; `sure` : faux si seul le nom des catégories les rapproche ; `vague` : vrai s'ils ne partagent que la même catégorie.
   * @param pool titres possibles ; @param seen titres vus, le dernier d'abord ; @param names nom de chaque catégorie
   * @param known genre et acteurs lus sur les fiches, par clé ; @param sagaOf autres films de la saga d'un titre
   * @param liked titres aimés ; @param start ceux dont on part aussi, tous sinon ; @param disliked titres qu'on n'a pas aimés : ce qui leur ressemble recule, et leur saga disparaît
   */
  function similar(pool, seen, { names = {}, known = new Map(), sagaOf = () => [], nameOf = i => i.name, random = Math.random, liked = [], disliked = [], start = liked } = {}) {
    if (!pool.length || !seen.length && !start.length) return []
    const genreOf = item => genreMask(known.get(item.key)?.genre ?? item.genre)
    const maskOf = item => genreOf(item) | genreMask(names[item.category])
    const masks = pool.map(maskOf)
    // Deux westerns se ressemblent plus que deux drames : un genre rare compte davantage.
    const weights = GENRES.map((_, i) => Math.log(2 + pool.length / (1 + masks.reduce((n, m) => n + (m >> i & 1), 0))))
    const weigh = mask => weights.reduce((sum, w, i) => (mask >> i & 1 ? sum + w : sum), 0)
    const loved = new Set(start.map(i => i.key))
    const refused = new Set(disliked.flatMap(i => [i, ...sagaOf(i)]).map(i => i.key))
    const rest = seen.filter(i => !loved.has(i.key) && !refused.has(i.key))
    const used = new Set([...liked, ...seen, ...disliked].map(nameOf))
    const seeds = some([...some(start, SEEDS, random), ...rest.slice(0, SEEDS), ...some(rest.slice(SEEDS), SEEDS, random)], SEEDS * (start.length ? 3 : 2), random)
    if (!seeds.length) return []
    const each = Math.max(3, Math.ceil(MOST / seeds.length))

    // Ce que disent les « J'aime » et « J'aime pas » : entre -1 et 1 par genre, puis un avis par acteur.
    const votes = GENRES.map((_, i) => { const count = list => list.reduce((n, t) => n + (genreOf(t) >> i & 1), 0); const [yes, no] = [count(liked), count(disliked)]; return (yes - no) / (yes + no + 1) })
    const tastes = new Map()
    const tasteOf = mask => {
      if (!tastes.has(mask)) { const own = votes.filter((_, i) => mask >> i & 1); tastes.set(mask, own.length ? own.reduce((a, b) => a + b) / own.length : 0) }
      return tastes.get(mask)
    }
    const castOf = item => people(known.get(item.key)?.people ?? item.people)
    const [stars, others] = [liked, disliked].map(list => new Set(list.flatMap(castOf)))
    const troupe = [...stars].filter(n => !others.has(n)).map(n => [n, 0.8]).concat([...others].filter(n => !stars.has(n)).map(n => [n, -0.8]))

    const found = seeds.map(seed => {
      const mask = maskOf(seed)
      const certain = genreOf(seed) > 0
      const alike = new Map()
      const saga = new Set(sagaOf(seed).map(i => i.key))
      let near = []
      let floor = -Infinity
      const best = count => { near.sort((a, b) => b.score - a.score); near.length = Math.min(near.length, count) }
      pool.forEach((item, i) => {
        if (refused.has(item.key)) return
        if (!alike.has(masks[i])) alike.set(masks[i], mask & masks[i] ? weigh(mask & masks[i]) / weigh(mask | masks[i]) : 0)
        // Sans leur vrai genre, deux titres d'une catégorie « Action » ne se ressemblent qu'à moitié.
        const both = certain && genreOf(item) > 0
        const same = alike.get(masks[i]) * (both ? 1 : 0.5)
        const sure = (both && same >= 0.25) || saga.has(item.key)
        if (!sure && (both || !(same >= 0.125 || item.category === seed.category))) return
        const rating = Number(item.rating) || 0
        const score = 3 * same + (saga.has(item.key) ? 4 : 0) + (rating ? 0.7 * Math.max(-1, Math.min(1, (rating - 5) / 3)) : 0)
          + (seed.year && item.year ? 0.6 * (1 - Math.min(1, Math.abs(seed.year - item.year) / 20)) : 0) + 1.2 * tasteOf(masks[i])
        if (score <= floor) return
        near.push({ item, score, sure, vague: !same })
        if (near.length >= NEAR * 4) { best(NEAR); floor = near.at(-1).score }
      })
      best(NEAR)
      const cast = castOf(seed)
      if (cast.length || troupe.length) for (const one of near) {
        const his = flat(known.get(one.item.key)?.people ?? one.item.people ?? '')
        const shared = his ? cast.filter(name => his.includes(name)).length : 0
        one.score += Math.min(2.5, 1.2 * shared) + (his ? Math.max(-1.6, Math.min(1.6, troupe.reduce((sum, [name, vote]) => (his.includes(name) ? sum + vote : sum), 0))) : 0)
        one.sure ||= shared > 0
      }
      // Les plus proches d'abord, avec un peu de hasard : chaque recherche donne d'autres idées. Le meilleur est à la fin.
      best(Math.max(12, each * 2))
      return near.map(one => ({ ...one, rank: one.score + random() })).sort((a, b) => a.rank - b.rank)
    })

    // Un titre pour chacun de ceux qu'on a vus, puis un deuxième… : les idées restent variées.
    const because = seeds.map(seed => ({ because: nameOf(seed), loved: loved.has(seed.key) }))
    const result = []
    for (let turn = 0; turn < each && result.length < MOST * 2; turn++) found.forEach((near, s) => {
      while (near.length) {
        const { item, sure, vague } = near.pop()
        const name = nameOf(item)
        if (used.has(name)) continue
        used.add(name)
        return result.push({ item, ...because[s], sure, vague })
      }
    })
    // Les ressemblances certaines, puis les genres devinés, et la seule catégorie s'il n'y a rien d'autre.
    const sure = result.filter(r => r.sure)
    const guessed = result.filter(r => !r.sure)
    const maybe = guessed.some(r => !r.vague) || sure.length >= 4 ? guessed.filter(r => !r.vague) : guessed
    return [...sure, ...maybe.slice(0, Math.max(0, ENOUGH - sure.length))].slice(0, MOST)
  }

  const all = { genreMask, similar }
  if (typeof module !== 'undefined') module.exports = all
  else Object.assign(globalThis, all)
}
