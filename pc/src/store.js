'use strict'
const fs = require('node:fs')
const { assignNumber } = require('./ui/numbers')
const { addWatch } = require('./ui/retro')

/** Comptes, favoris, historique et positions, dans un fichier du profil utilisateur. */
class Store {
  /** @param crypt {encrypt, decrypt} : chiffrement des mots de passe par le système. */
  constructor(file, crypt) {
    this.file = file
    this.crypt = crypt
    this.data = { accounts: [], last: null, format: 'ts', volume: 100, users: {} }
    try {
      Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8')))
    } catch (e) {
      // Fichier abîmé : on le met de côté au lieu de l'écraser.
      if (e.code !== 'ENOENT') try { fs.renameSync(file, file + '.abime') } catch {}
    }
  }

  save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data))
    fs.renameSync(this.file + '.tmp', this.file)
  }

  static id(a) { return `${a.server}|${a.username}` }

  accounts() { return this.data.accounts.map(({ secret, ...a }) => a) }

  account(id) {
    const a = this.data.accounts.find(x => x.id === id)
    return a && { ...a, password: this.crypt.decrypt(a.secret) }
  }

  saveAccount({ name, server, username, password }) {
    const id = Store.id({ server, username })
    const entry = { id, name, server, username, secret: this.crypt.encrypt(password) }
    const index = this.data.accounts.findIndex(a => a.id === id)
    if (index < 0) this.data.accounts.push(entry)
    else this.data.accounts[index] = entry
    this.data.last = id
    this.save()
    return id
  }

  deleteAccount(id) {
    this.data.accounts = this.data.accounts.filter(a => a.id !== id)
    delete this.data.users[id]
    if (this.data.last === id) this.data.last = null
    this.save()
  }

  set(key, value) {
    if (this.data[key] === value) return
    this.data[key] = value
    this.save()
  }

  user(id) { return (this.data.users[id] ??= { favorites: [], recents: [], positions: {} }) }

  toggleFavorite(id, item) {
    const u = this.user(id)
    const without = u.favorites.filter(f => f.key !== item.key)
    u.favorites = without.length === u.favorites.length ? [...without, item] : without
    this.save()
    return u.favorites
  }

  /** Acteurs préférés : { id, name, photo } (voir ui/actors.js). */
  actors(id) { return this.user(id).actors ?? [] }

  setActors(id, actors) {
    this.user(id).actors = actors
    this.save()
    return actors
  }

  /** Titres connus de chaque acteur préféré, pour annoncer les nouveaux : { at, known, pending }. */
  actorNews(id) { return this.user(id).actorNews ?? { at: 0, known: {}, pending: [] } }

  setActorNews(id, news) {
    this.user(id).actorNews = news
    this.save()
  }

  /** Numéros donnés aux chaînes (voir ui/numbers.js). */
  numbers(id) { return this.user(id).numbers ?? [] }

  setNumber(id, item, number) {
    this.user(id).numbers = assignNumber(this.numbers(id), item, number)
    this.save()
    return this.numbers(id)
  }

  /** Remet à jour les favoris, les numéros et l'historique d'après le catalogue (nom, logo, replay). */
  refresh(id, items) {
    const u = this.user(id)
    const fresh = new Map(items.map(i => [i.key, i]))
    const update = list => list.map(i => fresh.get(i.key) ?? i)
    const numbers = this.numbers(id)
    const next = { favorites: update(u.favorites), recents: update(u.recents), numbers: numbers.map(n => ({ ...n, item: fresh.get(n.item.key) ?? n.item })) }
    if (JSON.stringify(next) === JSON.stringify({ favorites: u.favorites, recents: u.recents, numbers })) return
    Object.assign(u, next)
    this.save()
  }

  /** Séries commencées, par identifiant (voir followed.js). */
  followed(id) { return (this.user(id).followed ??= {}) }

  setFollowed(id, entries) {
    Object.assign(this.followed(id), entries)
    this.save()
  }

  /** Tous les films et séries regardés ; seules les 60 dernières chaînes. */
  addRecent(id, item) {
    const u = this.user(id)
    let channels = 0
    u.recents = [item, ...u.recents.filter(r => r.key !== item.key)].filter(r => r.kind !== 'live' || ++channels <= 60)
    this.save()
  }

  /** Sort des titres de l'historique, avec leur position ; renvoie de quoi les remettre. */
  forget(id, keys) {
    const u = this.user(id)
    const out = new Set(keys)
    const removed = { recents: u.recents.flatMap((item, index) => (out.has(item.key) ? [{ item, index }] : [])), positions: {}, durations: {} }
    u.recents = u.recents.filter(r => !out.has(r.key))
    for (const name of ['positions', 'durations']) for (const key of keys) {
      if (u[name]?.[key] === undefined) continue
      removed[name][key] = u[name][key]
      delete u[name][key]
    }
    this.save()
    return removed
  }

  restore(id, { recents, positions, durations }) {
    const u = this.user(id)
    const back = new Set(recents.map(r => r.item.key))
    u.recents = u.recents.filter(r => !back.has(r.key))
    for (const { item, index } of recents) u.recents.splice(index, 0, item)
    Object.assign(u.positions, positions)
    Object.assign(u.durations ??= {}, durations)
    this.save()
  }

  /** Temps regardé, pour la rétro de l'année (voir ui/retro.js). */
  stats(id) { return this.user(id).stats ?? {} }

  addWatch(id, moment) {
    addWatch(this.user(id).stats ??= {}, moment)
    this.save()
  }

  setCategories(id, kind, { pinned, hidden }) {
    (this.user(id).categories ??= {})[kind] = { pinned, hidden }
    this.save()
  }

  /** Rappels d'émissions, du plus proche au plus lointain. */
  reminders(id) { return this.user(id).reminders ?? [] }

  setReminders(id, reminders) {
    this.user(id).reminders = reminders.sort((a, b) => a.start - b.start)
    this.save()
  }

  /** Position de reprise en secondes, 0 pour l'oublier ; la durée sert à la barre de progression. */
  setPosition(id, key, seconds, duration = 0) {
    const u = this.user(id)
    const durations = (u.durations ??= {})
    if ((u.positions[key] ?? 0) === seconds) return
    if (seconds > 0) {
      u.positions[key] = seconds
      if (duration > 0) durations[key] = Math.round(duration)
    } else {
      delete u.positions[key]
      delete durations[key]
    }
    this.save()
  }

  /** Film ou épisode vu, avec le moment ; le marquer efface sa position de reprise. */
  setWatched(id, key, on) {
    const watched = (this.user(id).watched ??= {})
    if (on) {
      this.setPosition(id, key, 0)
      watched[key] = Date.now()
    } else delete watched[key]
    this.save()
  }

  /** Plusieurs épisodes d'un coup, en une seule écriture. */
  setAllWatched(id, keys, on) {
    const u = this.user(id)
    const watched = (u.watched ??= {})
    for (const key of keys) {
      if (on) { watched[key] = Date.now(); delete u.positions[key]; delete u.durations?.[key] } else delete watched[key]
    }
    this.save()
  }
}

module.exports = { Store }
