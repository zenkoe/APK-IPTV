'use strict'
// Infos de la chaîne, pour le petit panneau du lecteur : qualité, débit, coupures, et d'où vient le souci.
// Mêmes règles que Health.kt sur Android.

/** Une coupure compte encore dans l'état de la chaîne pendant ce temps. */
const RECENT = 60_000
/** Deux arrêts si proches n'en font qu'un : la relance suit le blocage. */
const SAME = 10_000
/** Une chaîne encore fermée après ce temps a un souci : « image stable » prend déjà plusieurs secondes. */
const SLOW_START = 10_000
/** Entre deux vérifications d'Internet, tant que le souci dure. */
const CHECK = 15_000
/** Réponse d'un site connu, en millisecondes : au-delà, c'est la connexion qui est lente. */
const SLOW = 1_500
/** Le débit arrive par à-coups : moyenne sur ce temps. */
const WINDOW = 10_000
/** Images sautées sur ce même temps : au-delà, l'appareil n'arrive pas à suivre. */
const SKIPPED = 40

// « Sans doute » : un site répond peut-être bien juste après une faiblesse du Wi-Fi.
const NOW = { coupé: 'Internet ne répond pas : souci chez vous', lent: 'Internet est lent : souci chez vous', bon: 'Internet marche : sans doute le serveur' }
const AFTER = { coupé: "C'est reparti : Internet avait coupé chez vous", lent: "C'est reparti, mais Internet est lent chez vous", bon: "C'est reparti : c'était sans doute le serveur" }

const quality = (w, h) => (w >= 3000 || h >= 2000 ? '4K' : w >= 1800 || h >= 1000 ? 'Full HD' : w >= 1200 || h >= 700 ? 'HD' : 'SD')
const speed = bits => (bits >= 1e6 ? `${(bits / 1e6).toFixed(1).replace('.', ',')} Mbit/s` : `${Math.round(bits / 1000)} kbit/s`)
const ago = ms => (ms < 60_000 ? `il y a ${Math.max(1, Math.round(ms / 1000))} s` : `il y a ${Math.round(ms / 60_000)} min`)

class Health {
  constructor() { this.open(0) }

  /** Nouvelle chaîne. */
  open(now) { Object.assign(this, { openedAt: now, cuts: 0, last: null, samples: [], skips: null, net: null, askedAt: -Infinity, code: null, started: false, running: false }) }

  /** L'image ou le son se sont arrêtés, ou la chaîne a été relancée. Plusieurs essais de suite ne font qu'une coupure. */
  cut(now) {
    if (!this.started) return
    if (this.last === null || (this.running && now - this.last > SAME)) {
      this.cuts++
      Object.assign(this, { net: null, code: null, askedAt: -Infinity })
    }
    this.last = now
    this.running = false
  }

  /** Le serveur a répondu par une erreur : inutile de chercher ailleurs. La première compte : l'autre format, essayé ensuite, peut ne pas exister. */
  refused(code) { this.code ??= code }

  /** @param bytes octets reçus par seconde ; @param skipped images sautées depuis l'ouverture du flux ; @param waiting la chaîne charge ou a échoué */
  sample(now, { bytes, skipped, waiting = false }) {
    if (!waiting) this.started = this.running = true
    const lost = this.skips === null || skipped < this.skips ? 0 : skipped - this.skips // une relance repart de zéro
    this.skips = skipped
    this.samples = [...this.samples.filter(s => now - s.now < WINDOW), { now, bytes, lost }]
  }

  /** Un souci en ce moment, ou il y a peu. `waiting` : la chaîne charge ou a échoué. */
  troubled(now, waiting) { return (this.last !== null && now - this.last < RECENT) || (waiting && now - this.openedAt > SLOW_START) }

  /** Faut-il vérifier Internet maintenant ? Le résultat va dans answered(). Une fois la chaîne repartie, ce qu'on savait suffit. */
  asks(now, waiting) {
    if (this.code || !this.troubled(now, waiting) || (!waiting && this.net) || now - this.askedAt < CHECK) return false
    this.askedAt = now
    return true
  }

  /** @param ms temps de réponse d'un site connu, null s'il n'a pas répondu */
  answered(ms, now) {
    // La chaîne arrive : ce n'est pas Internet qui est coupé, seulement ce site.
    if (ms === null && this.samples.some(s => now - s.now < 4_000 && s.bytes > 0)) return
    this.net = ms === null ? 'coupé' : ms > SLOW ? 'lent' : 'bon'
  }

  /** Ce qui se passe : [texte, vrai si tout va bien]. */
  verdict(now, waiting) {
    if (this.code && waiting) return [`Le serveur refuse la chaîne (erreur ${this.code})`, false]
    if (this.troubled(now, waiting)) {
      if (this.code) return [`C'est reparti : le serveur l'avait refusée (erreur ${this.code})`, false]
      return [(waiting ? NOW : AFTER)[this.net] ?? (waiting ? "Vérification d'Internet…" : "C'est reparti"), false]
    }
    if (waiting) return ['Ouverture…', true]
    if (this.samples.reduce((sum, s) => sum + s.lost, 0) > SKIPPED) return ['Cet appareil peine avec cette qualité', false]
    return ['Tout va bien', true]
  }

  /** Lignes du panneau : [nom, valeur]. La dernière dit l'état. */
  lines(now, { width, height, fps, ready, waiting }) {
    const bits = this.samples.reduce((sum, s) => sum + s.bytes, 0) / Math.max(1, this.samples.length) * 8
    return [
      ['Qualité', width ? [quality(width, height), `${width}×${height}`, fps > 0 && `${Math.round(fps)} images/s`].filter(Boolean).join(' · ') : '…'],
      ['Débit reçu', bits > 0 ? speed(bits) : '…'],
      ['Avance', `${Math.max(0, Math.floor(ready ?? 0))} s`],
      ['Coupures', this.cuts ? `${this.cuts}, la dernière ${ago(now - this.last)}` : 'aucune'],
      ['État', ...this.verdict(now, waiting)],
    ]
  }
}

module.exports = { Health }
