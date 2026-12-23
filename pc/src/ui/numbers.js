'use strict'
// Numéros que l'utilisateur donne à ses chaînes : liste { number, item } rangée par numéro.

const MAX_NUMBER = 999

/** Donne un numéro à une chaîne, ou le retire si `number` est vide. Un numéro déjà pris change de chaîne. */
function assignNumber(numbers, item, number) {
  const rest = numbers.filter(n => n.item.key !== item.key && n.number !== number)
  return number ? [...rest, { number, item }].sort((a, b) => a.number - b.number) : rest
}

/** Premier numéro libre. */
function freeNumber(numbers) {
  const taken = new Set(numbers.map(n => n.number))
  let number = 1
  while (taken.has(number)) number++
  return number
}

/** Chaînes numérotées dans l'ordre, puis les autres favorites. */
const myChannels = (numbers, favorites) =>
  [...numbers.map(n => n.item), ...favorites.filter(f => f.kind === 'live' && !numbers.some(n => n.item.key === f.key))]

/**
 * Numéro tapé au clavier ou à la télécommande.
 * @param numbers donne la liste des numéros ; @param show affiche { typed, name, missing }, ou rien si c'est fini ;
 * @param go lance (chaînes numérotées, index)
 */
class Dial {
  constructor({ numbers, show, go }) {
    Object.assign(this, { numbers, show, go, typed: '' })
  }

  get index() { return this.numbers().findIndex(n => n.number === Number(this.typed)) }

  type(digit) {
    if (this.typed.length >= 3) this.typed = ''
    if (!this.typed && digit === '0') return // aucun numéro ne commence par 0
    this.typed += digit
    const found = this.numbers()[this.index]
    // « 1 » attend un peu si la chaîne 12 existe.
    const more = this.numbers().some(n => String(n.number).length > this.typed.length && String(n.number).startsWith(this.typed))
    this.say(!found && !more, found)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => (found || more ? this.confirm() : this.cancel()), more ? 1600 : found ? 800 : 4000)
  }

  say(missing, found) { this.show({ typed: this.typed, name: found?.item.name ?? null, missing }) }

  /** Lance tout de suite la chaîne tapée ; faux si rien n'était tapé. */
  confirm() {
    if (!this.typed) return false
    const { index } = this
    clearTimeout(this.timer)
    if (index < 0) {
      this.say(true)
      this.timer = setTimeout(() => this.cancel(), 4000)
      return true
    }
    this.cancel()
    this.go(this.numbers().map(n => n.item), index)
    return true
  }

  /** Oublie ce qui est tapé ; faux s'il n'y avait rien. */
  cancel() {
    clearTimeout(this.timer)
    if (!this.typed) return false
    this.typed = ''
    this.show(null)
    return true
  }
}

/** Chiffre d'une touche, même sur un clavier AZERTY où il faudrait Maj ; null si ce n'en est pas un. */
const digitOf = ({ key, code }) => /^Digit(\d)$/.exec(code ?? '')?.[1] ?? (/^\d$/.test(key) ? key : null)

if (typeof module !== 'undefined') module.exports = { MAX_NUMBER, assignNumber, freeNumber, myChannels, Dial, digitOf }
