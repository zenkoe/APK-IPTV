'use strict'
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { Mpv } = require('./mpv')
const { USER_AGENT } = require('./xtream')
const { ChannelPanel } = require('./panel')
const { DialBadge } = require('./dial')
const { Dial } = require('./ui/numbers')
const { Controls, trackName } = require('./controls')
const { NextButton, nearEnd } = require('./next')
const { Notice, updateNotice, zapNotice } = require('./notice')
const { channelLists } = require('./library')
const { WatchTimer } = require('./ui/retro')
const { LiveWatch, Cushion } = require('./direct')
const { Health } = require('./health')
const { InfoPanel } = require('./infos')
const { Recall } = require('./recall')
const { cases, chosenKeys } = require('./keys')
const { NO_SUBTITLES, codeOf, isFrench, isForeign, pickAudio, pickSubtitles, markOf, sameTrack } = require('./languages')

const CHOSEN = 'iptv-choisies'
const RETRY_LIVE = 5
/** Chaîne qui marchait : une demi-minute d'essais. */
const RETRY_PLAYED = 10
/** Direct coupé par le serveur : la connexion est rouverte pendant que la réserve se vide, sans arrêter l'image. */
const RECONNECT = 'reconnect=1,reconnect_streamed=1,reconnect_at_eof=1,reconnect_delay_max=4'
const RETRY_VOD = 2
/** Attente de la première image d'une chaîne ouverte. */
const NO_IMAGE = 10_000
/** Refus passager d'un film ou d'un épisode, serveur débordé ou connexion précédente pas encore libérée : une demi-minute d'essais. */
const BUSY_WAITS = [500, 1000, 1500, 2000, 3000, 5000, 8000, 10000]
const isBusy = code => code === 429 || code === 458 || (code >= 500 && code <= 599)

/** Ce qu'il faut dire d'un refus du serveur ; `used` et `allowed` : lectures en cours et autorisées, si on les connaît. */
function refusal(code, used, allowed) {
  const s = n => (n > 1 ? 's' : '')
  if (code === 404) return "Ce contenu n'est plus disponible sur le serveur."
  if ((code === 401 || code === 403 || isBusy(code)) && allowed > 0 && used >= allowed) {
    return `Votre fournisseur compte déjà ${used} lecture${s(used)} en cours, pour ${allowed} autorisée${s(allowed)}. Arrêtez l'autre appareil, attendez une minute, puis réessayez.`
  }
  if ([401, 403, 458].includes(code)) return `Lecture refusée par le serveur (${code}). Le nombre de connexions simultanées est peut-être atteint.`
  if (isBusy(code)) return `Le serveur de votre fournisseur est débordé, ou ce titre est en panne chez lui (erreur ${code}). Réessayez dans quelques minutes.`
  return code ? `Le serveur a répondu avec l'erreur ${code}.` : 'Lecture impossible : flux interrompu ou connexion perdue.'
}

/** Entrée de la file de lecture pour une chaîne. */
const liveEntry = item => ({ type: 'live', id: item.id, ext: item.ext, key: item.key, title: item.name, item })

/**
 * File de lecture : zapping, reprise, reconnexion.
 * Évènements : "state" ({title}|null), "problem" (message), "fullscreen" (true, false, ou rien pour inverser)
 * et "update" (réponse à l'annonce d'une nouvelle version : true pour l'installer, false pour plus tard).
 */
