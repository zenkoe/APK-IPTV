'use strict'

/** En dessous, on n'a fait que passer sur la chaîne en zappant. */
const STAY = 10_000

/** Chaîne d'avant : celle qu'on regardait avant la chaîne en cours. Y revenir échange les deux. */
class Recall {
  constructor(now = Date.now) {
    this.now = now
    this.clear()
  }

  /** Autre compte : ses chaînes ne sont plus les mêmes. */
  clear() { Object.assign(this, { current: null, before: null, since: 0 }) }

  /** Chaîne ouverte ou rouverte. @param entry la chaîne ; @param queue la liste où on la regarde */
  open(entry, queue) {
    const left = this.current
    const same = left?.entry.key === entry.key
    const back = this.before?.entry.key === entry.key
    this.current = { entry, queue, watched: Boolean((same ? left : back ? this.before : null)?.watched) }
    if (same) return
    if (left) {
      left.watched ||= this.now() - this.since >= STAY
      // De chaîne en chaîne, on garde celle qu'on regardait vraiment, pas les suivantes à peine vues.
      if (!this.before || back || left.watched) this.before = left
    }
    this.since = this.now()
  }
}

module.exports = { Recall }
