'use strict'
const { digitOf } = require('./ui/numbers')

const NAMES = {
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', PageUp: 'PGUP', PageDown: 'PGDWN', Home: 'HOME', End: 'END',
  Enter: 'ENTER', Escape: 'ESC', Tab: 'TAB', Backspace: 'BS', Delete: 'DEL', Insert: 'INS', ' ': 'SPACE', '#': 'SHARP',
  MediaPlayPause: 'PLAYPAUSE', MediaTrackNext: 'NEXT', MediaTrackPrevious: 'PREV', MediaStop: 'STOP',
}

/** Nom mpv d'une touche reçue par la fenêtre de l'app ; null si elle ne concerne pas le lecteur. */
function mpvKey({ type, key, code, control, alt, meta }) {
  if (type !== 'keyDown' || control || alt || meta) return null
  return digitOf({ key, code }) ?? NAMES[key] ?? (/^F\d+$/.test(key) || [...key].length === 1 ? key : null)
}

module.exports = { mpvKey }
