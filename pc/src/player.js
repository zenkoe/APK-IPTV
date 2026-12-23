'use strict'
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { Mpv } = require('./mpv')
const { USER_AGENT } = require('./xtream')
const { ChannelPanel } = require('./panel')
const { NextButton, nearEnd } = require('./next')
const { channelLists } = require('./library')

const RETRY_LIVE = 5
const RETRY_VOD = 2

/** Entrée de la file de lecture pour une chaîne. */
const liveEntry = item => ({ type: 'live', id: item.id, ext: item.ext, key: item.key, title: item.name, item })

/**
 * File de lecture : zapping, reprise, reconnexion.
 * Évènements : "state" ({title}|null) et "problem" (message).
 */
class Player extends EventEmitter {
  /** @param channels donne { favorites, catalog } pour la liste des chaînes du lecteur */
  constructor({ binary, store, channels, extraArgs = [], retryDelay = 700 }) {
    super()
    Object.assign(this, { binary, store, channels, extraArgs, retryDelay })
    this.mpv = null
    const send = (...command) => this.mpv?.send(...command)
    this.next = new NextButton({ send })
    this.panel = new ChannelPanel({
      send,
      epg: id => this.session.epg(id),
      choose: (items, index) => this.open(this.session, items.map(liveEntry), index),
    })
  }

  /** @param queue entrées {type:'live'|'movie'|'series', id, ext, title, key, item} */
  open(session, queue, index, restart = false) {
    this.savePosition()
    Object.assign(this, { session, queue, index, attempts: 0 })
    if (restart) this.store.setPosition(session.accountId, this.current.key, 0)
    if (!this.mpv?.alive) this.start()
    if (!this.live) this.panel.close()
    this.load()
  }

  get current() { return this.queue[this.index] }
  get live() { return this.current.type === 'live' }

  start() {
    const mpv = new Mpv(this.binary, [
      '--config=no', '--load-scripts=no', '--ytdl=no', '--idle=yes', '--force-window=yes',
      '--geometry=70%', '--title=${?media-title:${media-title}}${!media-title:Iptv-Zko}',
      `--input-conf=${path.join(__dirname, 'input.conf').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)}`,
      `--user-agent=${USER_AGENT}`, '--network-timeout=12', '--hwdec=auto-safe', '--cache=yes',
      '--alang=fr,fre,fra', `--volume=${this.store.data.volume}`, '--osd-font-size=26',
      '--script-opts=osc-idlescreen=no,osc-visibility=auto,osc-hidetimeout=2500,osc-title=${media-title},'
        + 'osc-playlist_prev_mbtn_left_command=script-message iptv -1,'
        + 'osc-playlist_next_mbtn_left_command=script-message iptv 1,'
        + 'osc-menu_mbtn_left_command=script-message iptv liste', // le bouton ☰ ouvre la liste des chaînes
      ...this.extraArgs,
    ])
    this.mpv = mpv
    mpv.on('message', m => { if (this.mpv === mpv) this.handle(m) })
    mpv.on('exit', error => {
      if (this.mpv !== mpv) return
      this.savePosition()
      this.stopTimers()
      this.panel.close()
      this.next.show(null)
      this.mpv = null
      this.emit('state', null)
      if (error) this.emit('problem', 'Le lecteur vidéo ne démarre pas. Réinstallez l\'application ou vérifiez votre antivirus.')
    })
    mpv.ready.catch(e => this.emit('problem', e.message))
    mpv.send('request_log_messages', 'warn')
    mpv.send('observe_property', 1, 'time-pos')
    mpv.send('observe_property', 2, 'duration')
    mpv.send('observe_property', 3, 'volume')
    mpv.send('observe_property', 4, 'osd-dimensions')
    mpv.send('observe_property', 5, 'mouse-pos')
  }

  urls() {
    const { api, info } = this.session
    const { type, id, ext } = this.current
    if (type !== 'live') return [api.streamUrl(type, id, ext ?? 'mp4')]
    const formats = this.store.data.format === 'm3u8' ? ['m3u8', 'ts'] : ['ts', 'm3u8']
    const allowed = formats.filter(f => info.formats.includes(f))
    return (allowed.length ? allowed : formats).map(f => api.streamUrl('live', id, f))
  }