class Player extends EventEmitter {
  /**
   * @param channels donne { mine, catalog } pour la liste des chaînes du lecteur
   * @param host numéro de la fenêtre où montrer la vidéo, ou null pour une fenêtre à part
   * @param online temps de réponse d'Internet en millisecondes, null s'il ne répond pas
   */
  constructor({ binary, store, channels, online = async () => null, host = () => null, extraArgs = [], retryDelay = 700, busyWaits = BUSY_WAITS }) {
    super()
    Object.assign(this, { binary, store, channels, online, host, extraArgs, retryDelay, busyWaits, hwdec: 'auto-safe' })
    this.mpv = null
    const send = (...command) => this.mpv?.send(...command)
    this.next = new NextButton({ send })
    this.notice = new Notice({ send })
    Object.assign(this, { update: null, zap: null })
    this.controls = new Controls({ send, act: (name, value) => this.act(name, value) })
    this.panel = new ChannelPanel({
      send,
      epg: id => this.session.epg(id),
      choose: (items, index) => this.open(this.session, items.map(liveEntry), index),
      toggled: opened => { this.controls.block(opened); this.placeNotice() },
      numbers: () => this.numbers(),
    })
    this.badge = new DialBadge({ send })
    this.infos = new InfoPanel({ send })
    this.health = new Health()
    this.watch = new LiveWatch()
    this.cushion = new Cushion()
    this.recall = new Recall()
    this.timer = new WatchTimer(moment => this.store.addWatch(this.session.accountId, moment))
    this.dial = new Dial({
      numbers: () => this.numbers(),
      show: said => this.badge.show(said, this.panel.opened),
      go: (items, index) => { if (items[index].key !== this.current.key) this.open(this.session, items.map(liveEntry), index) },
    })
  }

  /**
   * @param queue entrées {type:'live'|'movie'|'series', id, ext, title, key, item} ; un film peut avoir `versions`,
   * liste de {label, quality, id, ext, key, item} où il figure aussi
   */
  open(session, queue, index, restart = false) {
    this.savePosition()
    this.timer.stop()
    if (session !== this.session) this.recall.clear()
    Object.assign(this, { session, queue, index, attempts: 0, chosenFor: null })
    this.fresh()
    if (restart) this.store.setPosition(session.accountId, this.current.key, 0)
    if (!this.mpv?.alive) this.start()
    if (!this.live) { this.panel.close(); this.dial.cancel() }
    this.load()
  }

  /** Autre vidéo : ce qu'on savait de la précédente ne compte plus. */
  fresh() {
    Object.assign(this, { played: false, good: null, soft: false })
    this.watch.open(Date.now())
    this.health.open(Date.now())
  }

  /** Nouvelle version prête à annoncer, ou null : dite pendant une chaîne, jamais pendant un film ou un épisode. */
  announce(version) {
    this.update = version
    this.placeNotice()
  }

  /** Zap automatique : { reminder, left } pendant le compte à rebours, puis null. Dit pendant toutes les vidéos. */
  zapping(zap) {
    if (zap && !this.zap && this.controls.state.mini) this.message(`${zap.reminder.item.name} s'ouvre dans ${zap.left} s`, 6000)
    this.zap = zap
    this.placeNotice()
  }

  placeNotice() {
    this.notice.hide(!this.mpv || this.panel.opened || Boolean(this.controls.state.mini))
    this.notice.show(this.zap ? zapNotice(this.zap) : this.update !== null && this.mpv && this.live ? updateNotice(this.update) : null)
  }

  numbers() { return this.store.numbers(this.session.accountId) }
  get current() { return this.queue[this.index] }
  get live() { return this.current.type === 'live' }

