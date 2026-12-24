'use strict'

/** Image de la mini-fenêtre, sans sa barre de titre. */
const SIZE = { width: 480, height: 270 }
const MARGIN = 16

/** Là où on l'avait laissée si c'est encore dans l'écran, sinon en bas à droite. */
function spot(saved, area, size) {
  if (saved && saved.x >= area.x && saved.y >= area.y && saved.x + saved.width <= area.x + area.width && saved.y + saved.height <= area.y + area.height) return saved
  return { x: area.x + area.width - size.width - MARGIN, y: area.y + area.height - size.height - MARGIN, ...size }
}

/** La fenêtre de l'app réduite à la vidéo, au-dessus des autres fenêtres. */
class Mini {
  /** @param area zone utile de l'écran où se trouve un rectangle ; @param saved, keep dernière place choisie ; @param minimum taille normale la plus petite */
  constructor({ window, area, saved, keep, minimum }) {
    Object.assign(this, { window, area, saved, keep, minimum })
    this.before = null
  }

  get on() { return this.before !== null }

  async enter() {
    const { window } = this
    if (this.on) return
    this.before = { bounds: window.getNormalBounds(), maximized: window.isMaximized() }
    if (window.isFullScreen()) {
      await new Promise(done => { window.once('leave-full-screen', done); setTimeout(done, 1500); window.setFullScreen(false) })
      if (!this.on || window.isDestroyed()) return // vidéo fermée entre-temps
    }
    if (window.isMaximized()) window.unmaximize()
    const outer = window.getBounds(), inner = window.getContentBounds()
    const size = { width: SIZE.width + outer.width - inner.width, height: SIZE.height + outer.height - inner.height }
    const saved = this.saved()
    window.setMinimumSize(320, 200)
    window.setMaximizable(false)
    window.setAlwaysOnTop(true)
    window.setBounds(spot(saved, this.area(saved ?? outer), size))
  }

  leave() {
    if (!this.on) return
    const { window, before } = this
    this.keep(window.getNormalBounds())
    this.before = null
    window.setAlwaysOnTop(false)
    window.setMaximizable(true)
    window.setMinimumSize(...this.minimum)
    window.setBounds(before.bounds)
    if (before.maximized) window.maximize()
  }
}

module.exports = { Mini, spot }