  async load() {
    this.stopTimers()
    const mpv = this.mpv
    const media = this.current
    const start = this.live ? 0 : this.store.user(this.session.accountId).positions[media.key] ?? 0
    Object.assign(this, { entry: null, time: 0, duration: 0, failed: false })
    // mpv annonce parfois l'échec avant le code HTTP : on garde celui des essais précédents.
    if (!this.attempts) this.httpError = null
    const urls = this.urls()
    const url = urls[this.attempts % urls.length]
    this.store.addRecent(this.session.accountId, media.item)
    this.emit('state', { title: media.title })
    this.panel.playing(media.key)
    this.next.show(null)
    mpv.send('set_property', 'force-media-title', media.title)
    mpv.send('set_property', 'start', String(start))
    mpv.send('set_property', 'pause', false)
    mpv.send('show-text', media.title, 3000)
    try {
      this.entry = (await mpv.command('loadfile', url, 'replace'))?.playlist_entry_id ?? null
    } catch { return }
    // mpv n'active ses flèches précédent/suivant que s'il a des voisins : on lui en donne de factices.
    // Leurs évènements sont ignorés par handle(), qui ne suit que this.entry.
    if (this.canMove(1)) mpv.send('loadfile', 'memory://', 'append')
    if (this.canMove(-1)) {
      mpv.send('loadfile', 'memory://', 'append')
      mpv.send('playlist-move', this.canMove(1) ? 2 : 1, 0)
    }
    if (this.live && this.current === media) this.showProgramme(media)
  }

  async showProgramme(media) {
    const list = await this.session.epg(media.id)
    if (!this.mpv || this.current !== media) return
    const now = Date.now()
    const current = list.find(p => p.start <= now)
    const next = list.find(p => p.start > now)
    const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    const line = [
      current && `${current.title} (jusqu'à ${hour(current.end)})`, next && `Ensuite : ${next.title}`,
    ].filter(Boolean).join('  ·  ')
    if (line) {
      this.mpv.send('set_property', 'force-media-title', `${media.title} — ${line}`)
      if (!this.failed && !this.programmeTimer) this.mpv.send('show-text', `${media.title}\n${line}`, 4000)
    }
    clearTimeout(this.programmeTimer)
    this.programmeTimer = setTimeout(() => this.showProgramme(media), 60_000)
  }

  /** En direct on boucle ; pour les épisodes on s'arrête au dernier. */
  canMove(step) {
    return this.queue.length > 1 && (this.live || this.queue[this.index + step] !== undefined)
  }

  move(step) {
    if (!this.canMove(step)) return false
    this.savePosition()
    this.index = (this.index + step + this.queue.length) % this.queue.length
    this.attempts = 0
    this.load()
    return true
  }

  /** Bouton « Épisode suivant » : celui qu'on quitte pendant le générique est vu. */
  nextEpisode() {
    if (!this.next.shown) return
    const { key } = this.current
    if (this.move(1)) this.store.setWatched(this.session.accountId, key, true)
  }

  handle(m) {
    switch (m.event) {
      case 'property-change':
        if (m.name === 'volume' && typeof m.data === 'number') this.volume = Math.round(m.data)
        if (m.name === 'duration') this.duration = m.data ?? 0
        if (m.name === 'osd-dimensions' && m.data) { this.panel.resize(m.data); this.next.resize(m.data) }
        if (m.name === 'mouse-pos' && m.data) { this.panel.move(m.data); this.next.move(m.data) }
        if (m.name === 'time-pos' && typeof m.data === 'number') this.progress(m.data)
        break
      case 'log-message': {
        const code = /HTTP error (\d{3})/.exec(m.text)?.[1]
        if (code) this.httpError = Number(code)
        break
      }
      case 'end-file':
        if (this.entry !== null && m.playlist_entry_id !== this.entry) break
        if (m.reason === 'eof') this.ended()
        else if (m.reason === 'error') this.recover()
        break
      case 'client-message':
        if (m.args?.[0] === 'iptv') this.key(m.args[1])
        else if (m.args?.[0] === 'iptv-liste') this.panel.key(m.args[1])
    }
  }