  start() {
    const wid = this.host()
    Object.assign(this, { wid, embedded: wid !== null, askedAudio: null })
    this.controls.reset()
    this.notice.reset()
    const mpv = new Mpv(this.binary, [
      '--config=no', '--load-scripts=no', '--ytdl=no', '--idle=yes', '--force-window=yes',
      ...(this.embedded ? [`--wid=${wid}`] : ['--geometry=70%', '--title=${?media-title:${media-title}}${!media-title:Iptv-Zko}']),
      `--input-conf=${path.join(__dirname, 'input.conf').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)}`,
      `--user-agent=${USER_AGENT}`, '--network-timeout=12', `--hwdec=${this.hwdec}`, '--cache=yes',
      '--alang=fr,fre,fra', `--volume=${this.store.data.volume}`, '--osd-font-size=26',
      '--osc=no', '--osd-bar=no', '--window-dragging=no', '--osd-margin-x=32', '--osd-margin-y=86', '--cursor-autohide=2800',
      // L'ampli décode lui-même ; s'il refuse, mpv décode à sa place.
      ...(this.store.data.originalSound ? ['--audio-spdif=ac3,eac3,dts-hd,truehd'] : []),
      ...this.extraArgs,
    ])
    this.mpv = mpv
    mpv.on('message', m => { if (this.mpv === mpv) this.handle(m) })
    mpv.on('exit', error => {
      if (this.mpv !== mpv) return
      this.savePosition()
      this.timer.stop()
      this.stopTimers()
      clearInterval(this.watchTimer)
      this.panel.close()
      this.dial.cancel()
      this.next.show(null)
      this.controls.reset()
      this.mpv = null
      this.placeNotice()
      this.emit('state', null)
      if (error) this.emit('problem', 'Le lecteur vidéo ne démarre pas. Réinstallez l\'application ou vérifiez votre antivirus.')
    })
    mpv.ready.catch(e => this.emit('problem', e.message))
    this.bindKeys()
    mpv.send('request_log_messages', 'warn')
    mpv.send('observe_property', 1, 'time-pos')
    mpv.send('observe_property', 2, 'duration')
    mpv.send('observe_property', 3, 'volume')
    mpv.send('observe_property', 4, 'osd-dimensions')
    this.watchTimer = setInterval(() => { this.look(); this.inform(); this.placeNotice() }, 500)
    for (const [i, name] of ['mouse-pos', 'pause', 'mute', 'track-list', 'demuxer-cache-time', 'paused-for-cache', 'fullscreen'].entries()) mpv.send('observe_property', 5 + i, name)
  }

  /** Donne à mpv les touches choisies dans les paramètres ; celles de la liste des chaînes passent devant. */
  bindKeys() {
    if (!this.mpv) return
    const { recall, home } = chosenKeys(this.store.data)
    const lines = [[recall, 'avant'], [home, 'accueil']].flatMap(([key, action]) => (key ? cases(key).map(k => `${k} script-message iptv ${action}`) : []))
    this.mpv.send('disable-section', CHOSEN)
    if (!lines.length) return
    this.mpv.send('define-section', CHOSEN, lines.join('\n'), 'force')
    this.mpv.send('enable-section', CHOSEN)
  }

  urls() {
    const { api, info } = this.session
    const { type, id, ext } = this.current
    if (type !== 'live') return [api.streamUrl(type, id, ext ?? 'mp4')]
    const formats = this.store.data.format === 'm3u8' ? ['m3u8', 'ts'] : ['ts', 'm3u8']
    const allowed = formats.filter(f => info.formats.includes(f))
    const urls = (allowed.length ? allowed : formats).map(f => api.streamUrl('live', id, f))
    // Le format qui marchait d'abord.
    return this.good ? [this.good, ...urls.filter(u => u !== this.good)] : urls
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
    // Une chaîne qui marchait est d'abord rouverte telle quelle ; l'image encore figée ensuite fait essayer l'autre format.
    const url = urls[(Math.max(0, this.attempts - (this.played ? 1 : 0)) + (this.soft ? 1 : 0)) % urls.length]
    this.url = url
    this.store.addRecent(this.session.accountId, media.item)
    if (this.live) this.recall.open(media, this.queue)
    this.emit('state', { title: media.title })
    this.panel.playing(media.key)
    this.next.show(null)
    this.placeNotice()
    mpv.send('set_property', 'force-media-title', media.title)
    mpv.send('set_property', 'start', String(start))
    this.prepareLive(url)
    mpv.send('show-text', this.live && this.played && this.attempts > 1 ? 'La chaîne a coupé, reconnexion…' : '', this.attempts > 1 ? 5000 : 1)
    if (this.chosenFor !== media.key) {
      // Les numéros de pistes ne valent que pour un fichier : chooseLanguages() choisit une fois celui-ci ouvert.
      mpv.send('set_property', 'aid', 'auto')
      mpv.send('set_property', 'sid', 'no')
    }
    const versions = media.versions ?? []
    this.controls.set({
      title: media.title, subtitle: versions.find(v => v.key === media.key)?.label ?? '', live: this.live, programme: null, simple: Boolean(this.store.data.senior),
      versions: versions.map(v => ({ id: v.key, name: v.label, on: v.key === media.key })), after: null, prev: this.canMove(-1), next: this.canMove(1),
      before: this.live ? this.recall.before?.entry.title ?? null : null,
      time: start, duration: 0, cached: 0, tracks: [], failed: null, loading: true, paused: false,
    })
    this.controls.wake(4000)
    try {
      this.entry = (await mpv.command('loadfile', url, 'replace'))?.playlist_entry_id ?? null
    } catch { return }
    if (this.live && this.current === media) this.showProgramme(media)
  }

