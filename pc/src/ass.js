'use strict'

/** Hauteur de référence de l'image : tout est dessiné dans ce repère, quelle que soit la fenêtre. */
const H = 720
const FONT = process.platform === 'win32' ? 'Segoe UI' : 'sans-serif'

/** Texte sans effet sur la mise en forme ASS. */
const plain = text => String(text).replace(/\\/g, '\\\u2060').replace(/\{/g, '\\{').replace(/\s+/g, ' ')
const n = v => v.toFixed(1)
const line = ([first, ...rest]) => `m ${n(first[0])} ${n(first[1])} l ${rest.map(p => `${n(p[0])} ${n(p[1])}`).join(' ')}`

/** Arc épais, angles en tours depuis le haut, dans le sens des aiguilles d'une montre. */
function arc(cx, cy, radius, thickness, from, to) {
  const steps = Math.max(6, Math.ceil(Math.abs(to - from) * 40))
  const side = r => Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + (to - from) * i / steps) * 2 * Math.PI
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)]
  })
  return line([...side(radius + thickness / 2), ...side(radius - thickness / 2).reverse()])
}

function rounded(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  const k = r * 0.45 // reste de la courbe jusqu'au coin
  const p = (...v) => v.map(n).join(' ')
  return `m ${p(x + r, y)} l ${p(x + w - r, y)} b ${p(x + w - k, y, x + w, y + k, x + w, y + r)} l ${p(x + w, y + h - r)}`
    + ` b ${p(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h)} l ${p(x + r, y + h)}`
    + ` b ${p(x + k, y + h, x, y + h - k, x, y + h - r)} l ${p(x, y + r)} b ${p(x, y + k, x + k, y, x + r, y)}`
}

/** Dessin ASS pour mpv. Couleurs dans l'ordre bleu, vert, rouge ; alpha 00 : opaque. */
class Drawing {
  constructor(opacity = 1) { this.lines = []; this.opacity = opacity }

  alpha(hex) { return Math.round(255 - (255 - parseInt(hex, 16)) * this.opacity).toString(16).toUpperCase().padStart(2, '0') }

  /** @param edge épaisseur ajoutée autour, qui arrondit les angles ; @param blur flou du bord */
  shape(path, color, { alpha = '00', edge = 0, blur = 0 } = {}) {
    const a = this.alpha(alpha)
    this.lines.push(`{\\an7\\pos(0,0)\\bord${edge}\\shad0\\blur${blur}\\1c&H${color}&\\3c&H${color}&\\1a&H${a}&\\3a&H${a}&\\p1}${path}`)
  }

  box(x, y, w, h, color, alpha = '00') { this.shape(line([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), color, { alpha }) }
  round(x, y, w, h, r, color, alpha = '00') { this.shape(rounded(x, y, w, h, r), color, { alpha }) }

  text(x, y, size, color, value, { align = 4, bold = 0, from = x, to = 9999 } = {}) {
    this.lines.push(`{\\an${align}\\pos(${n(x)},${n(y)})\\q2\\clip(${n(from)},0,${n(to)},${H})\\bord0\\shad0\\alpha&H${this.alpha('00')}&\\fn${FONT}\\fs${size}\\b${bold}\\1c&H${color}&}${plain(value)}`)
  }

  toString() { return this.lines.join('\n') }
}

module.exports = { Drawing, H, line, arc }
