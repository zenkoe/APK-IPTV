'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { WebContentsView, session, shell } = require('electron')

const PAGE = path.join(__dirname, 'trailer.html') // la même que sur Android
/** YouTube demande quelle application affiche son lecteur. */
const ORIGIN = 'https://com.iptvplayer.app/'
const isYouTube = url => /^https:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)\//.test(url)
const watch = id => shell.openExternal(`https://www.youtube.com/watch?v=${id}`)

/** Bande-annonce par-dessus l'app, dans le lecteur de YouTube. */
class Trailer {
  constructor(window) {
    this.window = window
    window.on('resize', () => this.place())
  }

  get opened() { return Boolean(this.view) }

  open(id, title) {
    if (!/^[\w-]{11}$/.test(id)) return
    this.close()
    // Session à part, oubliée quand on quitte : YouTube ne touche à rien de l'app.
    const view = new WebContentsView({ webPreferences: { session: session.fromPartition('trailer'), sandbox: true, contextIsolation: true, spellcheck: false } })
    this.view = view
    this.wasFull = this.window.isFullScreen()
    const { webContents: page } = view
    const act = (e, url) => {
      if (url === 'iptv-zko:close') this.close()
      else if (url === 'iptv-zko:full') this.full()
      else if (url === 'iptv-zko:youtube') { watch(id); this.close() }
      else if (isYouTube(url)) shell.openExternal(url)
      e?.preventDefault()
    }
    page.on('will-navigate', e => act(e, e.url))
    page.setWindowOpenHandler(({ url }) => { act(null, url); return { action: 'deny' } })
    page.session.setPermissionRequestHandler((_page, _permission, answer) => answer(false))
    page.on('before-input-event', (e, { type, key, control, alt, meta }) => {
      if (type !== 'keyDown' || control || alt || meta) return
      if (key === 'Escape') { e.preventDefault(); if (this.window.isFullScreen() && !this.wasFull) this.full(); else this.close() }
      if (key.toLowerCase() === 'f' || key === 'F11') { e.preventDefault(); this.full() }
    })
    const data = JSON.stringify({ id, title, bar: true, full: true }).replace(/</g, '\\u003c')
    const html = fs.readFileSync(PAGE, 'utf8').replace('/*DATA*/null', () => data)
    this.window.contentView.addChildView(view)
    this.place()
    page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, { baseURLForDataURL: ORIGIN }).catch(() => {})
    page.focus()
  }

  place() {
    if (!this.opened) return
    const [width, height] = this.window.getContentSize()
    this.view.setBounds({ x: 0, y: 0, width, height })
  }

  full() {
    const on = !this.window.isFullScreen()
    this.window.setFullScreen(on)
    this.view?.webContents.executeJavaScript(`document.documentElement.className = '${on ? 'full' : ''}'`).catch(() => {})
  }

  close() {
    const { view, window } = this
    if (!view) return
    this.view = null
    if (window.isDestroyed()) return
    if (window.isFullScreen() && !this.wasFull) window.setFullScreen(false)
    window.contentView.removeChildView(view)
    view.webContents.close()
    window.webContents.focus()
  }
}

module.exports = { Trailer }
