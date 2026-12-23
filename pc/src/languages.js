'use strict'
// Choix de la piste audio et des sous-titres. Pistes au format de mpv : { id, lang, title, forced, 'visual-impaired' }.

const SHORT = { fre: 'fr', ger: 'de', dut: 'nl', chi: 'zh', gre: 'el', rum: 'ro', cze: 'cs' }
const FRENCH = /\b(VF|VFF|VFI|VF2|VFQ|TRUEFRENCH|FRENCH|FRE|FRA|FR)\b|fran[cç]ais/i
const QUEBEC = /\bVFQ\b|qu[eé]b|canad/i
const ASIDE = /\bAD\b|comment|audio.?desc|descripti|malvoyant/i
const DEAF = /\bSDH\b|\bCC\b|sourd|malentendant/i
const FORCED = /\bforc(ed|[eé]s?)(?![\p{L}\p{N}])/iu
const NO_SUBTITLES = 'off'

/** Langue d'une piste en deux lettres quand elles existent ; null si le fichier ne la donne pas. */
function codeOf({ lang }) {
  const code = lang?.toLowerCase().split('-')[0].trim()
  if (!code || code === 'und') return null
  try { return SHORT[code] ?? new Intl.Locale(code).language } catch { return code }
}
const isFrench = track => { const code = codeOf(track); return code === 'fr' || code === null && FRENCH.test(track.title ?? '') }
/** Langue connue et autre que le français. Une piste sans indication ne compte pas : c'est le cas courant des films en français. */
const isForeign = track => { const code = codeOf(track); return code !== null && code !== 'fr' }
/** Sous-titres des seuls passages en langue étrangère. */
const isPartial = track => Boolean(track.forced) || FORCED.test(track.title ?? '')

/** Plus c'est bas, plus la piste convient à langue égale. */
function rank(track) {
  const text = track.title ?? ''
  return (track['visual-impaired'] || ASIDE.test(text) ? 4 : 0) + (/^fr-ca$/i.test(track.lang ?? '') || QUEBEC.test(text) ? 2 : 0) + (DEAF.test(text) ? 1 : 0)
}
const best = (tracks, test) => tracks.filter(test).sort((a, b) => rank(a) - rank(b))[0]

/** Piste audio à lancer : la langue demandée pendant cette lecture, sinon le français ; undefined pour laisser celle du fichier. */
const pickAudio = (tracks, asked) => (asked && best(tracks, t => codeOf(t) === asked)) || best(tracks, isFrench)

/**
 * Sous-titres à afficher ; undefined pour aucun. `saved` : dernier choix fait dans la même situation (langue ou NO_SUBTITLES).
 * Sans choix, un film en VO est sous-titré en français, un film en français ne l'est que pour ses passages étrangers.
 */
function pickSubtitles(tracks, saved, foreignAudio) {
  if (saved === NO_SUBTITLES) return undefined
  return (saved && best(tracks, t => (codeOf(t) === saved || saved === 'fr' && isFrench(t)) && !isPartial(t)))
    || (foreignAudio && best(tracks, t => isFrench(t) && !isPartial(t)))
    || best(tracks, t => isFrench(t) && isPartial(t))
}

module.exports = { NO_SUBTITLES, codeOf, isFrench, isForeign, pickAudio, pickSubtitles }