  progress(time) {
    this.time = time
    this.httpError = null
    this.playedSince ??= Date.now()
    const following = this.live ? null : this.queue[this.index + 1]
    this.next.show(following && nearEnd(time, this.duration) ? following.label ?? following.title : null)
    if (Date.now() - this.playedSince > 10_000) this.attempts = 0
    if (Date.now() - (this.savedAt ?? 0) > 10_000) { this.savedAt = Date.now(); this.savePosition() }
  }

  key(action) {
    if (action === '1' || action === '-1') this.move(Number(action))
    else if (action === 'up') this.live ? this.move(1) : this.mpv.send('add', 'volume', 5)
    else if (action === 'down') this.live ? this.move(-1) : this.mpv.send('add', 'volume', -5)
    else if (action === 'suivant') this.nextEpisode()
    else if (action === 'liste') this.openPanel()
    else if (action === 'retry') { this.savePosition(); this.attempts = 0; this.load() }
  }

  /** Ouvre la liste des chaînes tout de suite, puis la complète avec les autres listes du compte. */
  async openPanel() {
    if (!this.live) return this.message('La liste des chaînes s\'ouvre pendant une chaîne en direct.')
    if (this.panel.opened) return this.panel.close()
    const { session, queue } = this
    const playing = queue.map(e => e.item)
    const first = [{ title: 'Liste en cours', items: playing }]
    this.panel.open(first, 0, this.current.key)
    try {
      const { favorites, catalog } = await this.channels()
      // L'utilisateur a pu changer de compte, refermer la liste ou choisir une chaîne entre-temps.
      if (this.session !== session || this.queue !== queue || !this.panel.opened || this.panel.lists !== first) return
      const { lists, index } = channelLists(playing, this.current, favorites, catalog)
      this.panel.setLists(lists, index)
    } catch { /* catalogue injoignable : la liste en cours suffit */ }
  }

  ended() {
    // Un direct ne se termine pas : le serveur a coupé la connexion.
    if (this.live) return this.recover()
    // Une coupure réseau en plein film ressemble à une fin normale.
    if (this.duration > 0 && this.time < this.duration * 0.9 && this.duration - this.time > 30) return this.recover()
    this.store.setWatched(this.session.accountId, this.current.key, true)
    this.time = 0
    if (!this.move(1)) this.close()
  }

  /** Relance avec un délai croissant, en alternant TS et HLS en direct, avant d'afficher l'erreur. */
  recover() {
    this.savePosition()
    this.playedSince = null
    if (this.attempts < (this.live ? RETRY_LIVE : RETRY_VOD)) {
      this.attempts++
      this.retryTimer = setTimeout(() => this.load(), this.retryDelay * this.attempts)
      return
    }
    const code = this.httpError
    const message = [401, 403, 458].includes(code)
      ? `Lecture refusée par le serveur (${code}). Le nombre de connexions simultanées est peut-être atteint.`
      : code === 404 ? "Ce contenu n'est plus disponible sur le serveur."
        : code ? `Le serveur a répondu avec l'erreur ${code}.`
          : 'Lecture impossible : flux interrompu ou connexion perdue.'
    this.failed = true
    const help = this.queue.length > 1 ? 'R : réessayer    Page suivante : passer au suivant' + (this.live ? '    Tab : liste des chaînes' : '') : 'R : réessayer'
    this.mpv?.send('show-text', `${this.current.title}\n${message}\n\n${help}`, 3_600_000)
    this.emit('problem', `${this.current.title} : ${message}`)
  }

  savePosition() {
    if (this.volume !== undefined) this.store.set('volume', this.volume)
    if (!this.queue || this.live || !this.duration || !this.time) return
    const { accountId } = this.session
    if (this.time >= this.duration * 0.95) this.store.setWatched(accountId, this.current.key, true) // reste le générique
    else this.store.setPosition(accountId, this.current.key, this.time > 20 ? Math.floor(this.time) : 0, this.duration)
  }

  stopTimers() {
    clearTimeout(this.retryTimer)
    clearTimeout(this.programmeTimer)
    this.programmeTimer = null
    this.playedSince = null
  }

  /** Message court par-dessus la vidéo, si le lecteur est ouvert. */
  message(text) { this.mpv?.send('show-text', text, 8000) }

  close() { this.mpv?.send('quit') }
}

module.exports = { Player, liveEntry }
