'use strict'
const { Drawing, H } = require('./ass')

const ID = 8
const SECTION = 'iptv-suivant'
const [WIDTH, HEIGHT, TOP, MARGIN] = [350, 66, 556, 24]

/** Le générique commence : 5 % de la durée, entre 20 secondes et 3 minutes avant la fin. */
const nearEnd = (time, duration) => duration > 0 && time > 0 && duration - time <= Math.max(20, Math.min(duration * 0.05, 180))

/** Bouton « Épisode suivant » dessiné par-dessus la vidéo ; il ne capte la souris que lorsqu'elle est dessus. */
class NextButton {
  constructor({ send }) {
    this.send = send
    this.label = null
    this.hover = false
    this.width = H * 16 / 9
    this.scale = 1
    this.mouse = { x: 0, y: 0 }
  }

  get shown() { return this.label !== null }

  /** @param label titre de l'épisode suivant, null pour cacher le bouton */
  show(label) {
    if (label === this.label) return
    this.label = label
    this.track()
    this.draw()
  }

  resize({ w, h }) {
    if (!w || !h) return
    this.width = H * w / h
    this.scale = H / h
    this.track()
    if (this.shown) this.draw()
  }

  move({ x, y }) {
    this.mouse = { x, y }
    if (this.track()) this.draw()
  }

  /** Suit la souris ; vrai si elle vient d'entrer ou de sortir. */
  track() {
    const x = this.mouse.x * this.scale - (this.width - WIDTH - MARGIN)
    const y = this.mouse.y * this.scale - TOP
    const hover = this.shown && x >= 0 && x <= WIDTH && y >= 0 && y <= HEIGHT
    if (hover === this.hover) return false
    this.hover = hover
    if (hover) this.send('define-section', SECTION, 'MBTN_LEFT script-message iptv suivant\nMBTN_LEFT_DBL ignore', 'force')
    this.send(hover ? 'enable-section' : 'disable-section', SECTION)
    // Sinon le clic déplacerait la fenêtre.
    this.send('set_property', 'window-dragging', !hover)
    return true
  }

  draw() {
    if (!this.shown) return this.send('osd-overlay', ID, 'none', '')
    const left = this.width - WIDTH - MARGIN
    const out = new Drawing()
    if (this.hover) out.box(left - 3, TOP - 3, WIDTH + 6, HEIGHT + 6, 'FFFFFF')
    out.box(left, TOP, WIDTH, HEIGHT, 'FF8BA9')
    out.text(left + 18, TOP + 22, 23, '330B18', 'Épisode suivant  ›', { bold: 1 })
    out.text(left + WIDTH - 16, TOP + 22, 15, '330B18', 'Entrée', { align: 6, from: left })
    out.text(left + 18, TOP + 47, 17, '330B18', this.label, { to: left + WIDTH - 16 })
    this.send('osd-overlay', ID, 'ass-events', String(out), Math.round(this.width), H, 1000)
  }
}

module.exports = { NextButton, nearEnd }
