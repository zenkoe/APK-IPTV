'use strict'
// Mises à jour : la nouvelle version est téléchargée en arrière-plan, puis installée quand on redémarre ou qu'on quitte l'app.
const { autoUpdater } = require('electron-updater')

const EVERY = 6 * 3600_000

class Updates {
  /** [notify] reçoit l'état : null, { step: 'loading' | 'ready', version } ou { step: 'loading', percent }. */
  constructor(notify, updater = autoUpdater) {
    this.state = null
    this.updater = updater
    updater.logger = null
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = true
    // Une version publiée n'est pas gardée à côté de la suivante : rien à comparer.
    updater.disableDifferentialDownload = true
    if (process.env.IPTV_UPDATE_URL) updater.setFeedURL({ provider: 'generic', url: process.env.IPTV_UPDATE_URL })
    const set = state => { this.state = state; notify(state) }
    updater.on('update-available', i => set({ step: 'loading', version: i.version, percent: 0 }))
    updater.on('download-progress', p => {
      const percent = Math.floor(p.percent)
      if (this.state?.step === 'loading' && percent !== this.state.percent) set({ ...this.state, percent })
    })
    updater.on('update-downloaded', i => set({ step: 'ready', version: i.version }))
    updater.on('error', e => {
      console.error('mise à jour', e.message)
      if (this.state?.step === 'loading') set(null)
    })
  }

  watch() {
    const check = () => this.check().catch(() => {}) // hors connexion : on réessaiera
    check()
    setInterval(check, EVERY).unref?.()
  }

  /** Rend l'état après vérification ; null si l'app est à jour. */
  async check() {
    if (this.state) return this.state
    const found = await this.updater.checkForUpdates()
    found?.downloadPromise?.catch(() => {}) // déjà signalé par l'événement « error »
    return this.state
  }

  install() {
    if (this.state?.step === 'ready') this.updater.quitAndInstall(true, true)
  }
}

module.exports = { Updates }
