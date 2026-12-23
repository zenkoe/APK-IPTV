'use strict'

/** Hauteur de référence de l'image : tout est dessiné dans ce repère, quelle que soit la fenêtre. */
const H = 720

/** Texte sans effet sur la mise en forme ASS. */
const plain = text => String(text).replace(/\\/g, '\\\u2060').replace(/\{/g, '\\{').replace(/\s+/g, ' ')
const n = v => v.toFixed(1)

/** Dessin ASS pour mpv. Couleurs dans l'ordre bleu, vert, rouge. */
class Drawing {
  constructor() { this.lines = [] }

  box(x, y, w, h, color, alpha = '00') {
    this.lines.push(`{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${color}&\\1a&H${alpha}&\\p1}m ${n(x)} ${n(y)} l ${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + h)} ${n(x)} ${n(y + h)}`)
  }

  text(x, y, size, color, value, { align = 4, bold = 0, from = x, to = 9999 } = {}) {
    this.lines.push(`{\\an${align}\\pos(${n(x)},${n(y)})\\q2\\clip(${n(from)},0,${n(to)},${H})\\bord0\\shad0\\fnsans-serif\\fs${size}\\b${bold}\\1c&H${color}&}${plain(value)}`)
  }

  toString() { return this.lines.join('\n') }
}

module.exports = { Drawing, H }