  /** Réglages propres au direct ; un film garde ceux de mpv. */
  prepareLive(url) {
    const { live, mpv } = this
    const set = (name, value) => mpv.send('set_property', name, value)
    this.watch.start(Date.now())
    this.opened = false
    set('vid', 'auto')
    // Une liste HLS se lit jusqu'au bout puis se recharge : la rouvrir à sa fin tournerait en rond.
    set('stream-lavf-o', live && /\.ts$/.test(url) ? RECONNECT : '')
    const wait = live ? this.cushion.opening(this.current.key, Date.now(), this.store.data.stable, this.played) : 0
    this.imageBy = Date.now() + NO_IMAGE + wait * 1000
    // cache-pause-initial ne suffit pas : mpv démarre souvent sans attendre. La chaîne s'ouvre donc en pause, voir look().
    this.holding = wait
    this.holdBy = Infinity
    set('pause', wait > 0)
    set('cache-pause-wait', wait || 1)
    set('hwdec', this.soft ? 'no' : this.hwdec)
  }

  /** Regarde deux fois par seconde si la chaîne a décroché sans que mpv le signale. */
  async look() {
    const { mpv, current, url } = this
    if (!mpv?.alive || !this.live || this.failed) return
    const get = name => mpv.command('get_property', name).catch(() => null)
    const [sound, ready] = await Promise.all([get('audio-pts'), get('demuxer-cache-duration')])
    if (this.mpv !== mpv || this.current !== current || this.url !== url || this.failed) return
    // Ouverte, de quoi jouer, mais aucune image ne vient : mieux vaut le son seul que rien.
    if (!this.watch.played && this.opened && ready >= 5 && Date.now() > this.imageBy) {
      this.opened = false
      mpv.send('set_property', 'vid', 'no')
      this.message("Cette chaîne n'envoie que le son pour le moment.")
    }
    if (this.holding && this.opened && (ready >= this.holding || Date.now() > this.holdBy)) this.release()
    const { loading, paused, buffering, cached } = this.controls.state
    if (loading) return
    // Le HLS arrive par morceaux de plusieurs secondes.
    const silent = /\.ts$/.test(url) ? undefined : 12_000
    const wrong = this.watch.tick(Date.now(), { image: this.time, sound, data: cached, waiting: Boolean(buffering), paused: Boolean(paused), silent })
    if (wrong) this.health.cut(Date.now())
    if (wrong === 'serveur') this.recover()
    else if (wrong === 'image') {
      // Encore figée après une première relance : la carte graphique ou ce format sont peut-être en cause.
      this.soft = this.watch.tries > 1
      this.load()
    }
  }

  /** La réserve de départ est faite : la chaîne part. */
  release() {
    this.holding = 0
    this.playedSince = null
    this.mpv.send('set_property', 'pause', false)
  }

  /** Petit panneau d'infos sur la chaîne, si on l'a demandé dans Paramètres. */
  async inform() {
    const { mpv, current, health } = this
    if (!mpv?.alive) return
    const { mini, buffering, loading } = this.controls.state
    if (!this.store.data.infos || !this.live || mini || this.panel.opened) return this.infos.show(null)
    const get = name => mpv.command('get_property', name).catch(() => null)
    const [cache, video, fps, skipped, ready] = await Promise.all(['demuxer-cache-state', 'video-params', 'container-fps', 'frame-drop-count', 'demuxer-cache-duration'].map(get))
    if (this.mpv !== mpv || this.current !== current || this.panel.opened) return
    const now = Date.now()
    const waiting = Boolean(loading || buffering || this.failed)
    health.sample(now, { bytes: cache?.['raw-input-rate'] ?? 0, skipped: skipped ?? 0, waiting })
    if (health.asks(now, waiting)) this.online().catch(() => null).then(ms => health.answered(ms, Date.now()))
    this.infos.show(health.lines(now, { width: video?.w, height: video?.h, fps, ready, waiting }))
  }

