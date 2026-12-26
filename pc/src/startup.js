'use strict'
// Ouverture automatique : Windows lance l'app à l'ouverture de la session, si on l'a demandé dans Paramètres.

/** Windows ajoute ce mot quand c'est lui qui ouvre l'app. */
const MARK = '--allumage'
const PATIENCE = 60_000, PAUSE = 3000

/** `app` d'Electron ; ailleurs que sous Windows, le choix est seulement retenu. */
class Startup {
  constructor(app, store, platform = process.platform) { Object.assign(this, { app, store, windows: platform === 'win32' }) }

  /** Lu chez Windows : on peut aussi l'avoir coupé dans le Gestionnaire des tâches. */
  get on() { return this.windows ? this.app.getLoginItemSettings({ args: [MARK] }).executableWillLaunchAtLogin : Boolean(this.store.data.atLogin) }

  set(on) {
    if (this.windows) this.app.setLoginItemSettings({ openAtLogin: Boolean(on), args: [MARK] })
    else this.store.set('atLogin', Boolean(on))
  }
}

/** À l'allumage, le Wi-Fi arrive souvent après l'app : on réessaie pendant une minute, tant que le serveur ne répond pas du tout. */
async function patiently(attempt, { now = () => performance.now(), wait = ms => new Promise(done => setTimeout(done, ms)) } = {}) {
  const end = now() + PATIENCE
  for (;;) {
    try { return await attempt() } catch (e) {
      if (!e.unreachable || now() >= end) throw e
      await wait(PAUSE)
    }
  }
}

module.exports = { MARK, Startup, patiently }
