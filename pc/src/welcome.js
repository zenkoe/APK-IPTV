'use strict'
const { shortName, isForeign } = require('./epg')

/** Chaînes proposées au premier démarrage : leur nom, puis comment elles s'appellent une fois réduites à l'essentiel (voir epg.js). */
const KNOWN = [
  ['TF1'], ['France 2'], ['France 3'], ['Canal+', 'canalplus'], ['France 5'], ['M6'], ['Arte'], ['W9'], ['TMC'], ['TFX'], ['Gulli'], ['CStar'], ['6ter'],
  ['L\'Équipe', 'lequipe'], ['RMC Story'], ['RMC Découverte', 'rmcdecouverte'], ['BFM TV'], ['CNews'], ['LCI'], ['franceinfo'],
  ['beIN Sports 1', 'beinsports1', 'beinsport1'], ['RMC Sport 1'], ['Eurosport 1'], ['Disney Channel'],
].map(([label, ...names]) => ({ label, names: names.length ? names : [label.toLowerCase().replaceAll(' ', '')] }))

/** « ##### TF1 ##### » : un titre au milieu de la liste, pas une chaîne. */
const isTitle = name => /([#=*_~•●★─━═-])\1{2}|^\s*#/.test(name)

/** Petit : à prendre d'abord. La Full HD passe partout ; la 4K et les flux de secours demandent plus. */
function rank(name) {
  const has = words => new RegExp(`\\b(?:${words})\\b`, 'i').test(name)
  const quality = has('4k|uhd|2160p?|8k') ? 4 : has('fhd|1080p?') ? 0 : has('hd|720p?') ? 1 : has('sd|lq') ? 3 : 2
  return quality * 10 + (has('hevc|h265') ? 5 : 0) + (has('raw|vip|backup|secours') ? 50 : 0)
}

/**
 * Chaînes connues que propose ce fournisseur, une version de chacune : { label, item }. À défaut, les premières de sa liste.
 * @param favorites clés des chaînes déjà préférées : c'est leur version qu'on montre
 */
function knownChannels(items, categories, favorites = new Set()) {
  const names = new Map(categories.map(c => [c.id, c.name]))
  const channels = items.filter(i => !isTitle(i.name) && !isForeign(i.name, names.get(i.category)))
  const wanted = new Map(KNOWN.flatMap((k, at) => k.names.map(n => [n, at])))
  const found = new Map()
  for (const item of channels) {
    const at = wanted.get(shortName(item.name))
    if (at === undefined) continue
    const score = favorites.has(item.key) ? -1 : rank(item.name)
    if (!found.has(at) || score < found.get(at).score) found.set(at, { score, item })
  }
  const list = KNOWN.flatMap(({ label }, at) => (found.has(at) ? [{ label, item: found.get(at).item }] : []))
  return list.length ? list : channels.slice(0, KNOWN.length).map(item => ({ label: null, item }))
}

module.exports = { knownChannels }
