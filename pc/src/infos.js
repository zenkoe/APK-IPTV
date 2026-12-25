'use strict'
const { Drawing, H } = require('./ass')

const ID = 9
const ROW = 27
const [WHITE, MUTED, GOOD, BAD] = ['F8F1F3', 'BAAAAE', '9BE08A', '5CB4FF']

/** Infos de la chaîne, en haut à gauche de la vidéo, sous le titre. */
class InfoPanel {
  constructor({ send }) { Object.assign(this, { send, width: H * 16 / 9, shown: false }) }

  resize({ w, h }) { if (w && h) this.width = H * w / h }

  /** @param lines lignes [nom, valeur, tout va bien] de health.js, ou null pour cacher le panneau */
  show(lines) {
    if (!lines) {
      if (this.shown) this.send('osd-overlay', ID, 'none', '')
      this.shown = false
      return
    }
    this.shown = true
    const width = Math.min(Math.max(...lines.map(([, text]) => text.length)) * 7.8 + 142, this.width - 48)
    const out = new Drawing()
    out.round(24, 84, width, lines.length * ROW + 20, 14, '120E10', '30')
    lines.forEach(([name, text, good], i) => {
      const y = 94 + ROW * (i + 0.5)
      out.text(40, y, 16, MUTED, name)
      out.text(142, y, 16, good === undefined ? WHITE : good ? GOOD : BAD, text, { bold: good === undefined ? 0 : 1, to: 24 + width - 8 })
    })
    this.send('osd-overlay', ID, 'ass-events', String(out), Math.round(this.width), H, 450) // sous les commandes
  }
}

module.exports = { InfoPanel }
