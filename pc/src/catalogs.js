'use strict'
const fs = require('node:fs/promises')
const path = require('node:path')
const crypto = require('node:crypto')

const FORMAT = 1 // à augmenter quand le contenu des catalogues change
const FRESH = 3600_000
const RETRY = 300_000

const prefix = accountId => `catalogue-${crypto.createHash('sha256').update(accountId).digest('hex').slice(0, 12)}-`

/**
 * Catalogues d'un compte. Le télécharger prend plusieurs secondes : le dernier reçu reste sur le disque, s'affiche tout de suite,
 * puis se remet à jour en arrière-plan quand il a plus d'une heure.
 */
class Catalogs {
  /** @param fetch télécharge un catalogue ; @param changed prévient qu'une version plus récente est arrivée */
  constructor({ fetch, folder, accountId, changed = () => {}, now = Date.now }) {
    Object.assign(this, { fetch, folder, changed, now, prefix: prefix(accountId) })
    this.loading = {} // promesse du catalogue, par type
    this.known = {} // { at, tried, digest } du catalogue gardé
    this.updating = {}
  }

  file(kind) { return path.join(this.folder, `${this.prefix}${kind}.json`) }

  get(kind, refresh) {
    if (refresh || !this.loading[kind]) {
      const loading = refresh ? this.download(kind) : this.read(kind).then(saved => saved ?? this.download(kind))
      const before = this.loading[kind]
      this.loading[kind] = loading
      loading.catch(() => { if (this.loading[kind] === loading) this.loading[kind] = before })
    }
    const { loading } = this
    return loading[kind].then(catalog => { this.renew(kind); return catalog })
  }

  async read(kind) {
    try {
      const { format, at, digest, catalog } = JSON.parse(await fs.readFile(this.file(kind), 'utf8'))
      if (format !== FORMAT || !catalog.items.length) return null
      this.known[kind] = { at, digest }
      return catalog
    } catch { return null }
  }

  async download(kind, background) {
    const catalog = await this.fetch(kind)
    // Un serveur en difficulté répond parfois par une liste vide : elle ne remplace pas celle qu'on a.
    if (background && !catalog.items.length) throw new Error('liste vide')
    const text = JSON.stringify(catalog)
    const digest = crypto.createHash('sha256').update(text).digest('hex')
    const same = this.known[kind]?.digest === digest
    this.known[kind] = { at: this.now(), digest }
    this.saving = catalog.items.length && this.save(kind, text, digest).catch(e => console.error('catalogue', e.message))
    return Object.assign(catalog, { [SAME]: same })
  }

  async save(kind, text, digest) {
    const file = this.file(kind)
    await fs.writeFile(file + '.tmp', `{"format":${FORMAT},"at":${this.known[kind].at},"digest":"${digest}","catalog":${text}}`)
    await fs.rename(file + '.tmp', file)
  }

  /** Remet à jour sans faire attendre ; une panne du serveur laisse le catalogue gardé. */
  renew(kind) {
    const known = this.known[kind]
    const age = this.now() - (known.tried ?? known.at)
    // Un âge négatif : l'horloge vient de se mettre à l'heure.
    if (this.updating[kind] || (age >= 0 && age < (known.tried ? RETRY : FRESH))) return
    known.tried = this.now()
    this.updating[kind] = this.download(kind, true).then(catalog => {
      if (catalog[SAME]) return
      this.loading[kind] = Promise.resolve(catalog)
      this.changed(kind)
    }, () => {}).finally(() => { this.updating[kind] = null })
  }

  /** Attend la mise à jour en cours, s'il y en a une. */
  async updated(kind) { await this.updating[kind] }

  /** Efface ce qui est gardé d'un compte supprimé. */
  static async forget(folder, accountId) {
    const names = await fs.readdir(folder).catch(() => [])
    await Promise.all(names.filter(n => n.startsWith(prefix(accountId))).map(n => fs.rm(path.join(folder, n), { force: true })))
  }
}
const SAME = Symbol('identique au précédent')

module.exports = { Catalogs }
