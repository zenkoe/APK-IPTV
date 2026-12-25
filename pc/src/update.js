'use strict'
// Mises à jour : la nouvelle version est téléchargée en arrière-plan, puis installée quand l'utilisateur le demande.
const { autoUpdater } = require('electron-updater')

const EVERY = 3600_000
const SETTLE = 15_000 // le temps d'ouvrir l'app, et la dernière chaîne si elle se relance toute seule
const REMIND = 24 * 3600_000 // une version toujours pas installée est rappelée le lendemain

class Updates {
  /**
   * [notify] reçoit l'état : null, { step: 'loading' | 'ready', version } ou { step: 'loading', percent },
   * puis vrai s'il faut l'annoncer : une version prête, 15 secondes au moins après l'ouverture de l'app.
   */
  constructor(notify, updater = autoUpdater) {
    this.state = null
    this.updater = updater
    updater.logger = null
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = false
    // Une version publiée n'est pas gardée à côté de la suivante : rien à comparer.
    updater.disableDifferentialDownload = true
    if (process.env.IPTV_UPDATE_URL) updater.setFeedURL({ provider: 'generic', url: process.env.IPTV_UPDATE_URL })
    const set = this.set = state => { this.state = state; this.toldAt = Date.now(); notify(state, this.settled && state?.step === 'ready') }
    this.settled = false
    // Chaque recherche retrouve la version déjà prête : on ne l'annonce pas à nouveau.
    const known = i => this.state?.step === 'ready' && this.state.version === i.version
    updater.on('update-available', i => { if (!known(i)) set({ step: 'loading', version: i.version, percent: 0 }) })
    updater.on('download-progress', p => {
      const percent = Math.floor(p.percent)
      if (this.state?.step === 'loading' && percent !== this.state.percent) set({ ...this.state, percent })
    })
    updater.on('update-downloaded', i => { if (!known(i)) set({ step: 'ready', version: i.version }) })
    updater.on('error', e => {
      console.error('mise à jour', e.message)
      if (this.state?.step === 'loading') set(null)
    })
  }

  /** Cherche tout de suite, puis toutes les heures. */
  watch() {
    const check = async () => {
      await this.check().catch(() => {}) // hors connexion : on réessaiera
      if (this.state?.step === 'ready' && Date.now() - this.toldAt >= REMIND) this.set(this.state)
    }
    check()
    setTimeout(() => { this.settled = true; if (this.state?.step === 'ready') this.set(this.state) }, SETTLE).unref?.()
    setInterval(check, EVERY).unref?.()
  }

  /** Rend l'état après vérification ; null si l'app est à jour. */
  async check() {
    if (this.state?.step === 'loading') return this.state
    const found = await this.updater.checkForUpdates()
    found?.downloadPromise?.catch(() => {}) // déjà signalé par l'événement « error »
    return this.state
  }

  install() {
    if (this.state?.step === 'ready') this.updater.quitAndInstall(true, true)
  }
}

module.exports = { Updates }
