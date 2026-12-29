'use strict'
const { Drawing, H, line, arc } = require('./ass')
const { codeOf } = require('./languages')

const [SHADE, ID, WAIT] = [4, 5, 6]
const [WHITE, MUTED, ACCENT, DARK, PANEL, HIGH, RED] = ['F8F1F3', 'D8CCD0', 'FF8BA9', '330B18', '292324', '4F4245', '5A4DFF']
const BAR = 634
const ROW = 677
const MENU_ROW = 38
const HIDE = 2800
/** Mini-fenêtre : les boutons y gardent leur taille, l'image a donc moins de hauteur dans le repère du dessin. */
const MINI_H = 270

const clamp = (v, min, max) => Math.max(min, Math.min(v, max))
const time = s => {
  s = Math.max(0, Math.floor(s))
  const two = v => String(v).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const short = (text, max) => text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text

/** Coupe un message en lignes de `max` caractères au plus. */
const wrap = (text, max) => text.split(' ').reduce((lines, word) => {
  if (lines.length && `${lines.at(-1)} ${word}`.length <= max) lines[lines.length - 1] += ` ${word}`
  else lines.push(word)
  return lines
}, [])

/** Nom d'une piste audio ou de sous-titres : langue, puis précision du fichier. */
function trackName(track, index) {
  const { title } = track
  let name
  try {
    const code = codeOf(track)
    name = code && new Intl.DisplayNames(['fr'], { type: 'language', fallback: 'none' }).of(code)
  } catch { /* code de langue inconnu */ }
  name &&= name[0].toUpperCase() + name.slice(1)
  if (name && title && !title.toLowerCase().includes(name.toLowerCase())) return `${name} · ${title}`
  return title || name || `Piste ${index + 1}`
}

/**
 * Commandes dessinées par-dessus la vidéo.
 * @param send commande mpv ; @param act action demandée : (nom, valeur)
 */
class Controls {
  constructor({ send, act }) {
    Object.assign(this, { send, act })
    this.width = H * 16 / 9
    this.scale = 1
    this.mouse = { x: -1, y: -1 }
    this.reset()
  }

  /** Remise à zéro à l'ouverture du lecteur. */
  reset() {
    clearTimeout(this.timer)
    clearTimeout(this.clicking)
    clearInterval(this.fading)
    clearInterval(this.turning)
    clearInterval(this.ticking)
    this.turning = null
    Object.assign(this, { visible: false, opacity: 0, blocked: false, menu: null, drag: null, hover: null, drawnAt: 0 })
    this.state = { title: '', time: 0, duration: 0, cached: 0, volume: 100, tracks: [], versions: [], loading: true }
  }

  /** Nouvel état du lecteur ; redessine s'il y a quelque chose à montrer. */
  set(changes) {
    const before = this.state
    this.state = { ...before, ...changes }
    if (Boolean(before.mini) !== Boolean(this.state.mini)) { this.menu = null; this.resize(this.size ?? {}) }
    if ('loading' in changes || 'buffering' in changes || 'failed' in changes) this.wait()
    if ('paused' in changes && changes.paused !== before.paused || changes.failed && !before.failed) return this.wake()
    if (!this.visible) return
    // Le temps avance à chaque image : deux dessins par seconde suffisent.
    if ('programme' in changes || 'after' in changes) return this.draw(true) // le fond s'agrandit avec l'émission
    const keys = Object.keys(changes)
    if (keys.every(k => k === 'time' || k === 'cached') && Date.now() - this.drawnAt < 500) return
    this.draw()
  }

  /** Vrai en direct quand on sait ce qui passe. */
  get guided() { return Boolean(this.state.live && (this.state.programme || this.state.after)) }

  /** Hauteur du repère où l'on dessine. */
  get h() { return this.state?.mini ? MINI_H : H }
  get barY() { return this.state.mini ? MINI_H - 16 : BAR }

  get held() { return this.state.paused || this.state.failed || this.menu || this.drag }

  /** Montre les commandes, puis les cache si rien ne se passe. */
  wake(delay = HIDE) {
    if (this.blocked) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => { if (!this.held) this.hide() }, delay)
    if (this.visible) return this.draw()
    this.visible = true
    clearInterval(this.ticking)
    this.ticking = setInterval(() => { if (this.state.paused) this.draw() }, 20_000) // en pause, l'heure de fin recule
    this.ticking.unref()
    this.send('set_property', 'sub-pos', this.guided ? 79 : 84) // sous-titres au-dessus de la barre
    this.fade(1)
  }

  hide() {
    clearTimeout(this.timer)
    this.menu = null
    if (!this.visible) return
    this.visible = false
    clearInterval(this.ticking)
    this.send('set_property', 'sub-pos', 100)
    this.fade(0)
  }

  fade(target) {
    clearInterval(this.fading)
    const step = () => {
      this.opacity = target ? Math.min(1, this.opacity + 0.25) : Math.max(0, this.opacity - 0.25)
      if (this.opacity === target) clearInterval(this.fading)
      this.draw(true)
    }
    this.fading = setInterval(step, 30)
    step()
  }

  /** La liste des chaînes prend toute la place : rien d'autre à l'écran. */
  block(on) {
    this.blocked = on
    if (on) this.hide()
  }

  resize({ w, h }) {
    if (!w || !h) return
    this.size = { w, h }
    this.width = this.h * w / h
    this.scale = this.h / h
    if (this.visible) this.draw(true)
    this.wait(true)
  }

  // --- Souris ---

  move({ x, y, hover }) {
    const moved = x !== this.rawX || y !== this.rawY
    Object.assign(this, { rawX: x, rawY: y, mouse: { x: x * this.scale, y: y * this.scale } })
    if (hover === false && !this.drag) { this.hover = null; if (!this.held) this.hide(); return }
    if (!moved || this.blocked) return
    this.hover = this.at(this.mouse)?.id ?? null
    if (this.drag) this.slide()
    this.wake()
  }

  /** Zones qui réagissent à la souris, de la plus haute à la plus basse. */
  areas() {
    const { state: s, width: w } = this
    const list = []
    const add = (id, x, y, width, height, more) => list.push({ id, x, y, w: width, h: height, ...more })
    if (s.mini) {
      add('mini', 8, 8, 40, 40)
      add('retour', w - 48, 8, 40, 40)
      if (s.failed) { add('retry', w / 2 - 62, 178, 124, 40); return list }
      const [before, after] = s.live ? ['prev', 'next'] : ['reculer', 'avancer']
      if (!s.live || s.prev) add(before, w / 2 - 96, MINI_H / 2 - 22, 44, 44)
      add('pause', w / 2 - 28, MINI_H / 2 - 28, 56, 56)
      if (!s.live || s.next) add(after, w / 2 + 52, MINI_H / 2 - 22, 44, 44)
      add('muet', w - 48, 200, 40, 40)
      if (!s.live && s.duration > 0) add('barre', 16, this.barY - 10, w - 32, 20)
      return list
    }
    if (this.menu) {
      const { rows, x, y, width } = this.menuBox()
      rows.forEach((row, i) => add(`piste:${row.id}`, x, y + 8 + i * MENU_ROW, width, MENU_ROW))
    }
    add('retour', 20, 16, 44, 44)
    if (s.failed) {
      const other = s.next ? 'next' : s.versions.length > 1 && 'version'
      add('retry', w / 2 - (other ? 172 : 80), 392, 160, 46)
      if (other) add(other, w / 2 + 12, 392, 160, 46)
      return list
    }
    if (!s.live && s.duration > 0) add('barre', 32, BAR - 12, w - 64, 24)
    const wide = w >= 760
    let x = 24
    const button = (id, size = 44) => { add(id, x, ROW - size / 2, size, size); x += size + 6 }
    if (s.prev) button('prev')
    if (!s.live && wide) button('reculer')
    button('pause', 50)
    if (!s.live && wide) button('avancer')
    if (s.next) button('next')
    x += 8
    button('muet')
    if (wide) { add('volume', x, ROW - 16, 90, 32); x += 104 }
    this.timeX = x + 6
    x = w - 24
    const right = (id, width, more) => { x -= width; add(id, x, ROW - 20, width, 40, more); x -= 8 }
    right('plein', 44)
    if (!s.simple) right('mini', 44)
    const audio = s.tracks.filter(t => t.type === 'audio'), subs = s.tracks.filter(t => t.type === 'sub')
    if (subs.length) right('sub', 116, { label: 'Sous-titres' })
    if (audio.length > 1) right('audio', 74, { label: 'Audio' })
    if (s.versions.length > 1 && !s.simple) right('version', 86, { label: 'Version' })
    if (s.live) right('liste', 96, { label: 'Chaînes' })
    // Seulement s'il reste de la place après « En direct ».
    if (s.live && s.before && !s.simple) {
      const label = `Avant : ${short(s.before, 14)}`
      const width = Math.round(label.length * 8 + 30)
      if (x - width > this.timeX + 100) right('avant', width, { label })
    }
    return list
  }

  at({ x, y }) { return this.areas().find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) }

  /** Bouton gauche : « d » enfoncé, « u » relâché, « p » les deux d'un coup. */
  press(phase) {
    if (phase === 'p') { this.press('d'); return this.press('u') }
    if (this.blocked) return
    if (phase === 'd') {
      this.double = false
      // Commandes cachées : le premier clic ne doit pas toucher un bouton invisible.
      const area = this.visible ? this.at(this.mouse) : null
      this.outside = !area
      if (this.menu && !area?.id.startsWith('piste:')) {
        const { type } = this.menu
        this.menu = null
        this.outside = false
        if (!area || area.id === type) return this.wake()
      }
      if (area?.id === 'barre' || area?.id === 'volume') { this.drag = { id: area.id, area }; this.slide() } else if (area) this.click(area.id)
      return this.wake()
    }
    if (phase !== 'u') return
    if (this.drag) {
      const { id, value } = this.drag
      this.drag = null
      if (id === 'barre') { this.act('aller', value); this.set({ time: value }) }
      return this.wake()
    }
    if (!this.outside || this.double || this.state.live || this.state.failed) return
    // Un double-clic met en plein écran : on attend de savoir.
    clearTimeout(this.clicking)
    this.clicking = setTimeout(() => this.act('pause'), 260)
  }

  doubleClick() {
    clearTimeout(this.clicking)
    this.double = true
    if (!this.blocked && !(this.visible && this.at(this.mouse))) this.act(this.state.mini ? 'mini' : 'plein')
  }

  slide() {
    const { id, area } = this.drag
    const ratio = clamp((this.mouse.x - area.x) / area.w, 0, 1)
    if (id === 'barre') this.drag.value = ratio * this.state.duration
    else { this.act('volume', Math.round(ratio * 100)); this.state.volume = ratio * 100; this.state.muted = false }
  }

  click(id) {
    if (id.startsWith('piste:')) {
      this.act(this.menu.type, id.slice(6))
      this.menu = null
    } else if (id === 'audio' || id === 'sub' || id === 'version') this.menu = { type: id }
    else this.act(id)
  }

  menuBox() {
    const { type } = this.menu
    const { failed, versions } = this.state
    const tracks = this.state.tracks.filter(t => t.type === type)
    const rows = type === 'version' ? versions : tracks.map((t, i) => ({ id: String(t.id), name: trackName(t, i), on: t.selected }))
    if (type === 'sub') rows.unshift({ id: 'no', name: 'Désactivés', on: !tracks.some(t => t.selected) })
    const shown = rows.slice(0, 12)
    const width = clamp(Math.max(...shown.map(r => r.name.length)) * 9.5 + 60, 190, 380)
    const height = shown.length * MENU_ROW + 16
    // « Lecture impossible » : sous le bouton, au milieu de l'écran.
    if (failed) return { rows: shown, width, height, x: this.width / 2 + 12, y: Math.min(446, H - height - 12) }
    return { rows: shown, width, height, x: this.width - width - 24, y: BAR - 24 - height }
  }

  // --- Dessin ---

  /** Roue de chargement, visible même quand les commandes sont cachées. */
  wait(force) {
    const { loading, buffering, failed } = this.state
    const on = Boolean((loading || buffering) && !failed)
    if (on === Boolean(this.turning) && !force) return
    clearInterval(this.turning)
    this.turning = null
    if (!on) return this.send('osd-overlay', WAIT, 'none', '')
    const turn = () => {
      const out = new Drawing()
      const angle = Date.now() / 1000 % 1
      const radius = this.state.mini ? 36 : 26 // autour du bouton pause de la mini-fenêtre
      out.shape(arc(this.width / 2, this.h / 2, radius, 5, 0, 1), WHITE, { alpha: 'C8' })
      out.shape(arc(this.width / 2, this.h / 2, radius, 5, angle, angle + 0.28), ACCENT)
      this.send('osd-overlay', WAIT, 'ass-events', String(out), Math.round(this.width), this.h, 400)
    }
    this.turning = setInterval(turn, 70)
    turn()
  }

  draw(shade) {
    this.drawnAt = Date.now()
    if (!this.opacity) return [SHADE, ID].forEach(id => this.send('osd-overlay', id, 'none', ''))
    if (shade) {
      // À part : le flou est long à calculer et ne change qu'avec la fenêtre.
      const out = new Drawing(this.opacity)
      const w = this.width
      const top = H - (this.guided ? 138 : 104)
      if (this.state.mini) out.box(0, 0, w, MINI_H, '0A0608', '66')
      else {
        out.shape(line([[-120, top], [w + 120, top], [w + 120, H + 120], [-120, H + 120]]), '0A0608', { alpha: '1C', blur: 46 })
        out.shape(line([[-120, -120], [w + 120, -120], [w + 120, 72], [-120, 72]]), '0A0608', { alpha: '30', blur: 40 })
      }
      this.send('osd-overlay', SHADE, 'ass-events', String(out), Math.round(w), this.h, 100)
    }
    this.send('osd-overlay', ID, 'ass-events', this.render(Date.now()), Math.round(this.width), this.h, 500)
  }

  render(now) {
    const { state: s, width: w, hover } = this
    const out = new Drawing(this.opacity)
    const areas = this.areas()
    const find = id => areas.find(a => a.id === id)
    if (s.mini) return this.renderMini(out, areas, now)

    this.icon(out, find('retour'), hover)
    out.text(78, s.subtitle ? 29 : 38, 24, WHITE, s.title, { bold: 1, to: w - 24 })
    if (s.subtitle) out.text(78, 54, 16, MUTED, s.subtitle, { to: w - 24 })

    if (s.failed) {
      const lines = wrap(s.failed.replace(/^Lecture impossible : (.)/, (_, c) => c.toUpperCase()), 84)
      const top = 366 - 23 * (lines.length - 1)
      out.text(w / 2, top - 31, 25, WHITE, 'Lecture impossible', { align: 5, bold: 1, from: 0 })
      lines.forEach((text, i) => out.text(w / 2, top + 23 * i, 17, MUTED, text, { align: 5, from: 0 }))
      for (const [id, label] of [['retry', 'Réessayer'], ['next', s.live ? 'Chaîne suivante' : 'Épisode suivant'], ['version', 'Autre version']]) {
        const a = find(id)
        if (!a) continue
        out.round(a.x, a.y, a.w, a.h, 12, id === 'retry' ? ACCENT : hover === id ? HIGH : PANEL)
        out.text(a.x + a.w / 2, a.y + a.h / 2, 17, id === 'retry' ? DARK : WHITE, label, { align: 5, bold: 1, from: a.x })
      }
      if (this.menu) this.drawMenu(out)
      return String(out)
    }

    this.bar(out, find('barre'), now)
    for (const a of areas) {
      if (['prev', 'reculer', 'pause', 'avancer', 'next', 'muet', 'mini', 'plein'].includes(a.id)) this.icon(out, a, hover)
      if (!a.label) continue
      const on = this.menu?.type === a.id
      out.round(a.x, a.y + 2, a.w, 36, 18, on ? ACCENT : hover === a.id ? HIGH : PANEL, on ? '00' : '30')
      out.text(a.x + a.w / 2, ROW, 16, on ? DARK : WHITE, a.label, { align: 5, from: a.x })
    }
    const volume = find('volume')
    if (volume) this.track(out, volume.x, ROW, volume.w, [[1, 'FFFFFF', 'B8'], [s.muted ? 0 : clamp(s.volume / 100, 0, 1), WHITE]], hover === 'volume' || this.drag?.id === 'volume')
    if (s.live) {
      out.round(this.timeX, ROW - 4, 8, 8, 4, RED)
      out.text(this.timeX + 15, ROW, 16, WHITE, 'En direct')
    } else if (s.duration > 0) {
      const at = this.drag?.id === 'barre' ? this.drag.value : s.time
      const text = `${time(at)}  /  ${time(s.duration)}`
      out.text(this.timeX, ROW, 17, WHITE, text)
      // L'heure de fin, si les boutons de droite lui laissent la place.
      const x = this.timeX + text.length * 7 + 14
      const room = Math.min(...areas.filter(a => a.x > this.timeX && a.y > BAR).map(a => a.x))
      if (s.duration > at && x + 150 < room) out.text(x, ROW, 15, MUTED, `Se termine à ${hour(now + (s.duration - at) * 1000)}`)
    }
    if (this.menu) this.drawMenu(out)
    return String(out)
  }

  /** Mini-fenêtre : agrandir, fermer, pause, zapper ou avancer, et ce qui passe. */
  renderMini(out, areas, now) {
    const { state: s, width: w, hover } = this
    out.text(56, 28, 15, WHITE, short(s.title, Math.floor((w - 116) / 7.5)), { bold: 1, to: w - 56 })
    for (const a of areas) if (a.id !== 'retry' && a.id !== 'barre') this.icon(out, a, hover)
    if (s.failed) {
      const lines = wrap(s.failed.replace(/^Lecture impossible : (.)/, (_, c) => c.toUpperCase()), Math.floor(w / 7.5))
      lines.slice(0, 5).forEach((text, i) => out.text(w / 2, 74 + 20 * i, 14, WHITE, text, { align: 5, from: 0 }))
      const a = areas.find(b => b.id === 'retry')
      out.round(a.x, a.y, a.w, a.h, 11, ACCENT)
      out.text(a.x + a.w / 2, a.y + a.h / 2, 15, DARK, 'Réessayer', { align: 5, bold: 1, from: a.x })
      return String(out)
    }
    const area = areas.find(a => a.id === 'barre')
    if (area) {
      this.bar(out, area, now)
      out.text(16, 226, 14, WHITE, `${time(this.drag?.id === 'barre' ? this.drag.value : s.time)}  /  ${time(s.duration)}`)
    } else if (s.live && s.programme) {
      const { title, start, end } = s.programme
      out.text(16, 226, 14, MUTED, short(title, Math.floor((w - 80) / 7)), { to: w - 56 })
      this.track(out, 16, this.barY, w - 32, [[1, 'FFFFFF', 'B8'], [clamp((now - start) / (end - start), 0, 1), ACCENT]], false)
    }
    return String(out)
  }

  /** Avancement du film, ou de l'émission en cours. */
  bar(out, area, now) {
    const { state: s, width: w } = this
    if (s.live) return this.guide(out, now)
    if (!area) return
    const active = this.hover === 'barre' || this.drag?.id === 'barre'
    const at = this.drag?.id === 'barre' ? this.drag.value : s.time
    const y = this.barY
    this.track(out, area.x, y, area.w, [
      [1, 'FFFFFF', 'B8'], [clamp(s.cached / s.duration, 0, 1), 'FFFFFF', '90'], [clamp(at / s.duration, 0, 1), ACCENT],
    ], active, true)
    if (!active) return
    const ratio = clamp((this.mouse.x - area.x) / area.w, 0, 1)
    const x = clamp(area.x + ratio * area.w, 64, w - 64)
    out.round(x - 36, y - 46, 72, 28, 8, PANEL)
    out.text(x, y - 32, 16, WHITE, time(ratio * s.duration), { align: 5, from: 0 })
  }

  /** L'émission en cours et la suivante sur une ligne, puis l'avancement entre l'heure de début et celle de fin. */
  guide(out, now) {
    const { state: { programme: p, after }, width: w } = this
    const y = BAR - 32
    const room = w - 64
    // Largeur estimée : la suite cède la place au titre en cours, et disparaît d'une petite fenêtre.
    const next = after && (w >= 760 || !p) ? short(`Ensuite à ${hour(after.start)} : ${after.title}`, Math.floor(room * (p ? 0.42 : 1) / 8)) : ''
    if (next) out.text(p ? w - 32 : 32, y, 16, MUTED, next, { align: p ? 6 : 4, from: 0 })
    if (!p) return
    const left = room - (next ? next.length * 8 + 24 : 0)
    out.text(32, y, 21, WHITE, short(p.title, Math.floor(left / 10.5)), { bold: 1, to: 32 + left })
    out.text(32, BAR, 15, MUTED, hour(p.start))
    out.text(w - 32, BAR, 15, MUTED, hour(p.end), { align: 6, from: 0 })
    this.track(out, 86, BAR, w - 172, [[1, 'FFFFFF', 'B8'], [clamp((now - p.start) / (p.end - p.start), 0, 1), ACCENT]], false)
  }

  /** Glissière : couches [proportion, couleur, transparence], de la plus basse à la plus haute. */
  track(out, x, y, width, layers, active, knob = active) {
    const h = active ? 7 : 4
    for (const [ratio, color, alpha] of layers) if (ratio > 0) out.round(x, y - h / 2, Math.max(h, width * ratio), h, h / 2, color, alpha)
    const r = active ? 9 : 6
    if (knob) out.round(x + width * layers.at(-1)[0] - r, y - r, r * 2, r * 2, r, WHITE)
  }

  drawMenu(out) {
    const { rows, x, y, width, height } = this.menuBox()
    out.round(x, y, width, height, 14, PANEL, '08')
    rows.forEach((row, i) => {
      const top = y + 8 + i * MENU_ROW
      if (this.hover === `piste:${row.id}`) out.round(x + 6, top, width - 12, MENU_ROW, 9, HIGH)
      if (row.on) out.round(x + 18, top + MENU_ROW / 2 - 4, 8, 8, 4, ACCENT)
      out.text(x + 38, top + MENU_ROW / 2, 17, row.on ? ACCENT : WHITE, row.name, { to: x + width - 12 })
    })
  }

  icon(out, { id, x, y, w: size }, hover) {
    const s = this.state
    const cx = x + size / 2, cy = y + size / 2
    const main = id === 'pause'
    if (main) out.round(x, y, size, size, size / 2, hover === id ? 'FFA9C0' : ACCENT)
    else if (hover === id) out.round(x, y, size, size, size / 2, 'FFFFFF', 'D0')
    const color = main ? DARK : WHITE
    const poly = (points, edge = 1) => out.shape(line(points.map(([px, py]) => [cx + px, cy + py])), color, { edge })
    const rect = (px, py, w, h) => out.round(cx + px, cy + py, w, h, 1.5, color)
    const curve = (px, py, r, from, to, thickness = 2.4) => out.shape(arc(cx + px, cy + py, r, thickness, from, to), color)
    switch (id) {
      case 'retour':
        if (s.mini) { poly([[-7.5, -6.3], [-6.3, -7.5], [7.5, 6.3], [6.3, 7.5]], 0.4); return poly([[7.5, -6.3], [6.3, -7.5], [-7.5, 6.3], [-6.3, 7.5]], 0.4) }
        poly([[-8, 0], [-1, -7], [0.5, -5.5], [-5, 0], [0.5, 5.5], [-1, 7]], 0.6)
        return rect(-7, -1.3, 16, 2.6)
      case 'pause':
        if (s.paused) return poly([[-5, -8], [9, 0], [-5, 8]], 1.5)
        rect(-7, -8.5, 5, 17)
        return rect(2, -8.5, 5, 17)
      case 'prev': poly([[7, -6.5], [-3.5, 0], [7, 6.5]]); return rect(-8.5, -7.5, 2.8, 15)
      case 'next': poly([[-7, -6.5], [3.5, 0], [-7, 6.5]]); return rect(5.7, -7.5, 2.8, 15)
      case 'reculer':
        curve(0, 1, 11, -0.86, 0)
        poly([[-0.5, -14], [-0.5, -6], [-6, -10]], 0.5)
        return out.text(cx, cy + 1.5, 12, color, '10', { align: 5, bold: 1, from: x })
      case 'avancer':
        curve(0, 1, 11, 0, 0.86)
        poly([[0.5, -14], [0.5, -6], [6, -10]], 0.5)
        return out.text(cx, cy + 1.5, 12, color, '10', { align: 5, bold: 1, from: x })
      case 'muet':
        poly([[-10, -3.2], [-6, -3.2], [-1, -7.5], [-1, 7.5], [-6, 3.2], [-10, 3.2]])
        if (s.muted || s.volume < 1) { poly([[4, -4.2], [10.6, 3], [9.4, 4.2], [2.8, -3]], 0.3); return poly([[9.4, -4.2], [10.6, -3], [4, 4.2], [2.8, 3]], 0.3) }
        curve(0, 0, 5, 0.12, 0.38)
        if (s.volume >= 50) curve(0, 0, 10, 0.12, 0.38)
        return
      case 'mini':
        if (!s.mini) {
          for (const [px, py, pw, ph] of [[-11, -8.5, 22, 2.2], [-11, -8.5, 2.2, 17], [-11, 6.3, 9, 2.2], [8.8, -8.5, 2.2, 7]]) rect(px, py, pw, ph)
          return out.round(cx + 1, cy + 1, 11, 8, 2, color)
        }
        // en petit, le même bouton agrandit
      case 'plein': {
        const d = s.fullscreen ? -1 : 1 // coins tournés vers l'intérieur pour quitter le plein écran
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const corner = s.fullscreen ? 3 : 9
          const [px, py] = [sx * corner, sy * corner]
          poly([[px, py], [px - d * sx * 6, py], [px - d * sx * 6, py - d * sy * 1.8], [px - d * sx * 1.8, py - d * sy * 1.8], [px - d * sx * 1.8, py - d * sy * 6], [px, py - d * sy * 6]], 0.4)
        }
      }
    }
  }
}

module.exports = { Controls, trackName, time }
