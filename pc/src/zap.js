'use strict'

const SECONDS = 10
/** Au-delà, l'émission est commencée depuis trop longtemps pour changer de chaîne sans prévenir : l'app vient de s'ouvrir. */
const LATE = 120_000

/** Zap automatique : un compte à rebours avant d'ouvrir la chaîne d'une émission, le temps de dire non. */
class Zap {
  /** @param tell reçoit { reminder, left } à chaque seconde, puis null ; @param open ouvre la chaîne du rappel */
  constructor({ tell, open }) {
    Object.assign(this, { tell, open, now: null, timer: null })
  }

  /** Vrai s'il faut zapper pour ce rappel, et pas seulement l'annoncer. */
  static wanted = ({ auto, start }, now) => Boolean(auto) && now - start < LATE

  start(reminder) {
    this.end(false)
    let left = SECONDS
    this.now = reminder
    this.tell({ reminder, left })
    this.timer = setInterval(() => (--left > 0 ? this.tell({ reminder, left }) : this.end(true)), 1000)
  }

  /** @param open tout de suite ; sinon on reste où l'on est */
  end(open) {
    if (!this.now) return
    const reminder = this.now
    clearInterval(this.timer)
    this.now = null
    this.tell(null)
    if (open) this.open(reminder)
  }
}

module.exports = { Zap }
