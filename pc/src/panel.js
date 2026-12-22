'use strict'

// Hauteur de référence de l'image : tout est dessiné dans ce repère, quelle que soit la fenêtre.
const H = 720
const HEAD = 62
const FOOT = 40
const ROW = 56
const ROWS = Math.floor((H - HEAD - FOOT) / ROW)
const ID = 7
const SECTION = 'iptv-chaines'
const KEYS = {
  UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right', PGUP: 'pageup', PGDWN: 'pagedown', HOME: 'home', END: 'end',
  ENTER: 'enter', KP_ENTER: 'enter', ESC: 'close', TAB: 'close', c: 'close', MBTN_RIGHT: 'close',
  MBTN_LEFT: 'click', MBTN_LEFT_DBL: 'ignore', WHEEL_UP: 'wheelup', WHEEL_DOWN: 'wheeldown',
}

/** Texte sans effet sur la mise en forme ASS. */
const plain = text => String(text).replace(/\\/g, '\\\u2060').replace(/\{/g, '\\{').replace(/\s+/g, ' ')
const clamp = (n, min, max) => Math.max(min, Math.min(n, max))

/**
 * Liste des chaînes dessinée par-dessus la vidéo.
 * @param send commande mpv ; @param epg programme d'une chaîne ; @param choose lecture d'une liste à un index
 */
class ChannelPanel {
  constructor({ send, epg, choose }) {
    Object.assign(this, { send, epg, choose })
    this.opened = false
    this.width = H * 16 / 9
    this.scale = 1
    this.mouse = { x: 0, y: 0 }
  }

  get list() { return this.lists[this.listIndex] }
  get panelWidth() { return Math.min(430, this.width * 0.9) }
  get left() { return this.width - this.panelWidth }

  open(lists, index, playingKey) {
    this.opened = true
    this.playingKey = playingKey
    this.programmes = new Map()
    this.setLists(lists, index)
    this.send('define-section', SECTION, Object.entries(KEYS).map(([k, a]) => `${k} script-message iptv-liste ${a}`).join('\n'), 'force')
    this.send('enable-section', SECTION)
    // Sinon un clic dans la liste déplacerait la fenêtre.
    this.send('set_property', 'window-dragging', false)
    this.clock = setInterval(() => this.draw(), 30_000)
  }

  setLists(lists, index) {
    this.lists = lists
    this.show(index)
  }

  close() {
    if (!this.opened) return
    this.opened = false
    clearInterval(this.clock)
    clearTimeout(this.waiting)
    this.send('disable-section', SECTION)
    this.send('set_property', 'window-dragging', true)
    this.send('osd-overlay', ID, 'none', '')
  }

  /** Affiche une liste, placée sur la chaîne en cours si elle s'y trouve. */
  show(index) {
    this.listIndex = (index + this.lists.length) % this.lists.length
    this.selected = Math.max(0, this.list.items.findIndex(i => i.key === this.playingKey))
    this.top = this.clampTop(this.selected - Math.floor(ROWS / 2))
    this.draw()
  }

  clampTop(top) { return clamp(top, 0, Math.max(0, this.list.items.length - ROWS)) }

  select(index) {
    this.selected = clamp(index, 0, this.list.items.length - 1)
    this.top = this.clampTop(clamp(this.top, this.selected - ROWS + 1, this.selected))
    this.draw()
  }

  /** La chaîne a changé, depuis la liste ou autrement. */
  playing(key) {
    this.playingKey = key
    if (this.opened) this.draw()
  }

  resize({ w, h }) {
    if (!w || !h) return
    this.width = H * w / h
    this.scale = H / h
    if (this.opened) this.draw()
  }

  /** Ligne sous la souris, -1 s'il n'y en a pas. */
  rowAt({ x, y }) {
    const row = Math.floor((y - HEAD) / ROW)
    return x >= this.left && row >= 0 && row < ROWS && this.top + row < this.list.items.length ? this.top + row : -1
  }

  move({ x, y }) {
    const moved = x !== this.rawX || y !== this.rawY
    Object.assign(this, { rawX: x, rawY: y, mouse: { x: x * this.scale, y: y * this.scale } })
    if (!this.opened || !moved) return
    const row = this.rowAt(this.mouse)
    if (row >= 0 && row !== this.selected) this.select(row)
  }

  scroll(rows) {
    this.top = this.clampTop(this.top + rows)
    const row = this.rowAt(this.mouse)
    this.selected = row >= 0 ? row : clamp(this.selected, this.top, this.top + ROWS - 1)
    this.draw()
  }

  key(action) {
    if (!this.opened) return
    const last = this.list.items.length - 1
    switch (action) {
      // Haut et bas font le tour de la liste.
      case 'up': return this.select(this.selected ? this.selected - 1 : last)
      case 'down': return this.select(this.selected < last ? this.selected + 1 : 0)
      case 'pageup': return this.select(this.selected - ROWS)
      case 'pagedown': return this.select(this.selected + ROWS)
      case 'home': return this.select(0)
      case 'end': return this.select(last)
      case 'left': return this.show(this.listIndex - 1)
      case 'right': return this.show(this.listIndex + 1)
      case 'wheelup': return this.scroll(-3)
      case 'wheeldown': return this.scroll(3)
      case 'enter': return this.pick(this.selected)
      case 'click': return this.click()
      case 'close': return this.close()
    }
  }

  click() {
    const { x, y } = this.mouse
    if (x < this.left) return this.close()
    if (y < HEAD) return this.show(this.listIndex + (x < this.left + this.panelWidth / 2 ? -1 : 1))
    const row = this.rowAt(this.mouse)
    if (row >= 0) this.pick(row)
  }

  /** Choisir la chaîne déjà en cours referme la liste. */
  pick(index) {
    const item = this.list.items[index]
    this.selected = index
    if (item.key === this.playingKey) return this.close()
    this.choose(this.list.items, index)
  }

  /** Demande le programme des chaînes visibles, une fois le défilement terminé. */
  loadProgrammes() {
    clearTimeout(this.waiting)
    this.waiting = setTimeout(() => {
      for (const { id } of this.list.items.slice(this.top, this.top + ROWS)) {
        if (this.programmes.has(id)) continue
        this.programmes.set(id, [])
        this.epg(id).then(list => {
          this.programmes.set(id, list)
          if (this.opened && list.length) this.draw()
        })
      }
    }, 250)
  }

  draw() {
    this.send('osd-overlay', ID, 'ass-events', this.render(Date.now()), Math.round(this.width), H, 2000) // au-dessus de la barre du lecteur
    this.loadProgrammes()
  }

  render(now) {
    const { left, panelWidth: width, list } = this
    const right = left + width
    const out = []
    const n = v => v.toFixed(1)
    const box = (x, y, w, h, color, alpha = '00') => out.push(
      `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${color}&\\1a&H${alpha}&\\p1}m ${n(x)} ${n(y)} l ${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + h)} ${n(x)} ${n(y + h)}`)
    const text = (x, y, size, color, value, { align = 4, bold = 0, from = x, to = right - 16 } = {}) => out.push(
      `{\\an${align}\\pos(${n(x)},${n(y)})\\q2\\clip(${n(from)},0,${n(to)},${H})\\bord0\\shad0\\fnsans-serif\\fs${size}\\b${bold}\\1c&H${color}&}${plain(value)}`)
    // Couleurs au format mpv : bleu, vert, rouge.
    const [WHITE, MUTED, ACCENT] = ['F8F1F3', 'BAAAAE', 'FF8BA9']

    box(left, 0, width, H, '120E10', '18')
    box(left, 0, width, HEAD, '2B2226', '10')
    const middle = left + width / 2
    text(left + 20, HEAD / 2, 30, ACCENT, '‹')
    text(right - 20, HEAD / 2, 30, ACCENT, '›', { align: 6, from: left, to: right })
    text(middle, HEAD / 2 - 9, 23, WHITE, list.title, { align: 5, bold: 1, from: left + 44, to: right - 44 })
    text(middle, HEAD / 2 + 14, 15, MUTED, `${list.items.length} chaîne${list.items.length > 1 ? 's' : ''}`, { align: 5, from: left + 44 })

    list.items.slice(this.top, this.top + ROWS).forEach((item, i) => {
      const y = HEAD + i * ROW
      const playing = item.key === this.playingKey
      if (this.top + i === this.selected) box(left + 6, y + 2, width - 18, ROW - 4, '7A3346')
      if (playing) box(left + 6, y + 2, 5, ROW - 4, ACCENT)
      const programme = this.programmes.get(item.id)?.find(p => p.start <= now && p.end > now)
      text(left + 22, programme ? y + 17 : y + ROW / 2, 21, playing ? ACCENT : WHITE, item.name, { bold: playing ? 1 : 0, to: right - 18 })
      if (!programme) return
      text(left + 22, y + 36, 16, MUTED, programme.title, { to: right - 18 })
      const bar = width - 44
      box(left + 22, y + 48, bar, 3, '554A4D')
      box(left + 22, y + 48, bar * clamp((now - programme.start) / (programme.end - programme.start), 0, 1), 3, ACCENT)
    })

    const total = list.items.length
    if (total > ROWS) {
      const track = ROWS * ROW
      const size = Math.max(30, track * ROWS / total)
      box(right - 7, HEAD + (track - size) * this.top / (total - ROWS), 4, size, '7A6E72')
    }
    text(middle, H - FOOT / 2, 14, MUTED, 'Entrée : regarder   ← → : autre liste   Échap : fermer', { align: 5, from: left })
    return out.join('\n')
  }
}

module.exports = { ChannelPanel, ROWS, HEAD, ROW }
