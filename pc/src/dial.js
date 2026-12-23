'use strict'
const { Drawing, H } = require('./ass')

const ID = 8

/** Numéro de chaîne en train d'être tapé, en haut de la vidéo. */
class DialBadge {
  constructor({ send }) { Object.assign(this, { send, width: H * 16 / 9 }) }

  resize({ w, h }) { if (w && h) this.width = H * w / h }

  /** @param said { typed, name, missing } ou null ; @param aside la liste des chaînes occupe la droite */
  show(said, aside) {
    if (!said) return this.send('osd-overlay', ID, 'none', '')
    const text = said.name ?? (said.missing ? 'Aucune chaîne sur ce numéro' : '')
    const wide = 60 + said.typed.length * 34 + text.length * 14
    const width = Math.min(wide, this.width - 60)
    const left = aside ? 30 : this.width - width - 30
    const out = new Drawing()
    out.round(left, 28, width, 84, 16, '120E10', '1C')
    out.text(left + 24, 70, 58, 'FF8BA9', said.typed, { bold: 1 })
    out.text(left + 40 + said.typed.length * 34, 70, 26, said.name ? 'F8F1F3' : 'BAAAAE', text, { bold: said.name ? 1 : 0, to: left + width - 16 })
    this.send('osd-overlay', ID, 'ass-events', String(out), Math.round(this.width), H, 3000) // au-dessus de tout
  }
}

module.exports = { DialBadge }