  async showProgramme(media) {
    const list = await this.session.epg(media.id)
    if (!this.mpv || this.current !== media) return
    const now = Date.now()
    const current = list.find(p => p.start <= now)
    const next = list.find(p => p.start > now)
    this.controls.set({ programme: current, after: next })
    if (current) this.mpv.send('set_property', 'force-media-title', `${media.title} — ${current.title}`)
    if ((current || next) && !this.programmeTimer) this.controls.wake(4000)
    clearTimeout(this.programmeTimer)
    this.programmeTimer = setTimeout(() => this.showProgramme(media), Math.max(1000, Math.min(60_000, (current?.end ?? next?.start ?? Infinity) - now + 500)))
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
    this.fresh()
    this.load()
    return true
  }

  /** Retour à la chaîne d'avant, dans la liste où on la regardait ; un second appui ramène ici. */
  goBack() {
    if (!this.live || this.panel.opened) return
    const place = this.recall.before
    if (!place) return this.message("Pas encore de chaîne d'avant.", 2500)
    this.dial.cancel()
    this.open(this.session, place.queue, place.queue.indexOf(place.entry))
  }

  /** Quitte la vidéo et montre l'accueil de l'app. */
  goHome() {
    if (this.panel.opened) return
    if (this.controls.state.mini) this.shrink(false) // fermée en mini-fenêtre, la vidéo laisserait l'app réduite
    this.emit('home')
    this.close()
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
        if (m.name === 'volume' && typeof m.data === 'number') { this.volume = Math.round(m.data); this.controls.set({ volume: m.data }) }
        if (m.name === 'duration') { this.duration = m.data ?? 0; this.controls.set({ duration: this.duration }) }
        if (m.name === 'osd-dimensions' && m.data) for (const part of [this.panel, this.next, this.notice, this.controls, this.badge, this.infos]) part.resize(m.data)
        if (m.name === 'mouse-pos' && m.data) for (const part of [this.panel, this.next, this.notice, this.controls]) part.move(m.data)
        if (m.name === 'pause') this.controls.set({ paused: Boolean(m.data) && !this.holding })
        if (m.name === 'mute') this.controls.set({ muted: Boolean(m.data) })
        if (m.name === 'track-list') this.controls.set({ tracks: m.data ?? [] })
        if (m.name === 'demuxer-cache-time') this.controls.set({ cached: m.data ?? 0 })
        if (m.name === 'paused-for-cache') {
          // Pendant l'ouverture ce n'est pas un arrêt.
          if (m.data && this.live && Date.now() - this.playedSince > 3000) {
            this.health.cut(Date.now())
            this.mpv.send('set_property', 'cache-pause-wait', this.cushion.stalled(this.current.key, Date.now(), this.store.data.stable))
          }
          this.controls.set({ buffering: Boolean(m.data) })
        }
        if (m.name === 'fullscreen' && !this.embedded) this.controls.set({ fullscreen: Boolean(m.data) })
        if (m.name === 'time-pos' && typeof m.data === 'number') this.progress(m.data)
        break
      case 'log-message': {
        const code = /HTTP error (\d{3})/.exec(m.text)?.[1]
        if (code) { this.httpError = Number(code); if (this.live) this.health.refused(this.httpError) }
        // Un film muet sans explication ferait chercher la panne du côté des enceintes.
        if (m.prefix === 'ad' && /Failed to initialize a decoder/.test(m.text)) this.message("Le son de cette vidéo est dans un format que l'app ne sait pas lire.")
        break
      }
      case 'file-loaded':
        this.opened = true
        // Une chaîne envoyée au compte-gouttes part quand même.
        this.holdBy = Date.now() + this.holding * 1000 + 3000
        this.chooseLanguages()
        break
      case 'end-file':
        if (this.entry !== null && m.playlist_entry_id !== this.entry) break
        if (m.reason === 'eof') this.ended()
        else if (m.reason === 'error') this.recover()
        break
      case 'client-message':
        if (m.args?.[0] === 'iptv') this.key(m.args[1])
        else if (m.args?.[0] === 'iptv-liste') this.panel.key(m.args[1])
        else if (m.args?.[0] === 'key-binding' && m.args[1] === 'iptv-souris') this.controls.press(m.args[2][0])
    }
  }

  /** Clé de la série qu'on regarde ; null pour un film ou une chaîne. */
  get series() { return this.current.type === 'series' ? this.current.item.key : null }
  /** Langues choisies dans un autre épisode de cette série. */
  get kept() { return this.series ? this.store.languages(this.session.accountId, this.series) : {} }
  /** Le choix vaut pour tous les épisodes de la série. */
  keep(choice) { if (this.series) this.store.setLanguages(this.session.accountId, this.series, choice) }

  /** Celles de la série, sinon français si possible, et sous-titres selon la langue et le dernier choix. Une relance du même film garde ses pistes. */
  async chooseLanguages() {
    const { mpv, current } = this
    if (!this.live && this.chosenFor === current.key) return
    let tracks
    try { tracks = await mpv.command('get_property', 'track-list') } catch { return }
    if (this.mpv !== mpv || this.current !== current) return
    this.chosenFor = current.key
    const audio = tracks.filter(t => t.type === 'audio')
    const track = sameTrack(audio, this.kept.audio) ?? pickAudio(audio, this.series ? null : this.askedAudio)
    if (track && !track.selected) mpv.send('set_property', 'aid', track.id)
    this.chooseSubtitles(tracks, track ?? audio.find(t => t.selected))
  }

  chooseSubtitles(tracks, audio) {
    const foreign = !this.live && Boolean(audio) && isForeign(audio)
    this.situation = this.live ? 'direct' : foreign ? 'vo' : 'vf'
    const texts = tracks.filter(t => t.type === 'sub')
    const kept = this.kept[this.situation]
    const track = kept === NO_SUBTITLES ? undefined : sameTrack(texts, kept) ?? pickSubtitles(texts, this.store.data.subtitles?.[this.situation], foreign)
    this.mpv.send('set_property', 'sid', track?.id ?? 'no')
  }

  /** Piste choisie à la main : la langue vaut pour l'épisode suivant, les sous-titres sont retenus. */
  chooseTrack(type, id) {
    const { tracks } = this.controls.state
    const track = tracks.find(t => t.type === type && String(t.id) === String(id))
    this.mpv.send('set_property', type === 'audio' ? 'aid' : 'sid', id)
    if (type === 'audio') {
      if (!track) return
      this.askedAudio = codeOf(track)
      this.keep({ audio: markOf(track, tracks) })
      return this.chooseSubtitles(tracks, track)
    }
    this.keep({ [this.situation ?? 'vf']: track ? markOf(track, tracks) : NO_SUBTITLES })
    const choice = track ? codeOf(track) ?? (isFrench(track) ? 'fr' : null) : NO_SUBTITLES
    if (choice) this.store.set('subtitles', { ...this.store.data.subtitles, [this.situation ?? 'vf']: choice })
  }

  /** Même film dans une autre version, repris au même endroit. */
  chooseVersion(key) {
    const before = this.current
    const version = before.versions?.find(v => v.key === key)
    if (!version || key === before.key) return
    const { accountId } = this.session
    const { positions, durations } = this.store.user(accountId)
    const at = Math.floor(this.time || positions[before.key] || 0)
    const length = this.duration || durations?.[before.key] || 0
    // Une seule version commencée par film : « Reprendre » doit rouvrir celle-ci.
    this.store.forget(accountId, [before.key])
    this.store.setPosition(accountId, key, at, length)
    this.store.set('quality', version.quality)
    const { id, ext, item } = version
    this.queue = this.queue.map(e => (e === before ? { ...before, id, ext, item, key } : e))
    this.attempts = 0
    this.fresh()
    this.load()
    this.message(`Version : ${version.label}`, 3000)
  }

  /** Touche V : version suivante. */
  cycleVersion() {
    const { versions = [], key } = this.current
    if (versions.length < 2) return this.message(`${this.live ? 'Cette chaîne' : 'Cette vidéo'} n'a pas d'autre version.`, 2500)
    this.chooseVersion(versions[(versions.findIndex(v => v.key === key) + 1) % versions.length].key)
  }

  /** Touches A et S : piste suivante, avec son nom. */
  cycleTrack(type) {
    const tracks = this.controls.state.tracks.filter(t => t.type === type)
    if (!tracks.length) return this.message(type === 'audio' ? 'Aucune piste audio.' : 'Cette vidéo n\'a pas de sous-titres.', 2500)
    const choices = [...tracks.map((t, i) => [t.id, trackName(t, i)]), ...(type === 'sub' ? [['no', 'désactivés']] : [])]
    const now = tracks.findIndex(t => t.selected)
    const [id, name] = choices[(now < 0 ? choices.length : now + 1) % choices.length]
    this.chooseTrack(type, id)
    this.message(`${type === 'audio' ? 'Audio' : 'Sous-titres'} : ${name}${this.series ? '\nGardé pour toute la série' : ''}`, 2500)
  }

  progress(time) {
    this.time = time
    if (this.holding) return
    this.timer.tick(this.current.item, this.current.key, time)
    this.httpError = null
    this.playedSince ||= Date.now()
    this.controls.set({ time, ...(this.controls.state.loading && { loading: false }) })
    const following = this.live ? null : this.queue[this.index + 1]
    this.next.show(following && !this.controls.state.mini && nearEnd(time, this.duration) ? following.label ?? following.title : null)
    if (Date.now() - this.playedSince > 10_000) { this.attempts = 0; this.played = true; this.good = this.url }
    if (Date.now() - (this.savedAt ?? 0) > 10_000) { this.savedAt = Date.now(); this.savePosition() }
  }

  key(action) {
    if (action === '1' || action === '-1') this.move(Number(action))
    else if (action === 'up') this.live ? this.move(1) : this.turn(5)
    else if (action === 'down') this.live ? this.move(-1) : this.turn(-5)
    else if (/^chiffre\d$/.test(action)) { if (this.live) this.dial.type(action.at(-1)) }
    else if (action === 'maj') this.emit('update', true)
    else if (action === 'plus-tard') this.emit('update', false)
    else if (action === 'zap') this.emit('zap', true)
    else if (action === 'rester') this.emit('zap', false)
    else if (action === 'suivant') { if (!this.dial.confirm()) this.notice.shown ? this.key(this.notice.answer(0)) : this.nextEpisode() }
    else if (action === 'liste') this.openPanel()
    else if (action === 'volume+' || action === 'volume-') this.turn(action === 'volume+' ? 3 : -3)
    else if (action === '5s' || action === '-5s') this.seek(parseInt(action))
    else if (action === 'audio+' || action === 'sub+') this.cycleTrack(action.slice(0, -1))
    else if (action === 'version+') this.cycleVersion()
    else if (action === 'double') this.controls.doubleClick()
    else if (action === 'echap') {
      if (this.dial.cancel()) return
      if (this.notice.shown) this.key(this.notice.answer(1))
      else if (this.controls.state.mini) this.shrink(false)
      else if (this.controls.state.fullscreen) this.fullscreen(false)
      else if (this.embedded) this.close()
    } else this.act(action)
  }

  /** Demande venue des commandes à l'écran ou du clavier. */
  act(name, value) {
    const { mpv } = this
    switch (name) {
      case 'retour': return this.close()
      case 'pause': return this.failed || this.holding ? undefined : mpv.send('cycle', 'pause')
      case 'prev': return this.move(-1)
      case 'next': return this.move(1)
      case 'reculer': return this.seek(-10)
      case 'avancer': return this.seek(10)
      case 'aller': return mpv.send('seek', value, 'absolute')
      case 'muet': mpv.send('cycle', 'mute'); return this.controls.wake()
      case 'volume': mpv.send('set_property', 'mute', false); return mpv.send('set_property', 'volume', value)
      case 'audio': case 'sub': this.chooseTrack(name, value); return this.series && this.message('Gardé pour toute la série', 2500)
      case 'version': return this.chooseVersion(value)
      case 'liste': return this.openPanel()
      case 'avant': return this.goBack()
      case 'accueil': return this.goHome()
      case 'plein': return this.fullscreen()
      case 'mini': return this.shrink()
      case 'retry': this.savePosition(); this.attempts = 0; return this.load()
    }
  }

  seek(seconds) {
    this.mpv.send('seek', seconds)
    this.controls.wake()
  }

  turn(step) {
    this.mpv.send('add', 'volume', step)
    this.controls.wake()
  }

  fullscreen(on) {
    if (this.embedded) this.emit('fullscreen', on)
    else this.mpv.send('set_property', 'fullscreen', on ?? !this.controls.state.fullscreen)
  }

  /** Petite image toujours visible, ou retour à la taille normale. */
  shrink(on = !this.controls.state.mini) {
    if (on) { this.panel.close(); this.next.show(null) }
    if (this.embedded) return this.emit('mini', on)
    // Fenêtre à part : mpv s'en occupe lui-même.
    const set = (name, value) => this.mpv.send('set_property', name, value)
    if (on) { this.fullscreen(false); this.widthBefore = this.controls.size?.w }
    set('ontop', on)
    set('auto-window-resize', !on) // la chaîne suivante garde cette taille
    const width = on ? 480 : this.widthBefore
    if (width) this.mpv.command('get_property', 'dwidth').then(video => set('current-window-scale', width / video), () => {})
    this.controls.set({ mini: on })
  }

  /** Met en pause ce qui passe dans une fenêtre à part. */
  hold() {
    if (!this.mpv || this.failed) return
    if (this.holding) { this.holding = 0; this.controls.set({ loading: false, paused: true }) }
    this.mpv.send('set_property', 'pause', true)
  }

  /** Ouvre la liste des chaînes tout de suite, puis la complète avec les autres listes du compte. */
  async openPanel() {
    if (!this.live) return this.message('La liste des chaînes s\'ouvre pendant une chaîne en direct.')
    if (this.panel.opened) return this.panel.close()
    if (this.controls.state.mini) return
    const { session, queue } = this
    const playing = queue.map(e => e.item)
    const first = [{ title: 'Liste en cours', items: playing }]
    this.panel.open(first, 0, this.current.key)
    try {
      const { mine, catalog } = await this.channels()
      // L'utilisateur a pu changer de compte, refermer la liste ou choisir une chaîne entre-temps.
      if (this.session !== session || this.queue !== queue || !this.panel.opened || this.panel.lists !== first) return
      const { lists, index } = channelLists(playing, this.current, mine, catalog)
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
    if (this.live) this.health.cut(Date.now())
    this.playedSince = null
    const code = this.httpError
    const busy = !this.live && isBusy(code)
    if (this.attempts < (busy ? this.busyWaits.length : !this.live ? RETRY_VOD : this.played ? RETRY_PLAYED : RETRY_LIVE)) {
      // Une chaîne qui marchait repart sans attendre la première fois.
      const wait = busy ? this.busyWaits[this.attempts] : this.retryDelay * Math.min(this.attempts + (this.live && this.played ? 0 : 1), 5)
      this.attempts++
      if (busy) this.message('Serveur occupé, nouvel essai…')
      this.retryTimer = setTimeout(() => this.load(), wait)
      return
    }
    const message = refusal(code)
    this.failed = true
    this.controls.set({ failed: message, loading: false })
    this.emit('problem', `${this.current.title} : ${message}`)
    if (code && code !== 404) this.explain(code, message)
  }

  /** Demande au serveur si toutes les lectures autorisées sont prises, et le dit à la place du premier message. */
  async explain(code, shown) {
    const { controls, session } = this
    const info = await session.api.login().catch(() => null)
    if (!info || !this.failed || controls.state.failed !== shown) return
    controls.set({ failed: refusal(code, Number(info.activeConnections), Number(info.maxConnections)) })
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
  message(text, time = 8000) { this.mpv?.send('show-text', text, time) }

  close() { this.mpv?.send('quit') }
}

module.exports = { Player, liveEntry, refusal }
