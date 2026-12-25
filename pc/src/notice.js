'use strict'
const { Drawing, H } = require('./ass')

const ID = 9
const SECTION = 'iptv-maj'
const [WIDTH, HEIGHT, TOP, MARGIN] = [470, 138, 470, 24]
/** Boutons, depuis le coin du message. */
const BUTTONS = [
  { id: 'maj', label: 'Redémarrer', key: 'Entrée', x: 18, y: 82, w: 224, h: 40 },
  { id: 'plus-tard', label: 'Plus tard', key: 'Échap', x: 252, y: 82, w: 200, h: 40 },
]

/** Nouvelle version prête, annoncée par-dessus une chaîne ; les boutons ne captent la souris que lorsqu'elle est dessus. */
class UpdateNotice {
  constructor({ send }) {
    Object.assign(this, { send, version: null, hidden: false, shown: false, over: null, width: H * 16 / 9, scale: 1, mouse: { x: 0, y: 0 } })
  }

  /** @param version à annoncer, null pour enlever le message */
  show(version) {
    this.version = version
    this.refresh()
  }

  /** Cache le message, sans l'oublier, quand il gênerait. */
  hide(on) {
    if (on === this.hidden) return
    this.hidden = on
    this.refresh()
  }

  refresh() {
    const before = this.shown
    this.shown = this.version !== null && !this.hidden
    this.track()
    if (this.shown || before) this.draw()
  }

  /** Nouveau lecteur : il ne connaît encore ni le dessin ni les boutons. */
  reset() {
    Object.assign(this, { over: null, shown: false, hidden: true })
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

  get left() { return Math.max(0, this.width - WIDTH - MARGIN) }

  /** Suit la souris ; vrai si elle vient de changer de bouton. */
  track() {
    const x = this.mouse.x * this.scale - this.left
    const y = this.mouse.y * this.scale - TOP
    const over = this.shown ? BUTTONS.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)?.id ?? null : null
    if (over === this.over) return false
    this.over = over
    if (over) this.send('define-section', SECTION, `MBTN_LEFT script-message iptv ${over}\nMBTN_LEFT_DBL ignore`, 'force')
    this.send(over ? 'enable-section' : 'disable-section', SECTION)
    return true
  }

  draw() {
    if (!this.shown) return this.send('osd-overlay', ID, 'none', '')
    const { left } = this
    const out = new Drawing()
    out.round(left - 1.5, TOP - 1.5, WIDTH + 3, HEIGHT + 3, 17, 'FF8BA9')
    out.round(left, TOP, WIDTH, HEIGHT, 16, '1D1618')
    out.text(left + 18, TOP + 27, 24, 'F8F1F3', `Iptv-Zko ${this.version} est prête`, { bold: 1, to: left + WIDTH - 16 })
    out.text(left + 18, TOP + 56, 17, 'D8CCD0', "L'app redémarre pour installer la mise à jour.", { to: left + WIDTH - 16 })
    for (const b of BUTTONS) {
      const [x, y, main] = [left + b.x, TOP + b.y, b.id === 'maj']
      if (this.over === b.id) out.round(x - 2.5, y - 2.5, b.w + 5, b.h + 5, 13, 'FFFFFF')
      out.round(x, y, b.w, b.h, 11, main ? 'FF8BA9' : '4F4245')
      out.text(x + 14, y + b.h / 2, 19, main ? '330B18' : 'F8F1F3', b.label, { bold: 1 })
      out.text(x + b.w - 12, y + b.h / 2, 15, main ? '330B18' : 'D8CCD0', b.key, { align: 6, from: x })
    }
    this.send('osd-overlay', ID, 'ass-events', String(out), Math.round(this.width), H, 1000)
  }
}

module.exports = { UpdateNotice }
