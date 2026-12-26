'use strict'
// Titres, pays, durées et épisode à proposer sur la fiche, et déplacement aux flèches. Chargé par la page, par le guide TV et par les tests.

/** « |FR| », « FHD| », « [VF] », ou une qualité seule comme « 4k » ; puis les séparateurs qui suivent. */
const TAG = /^\s*(?:\|?\s*(?=[A-Z0-9+]*[A-Z])([A-Z0-9+]{2,8})\s*\||\[([A-Z0-9+]{2,8})\]|(4[kK]|[uUfF][hH][dD]|[hH][dD][rR])(?=\s+\S))[\s=:|-]*/

/** Nom sans les étiquettes que les fournisseurs collent devant : « |FR| 4K Titre » donne [FR, 4K] et « Titre ». */
function cleanName(name) {
  const tags = []
  let rest = name
  for (let match; (match = TAG.exec(rest));) {
    tags.push(match.slice(1).find(Boolean).toUpperCase())
    rest = rest.slice(match[0].length)
  }
  return rest.trim() ? { tags: [...new Set(tags)], title: rest.trim() } : { tags: [], title: name.trim() }
}

/** « 02:20:56 » devient « 2 h 20 », « 00:45:10 » « 45 min » ; le reste est laissé tel quel. */
function readableDuration(text) {
  const [, h, m] = /^(\d{1,2}):(\d{2}):\d{2}$/.exec(text.trim()) ?? []
  if (!h) return text
  return Number(h) ? `${Number(h)} h ${m}` : `${Math.max(1, Number(m))} min`
}

/** « 02:20:56 » en secondes ; 0 si ce n'est pas une durée. */
function secondsOf(text) {
  const [, h, m, s] = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(text?.trim() ?? '') ?? []
  return h ? h * 3600 + m * 60 + Number(s) : 0
}

/** « Ma série - S01E03 - Le retour » devient « Le retour » ; sans vrai titre, « Épisode 3 ». */
const episodeTitle = (title, number) => title.replace(/^.*\bS\d{1,2}\s*E\d{1,4}\b[\s\-:.]*/i, '').trim() || `Épisode ${number}`

/** Épisode à proposer : celui en cours, sinon celui qui suit le dernier vu, sinon le premier. `progress(épisode, saison)` donne { position, watched }. */
function nextEpisode(seasons, progress) {
  const all = seasons.flatMap(s => s.episodes.map(episode => ({ season: s.number, episode })))
  const last = all.findLastIndex(({ episode, season }) => { const p = progress(episode, season); return p.watched || p.position > 0 })
  if (last < 0) return all[0] ?? null
  return progress(all[last].episode, all[last].season).position > 0 ? all[last] : all[last + 1] ?? all[last]
}

/** Élément à sélectionner avec une flèche, parmi des rectangles { left, top, right, bottom } ; -1 s'il n'y a rien de ce côté. */
function nextSpot(from, spots, key) {
  const across = key === 'ArrowLeft' || key === 'ArrowRight'
  const forward = key === 'ArrowRight' || key === 'ArrowDown'
  const [start, end, low, high] = across ? ['left', 'right', 'top', 'bottom'] : ['top', 'bottom', 'left', 'right']
  let best = -1, lowest = Infinity
  spots.forEach((to, i) => {
    const gap = forward ? to[start] - from[end] : from[start] - to[end]
    if (gap < -4) return
    const aside = Math.max(0, to[low] - from[high], from[low] - to[high])
    // De côté, on reste sur la même ligne ; de haut en bas, on accepte un élément décalé.
    if (across && aside > 0) return
    const score = Math.max(0, gap) + 3 * aside + Math.abs(to[low] - from[low]) / 20 // à distance égale, le mieux aligné
    if (score < lowest) { lowest = score; best = i }
  })
  return best
}

// Pays francophones, plus les étiquettes de qualité qui ressemblent à un pays.
const FRENCH = new Set(['fr', 'be', 'ch', 'lu', 'mc', 're', 'gp', 'mq', 'gf', 'nc', 'pf', 'hd', 'sd', 'tv', 'vf'])
const FOREIGN = /^(?:usa|ger|deu|ita|esp|spa|por|prt|pol|tur|ara|arb|alb|rom|rou|ned|nld|swe|nor|dan|dnk|gre|grc|rus|ukr|bul|cro|hrv|srb|exy|mex|bra|arg|can|qcf|ind|pak|afr|kur|irn|isr|lat|eng|gbr)$/
const ABROAD = /\b(?:german|deutsch|allemagne|poland|polska|pologne|spain|espagne|espana|ital|portug|turk|turquie|arab|maroc|morocco|alger|tunis|roman|roumanie|netherlands|pays[- ]bas|canad|quebec|united|english|sweden|russia|bulgari|greece|grece|albani|brazil|bresil|africa|afrique|latin|india)/
/** Pays annoncé au début : « |PL| », « DE: », « [IT] » ; null sans étiquette. */
const country = name => /^[\s|[(]*([a-z]{2,3})\s*[|\])=:]|^\s*([a-z]{2,3})\s+-\s/i.exec(name ?? '')?.slice(1).find(Boolean).toLowerCase() ?? null

/** Chaîne ou film d'un autre pays : « |PL| Canal+ » n'a pas le programme de Canal+ en France. */
function isForeign(name, category) {
  for (const text of [name, category]) {
    const code = country(text)
    if (code === 'fr') return false
    if (code && (FOREIGN.test(code) || (code.length === 2 && !FRENCH.has(code)))) return true
  }
  return ABROAD.test((category ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
}

if (typeof module !== 'undefined') module.exports = { cleanName, readableDuration, secondsOf, episodeTitle, nextEpisode, nextSpot, isForeign }
