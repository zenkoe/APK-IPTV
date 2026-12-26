'use strict'
// Noms des catégories tels qu'on les montre : « |FR| NOUVEAUTE 2026 » devient « Nouveautés 2026 ». Mêmes règles que sur Android (Categories.kt).
// Partout ailleurs, c'est le nom du fournisseur qui sert : il dit la langue et le pays.
{
  /** Étiquettes qui ne disent rien de plus que la rubrique où l'on est déjà. */
  const USELESS = new Set(['FR', 'FRA', 'VF', 'VOD', 'SRS', 'SRIES', 'FRENCH'])
  /** Étiquettes gardées, à la suite du nom : « |EN| ACTION » devient « Action · EN ». */
  const KEPT = new Set(('MULTI VOSTFR VOST VO SUB 4K UHD FHD HD SD HEVC HDR 3D BE CH LU QC CA QCF EN ENG UK US USA GB GBR DE GER DEU IT ITA ES ESP SP SPA PT POR PRT PL POL TR TUR AR ARA ARB AL ALB RO ROM ROU ' +
    'NL NED NLD SE SWE NO NOR DK DAN DNK FI GR GRE RU RUS UA UKR BG BUL HR CRO RS SRB EXY EU MX MEX BR BRA IN IND PK PAK AF AFR KU KUR IR IRN IL ISR LAT LATAM MA DZ TN EG SN CI CM CD ML ASIA').split(' '))
  /** Mots courts qui restent en minuscules, sauf au début. */
  const SMALL = new Set('de du des d et la le les l au aux en sur par pour ou un une dans avec sans vs the of and in'.split(' '))
  /** Sigles : ils restent en capitales. Ceux sans voyelle (TNT, RMC, NFL…) n'ont pas besoin d'être ici. */
  const INITIALS = new Set(('VO VOD VOSTFR VOST MULTI UHD HEVC USA UK US EU UE UA BE CA ES UFC NBA MMA ABC ESPN OCS TVA LCI ITV ADN OM OL UEFA FIFA VIP EPG IPTV AMC HBO AEW IMAX DAZN ARD ACL ' +
    'II III IV VI VII VIII').split(' '))
  /** Pays qu'une étiquette répète : « |BE| BELGIQUE ». */
  const NAMED = { BE: 'belgique', CH: 'suisse', LU: 'luxembourg', QC: 'québec', QCF: 'québec', CA: 'canada', IT: 'ital', ES: 'espagn', PT: 'portug', DE: 'alleman', TR: 'tur', PL: 'polo', NL: 'pays-bas', MA: 'maroc', DZ: 'algérie', TN: 'tunisie', SN: 'sénégal', US: 'usa', AR: 'arab' }
  /** Accents que les capitales perdent, et marques à l'écriture bien à elles. */
  const SPELLED = new Map(Object.entries({ bein: 'beIN', imdb: 'IMDb', mycanal: 'myCANAL', nouveaute: 'Nouveautés', youtube: 'YouTube', motogp: 'MotoGP', a: 'à' }))
  for (const w of ('Nouveautés Série Séries Comédie Comédies Cinéma Cinémas Ciné Noël Général Générale Générales Généraux Généraliste Généralistes Chaîne Chaînes Découverte Découvertes Régional Régionale Régionales Régionaux Région Régions ' +
    'Événement Événements Évènement Évènements Météo Théâtre Théâtres Année Années Mystère Mystères Télé Télévision Téléfilm Téléfilms Téléréalité Réalité Émission Émissions Étranger Étrangers Étrangère Étrangères Été Éducation ' +
    'Éducatif Éducative Éducatives Épouvante Épique Érotique Spécial Spéciale Spéciaux Spéciales Coréen Coréens Coréenne Coréennes Corée Québec Québécois Québécoise Algérie Algérien Algériens Sénégal Guinée Bénin Réunion Brésil ' +
    'Brésilien Israël Suède Norvège Grèce Méditerranée Caraïbes Récent Récents Récente Récentes Dernière Dernières Première Premières Héros Américain Américains Américaine Américaines Européen Européens Européenne Européennes ' +
    'Inédit Inédits Bientôt Intégrale Intégrales Vidéo Vidéos Catégorie Catégories Privé Privée Privées Présente Biographie Société Santé Beauté Océan Égypte Éthiopie Équateur Équitation Athlétisme Vénézuéla Pérou Haïti ' +
    'Clôture Préféré Préférés Sélection Sélections Animé Animés Médiéval Policière Policières Familiale Rétro Musée Métrage Métrages Qualité Hébreu Arménie Géorgie Slovénie Macédoine Bosnie Indonésie Thaïlande Malaisie Népal Écosse').split(' ')) {
    const plain = w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    if (!SPELLED.has(plain)) SPELLED.set(plain, w)
  }

  /** Dessins et traits que les fournisseurs mettent autour des noms : ★ ◉ ▎ ┃ ➤, drapeaux, « ### ». */
  const DRAWN = /[\u2190-\u2bff\u{1f000}-\u{1faff}\ufe0f\u200b-\u200f¦|‖#*=~_<>«»•·]+/gu
  const GAP = '\u0001'
  const EDGES = new RegExp(`^[\\s${GAP}:;,.\\-–—/]+|[\\s${GAP}:;,\\-–—/]+$`, 'g')
  const TAG = new RegExp(`^(?:[([]\\s*([A-Z0-9]{2,7})\\s*[)\\]][\\s${GAP}:\\-–—]*|([A-Z0-9]{2,7})\\s*(?:${GAP}[\\s${GAP}:\\-–—]*|:\\s*|\\s[-–—]+\\s+))(?=\\S)`)
  const LAST = new RegExp(`(?<=\\S)\\s*(?:[([]\\s*([A-Z0-9]{2,7})\\s*[)\\]]|(?:${GAP}|\\s[-–—]+\\s)[\\s${GAP}]*([A-Z0-9]{2,7}))$`)

  /** Étiquettes et reste d'un nom. */
  function split(name) {
    let rest = name.normalize('NFC').replace(DRAWN, GAP).replace(EDGES, '')
    const tags = []
    for (const [pattern, before] of [[TAG, true], [LAST, false]]) {
      for (let match; (match = pattern.exec(rest));) {
        const tag = match[1] ?? match[2]
        if (!USELESS.has(tag) && !KEPT.has(tag)) break
        rest = (before ? rest.slice(match[0].length) : rest.slice(0, match.index)).replace(EDGES, '')
        tags.push(tag)
      }
    }
    // « FR ACTION », « FR-ACTION » : la France est le seul pays qu'on enlève sans autre séparateur.
    const alone = /^(?:(?:VOD[\s-]+)?FR[\s-]+(?:VOD\s+)?|VOD\s+)(?=[\p{L}\d]{2})/u.exec(rest)
    return { tags, rest: alone ? rest.slice(alone[0].length) : rest }
  }

  /** Un mot en capitales, écrit normalement. @param first début du nom, ou juste après un séparateur */
  function spelled(word, first, before) {
    const rank = /^(\d+)(ER|ERE|EME|E|S)$/.exec(word) // « 1ERE », « 90S »
    if (rank) return rank[1] + { ER: 'er', ERE: 'ère', EME: 'ème', E: 'e', S: 's' }[rank[2]]
    const plus = word.endsWith('+') ? '+' : ''
    const bare = plus ? word.slice(0, -1) : word
    const low = bare.toLowerCase()
    if (!first && SMALL.has(low)) return word.toLowerCase()
    if (bare === 'A' && !first) return before === 'DE' ? 'A' : 'à'
    if (INITIALS.has(bare) || /\d/.test(bare) || (bare.length > 1 && !/[AEIOUYÀ-Þ]/.test(bare)) || (bare === 'VIDEO' && before === 'PRIME')) return bare === 'VIDEO' ? 'Video' : word
    const text = SPELLED.get(low.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ?? low
    return (text === low || text === 'à' ? text.charAt(0).toUpperCase() + text.slice(1) : text) + plus
  }

  /** « NOUVEAUTE 2026 » devient « Nouveautés 2026 » ; un nom qui a déjà des minuscules reste tel quel. */
  function calm(text) {
    if (/\p{Ll}/u.test(text)) return text
    let end = 0, before = ''
    return text.replace(/[\p{L}\p{N}]+\+?/gu, (word, at) => {
      const first = at === 0 || /[·:(/[]\s*$|\s[-–—]\s*$/.test(text.slice(end, at)) || (end === 0 && at > 0)
      const result = spelled(word, first, before)
      end = at + word.length
      before = word
      return result
    })
  }

  /** Nom à montrer pour chaque catégorie : Map id → nom. Deux catégories différentes ne portent jamais le même. */
  function categoryLabels(categories) {
    const read = categories.map(({ id, name }) => {
      const { tags, rest } = split(name)
      const text = calm(rest.replace(new RegExp(`\\s*${GAP}[\\s${GAP}]*`, 'g'), ' · ').replace(/\s+/g, ' ').trim())
      const kept = [...new Set(tags)].filter(t => KEPT.has(t) && !text.split(/\s/).includes(t) && !(NAMED[t] && text.toLowerCase().startsWith(NAMED[t])))
      return { id, raw: name.trim(), label: [text, ...kept].filter(Boolean).join(' · ') || name.trim() }
    })
    const used = Map.groupBy(read, r => r.label.toLowerCase())
    return new Map(read.map(r => [r.id, new Set(used.get(r.label.toLowerCase()).map(o => o.raw)).size > 1 ? r.raw : r.label]))
  }

  if (typeof module !== 'undefined') module.exports = { categoryLabels }
  else Object.assign(globalThis, { categoryLabels })
}
