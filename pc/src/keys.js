'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { digitOf } = require('./ui/numbers')

const NAMES = {
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', PageUp: 'PGUP', PageDown: 'PGDWN', Home: 'HOME', End: 'END',
  Enter: 'ENTER', Escape: 'ESC', Tab: 'TAB', Backspace: 'BS', Delete: 'DEL', Insert: 'INS', ' ': 'SPACE', '#': 'SHARP',
  MediaPlayPause: 'PLAYPAUSE', MediaTrackNext: 'NEXT', MediaTrackPrevious: 'PREV', MediaStop: 'STOP',
}
const LABELS = {
  BS: 'Retour arrière', DEL: 'Suppr', INS: 'Inser', HOME: 'Début', END: 'Fin', SHARP: '#', STOP: 'Arrêt', SPACE: 'Espace',
  UP: 'Flèche haut', DOWN: 'Flèche bas', LEFT: 'Flèche gauche', RIGHT: 'Flèche droite', PGUP: 'Page haut', PGDWN: 'Page bas',
  PLAYPAUSE: 'Lecture / Pause', NEXT: 'Piste suivante', PREV: 'Piste précédente',
}

/** Nom mpv d'une touche reçue par la fenêtre de l'app ; null si elle ne concerne pas le lecteur. */
function mpvKey({ type, key, code, control, alt, meta }) {
  if (type !== 'keyDown' || control || alt || meta) return null
  return digitOf({ key, code }) ?? NAMES[key] ?? (/^F\d+$/.test(key) || [...key].length === 1 ? key : null)
}

/** Nom d'une touche tel qu'on le lit sur un clavier français. */
const keyLabel = name => LABELS[name] ?? name.toUpperCase()

/** Nom de la même touche dans une page (`KeyboardEvent.key`). */
const pageKey = name => Object.keys(NAMES).find(k => NAMES[k] === name) ?? name

/** Touches choisies dans les paramètres ; vide : aucune. Qui avait déjà pris Début pour la chaîne d'avant la garde. */
const chosenKeys = ({ recall = 'BS', home = recall === 'HOME' ? '' : 'HOME' }) => ({ recall, home })

/** Majuscule et minuscule : une lettre marche aussi avec Verr. Maj. */
const cases = name => ([...name].length === 1 ? [...new Set([name.toLowerCase(), name.toUpperCase()])] : [name])

let used
/** Vrai si le lecteur se sert déjà de cette touche. */
function isTaken(name) {
  used ??= new Set(fs.readFileSync(path.join(__dirname, 'input.conf'), 'utf8').split(/\r?\n/).map(l => l.split(/\s/)[0]))
  return cases(name).some(n => used.has(n))
}

module.exports = { mpvKey, keyLabel, pageKey, chosenKeys, cases, isTaken }
