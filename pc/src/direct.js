'use strict'
// Chaînes en direct : repérer celles qui ont décroché, le lecteur ne s'en rend pas toujours compte.
// Mêmes règles que Direct.kt sur Android.

/** Image arrêtée alors que le son continue. */
const FROZEN = 3_000
/** Avancée du son pendant ce temps, en secondes : moins, c'est l'ordinateur qui est à la peine, relancer n'y changerait rien. */
const HEARD = 2
/** Plus rien ne vient du serveur. */
const SILENT = 5_000
/** Chargement sans fin, même si des données arrivent : réserve la plus longue et de la marge. */
const STUCK = 15_000
/** Image revenue pour de bon : les relances précédentes sont oubliées. */
const HEALTHY = 30_000
/** Relances d'une image figée avant de laisser la chaîne tranquille : c'est peut-être une radio à image fixe. */
const TRIES = 2
const MEMORY = 10 * 60_000

class LiveWatch {
  constructor() { this.open(0) }

  /** Nouvelle chaîne. */
  open(now) { this.tries = 0; this.start(now) }

  /** Nouvelle connexion à la même chaîne. */
  start(now) { Object.assign(this, { image: null, sound: null, data: null, imageAt: now, soundAt: now, dataAt: now, waitingAt: null, smoothAt: now, played: false }) }

  /**
   * À appeler régulièrement avec la position de l'image, celle du son et la fin de ce qui est chargé, en secondes.
   * `silent` : silence du serveur à partir duquel on n'attend plus. Rend ce qui a décroché, 'image' ou 'serveur', ou null.
   */
  tick(now, { image, sound, data, waiting = false, paused = false, silent = SILENT }) {
    const moved = image !== this.image
    if (moved) { this.played ||= this.image !== null; this.image = image; this.imageAt = now; this.heard = sound }
    if (sound !== this.sound) { this.sound = sound; this.soundAt = now }
    if (data !== this.data) { this.data = data; this.dataAt = now }
    if (paused || !this.played) { Object.assign(this, { imageAt: now, soundAt: now, dataAt: now, smoothAt: now, waitingAt: null, heard: sound }); return null }
    if (waiting) {
      this.waitingAt ??= now
      Object.assign(this, { imageAt: now, soundAt: now, smoothAt: now, heard: sound })
      return now - this.dataAt >= silent || now - this.waitingAt >= STUCK ? 'serveur' : null
    }
    this.waitingAt = null
    if (now - this.imageAt >= 1_000) this.smoothAt = now
    if (now - this.smoothAt >= HEALTHY) this.tries = 0
    if (now - this.imageAt < FROZEN) return null
    if (now - this.soundAt >= SILENT) return 'serveur'
    if (this.tries >= TRIES || Math.abs(sound - this.heard) < HEARD) return null
    this.tries++
    return 'image'
  }
}

/** Réserve à constituer avant de (re)partir, en secondes : plus la chaîne a coupé ces dernières minutes, plus elle est grande. */
class Cushion {
  constructor() { this.stalls = new Map() }

  recent(key, now) { return (this.stalls.get(key) ?? []).filter(t => now - t < MEMORY) }

  /** À l'ouverture : partir tout de suite, sauf sur une chaîne qui s'est déjà arrêtée plusieurs fois. `stable` : réglage « image stable » ; `again` : relance d'une chaîne qui marchait, l'image est déjà arrêtée. */
  opening(key, now, stable, again) { return stable && !again ? 5 : stable || this.recent(key, now).length > 1 ? 3 : 0 }

  /** La chaîne vient de s'arrêter pour charger. */
  stalled(key, now, stable) {
    const times = [...this.recent(key, now), now]
    this.stalls.set(key, times)
    return (stable ? [5, 7, 9] : [1, 3, 6])[Math.min(times.length, 3) - 1]
  }
}

module.exports = { LiveWatch, Cushion }
