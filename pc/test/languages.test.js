'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { NO_SUBTITLES, codeOf, isFrench, pickAudio, pickSubtitles, markOf, sameTrack } = require('../src/languages')

const t = (lang, title, more) => ({ lang, title, ...more })
const at = (tracks, pick, ...args) => tracks.indexOf(pick(tracks, ...args))

test('audio : le français, et la bonne piste française', () => {
  assert.equal(at([t('en'), t('fr')], pickAudio, null), 1)
  assert.equal(at([t('eng'), t('fre')], pickAudio, null), 1)
  assert.equal(at([t('und', 'VO'), t(undefined, 'VFF 5.1')], pickAudio, null), 1)
  assert.equal(at([t('en'), t('es')], pickAudio, null), -1)
  assert.equal(at([t(), t('und', ' ')], pickAudio, null), -1)
  assert.equal(at([t('fr', 'Français AD'), t('fr', 'Français')], pickAudio, null), 1)
  assert.equal(at([t('fr', '', { 'visual-impaired': true }), t('fr')], pickAudio, null), 1)
  assert.equal(at([t('en'), t('fr', 'VFQ'), t('fr', 'VFF')], pickAudio, null), 2)
  assert.equal(at([t('en'), t('fr-CA')], pickAudio, null), 1)
  assert.equal(isFrench(t('en', 'fr sub')), false)
  assert.equal(codeOf(t('eng')), 'en')
})

test('audio : la langue demandée vaut pour l\'épisode suivant', () => {
  assert.equal(at([t('fr'), t('eng')], pickAudio, 'en'), 1)
  assert.equal(at([t('fr'), t('es')], pickAudio, 'en'), 0)
})

test('sous-titres', () => {
  const texts = [t('en'), t('fr', 'Forcés', { forced: true }), t('fr', 'SDH'), t('fr')]
  assert.equal(at(texts, pickSubtitles, undefined, true), 3)
  assert.equal(at(texts, pickSubtitles, undefined, false), 1)
  assert.equal(at([t('en'), t('fr')], pickSubtitles, undefined, false), -1)
  assert.equal(at([t('en')], pickSubtitles, undefined, true), -1)
  assert.equal(at([t('fr', 'Complets'), t('fr', 'Forcé')], pickSubtitles, undefined, false), 1)
  assert.equal(at(texts, pickSubtitles, NO_SUBTITLES, true), -1)
  assert.equal(at(texts, pickSubtitles, 'en', false), 0)
  assert.equal(at(texts, pickSubtitles, 'fr', false), 3)
  assert.equal(at(texts, pickSubtitles, 'es', true), 3)
  assert.equal(at([t(undefined, 'Français')], pickSubtitles, 'fr', false), 0)
})

test('série : la même piste se retrouve dans les autres épisodes', () => {
  const file = (...list) => list.map(([lang, title, more], i) => ({ type: 'audio', id: i + 1, lang, title, ...more }))
  const again = (tracks, index, other) => other.indexOf(sameTrack(other, markOf(tracks[index], tracks)))
  const two = file(['fr', 'VFF'], ['fr', 'VFQ'], ['en', 'VO'])
  assert.equal(again(two, 1, two), 1) // la version québécoise, demandée exprès
  assert.equal(again(two, 2, file(['eng', 'Anglais 5.1'], ['fre', 'VFF'])), 0) // même langue, autre nom
  assert.equal(again(two, 2, file(['fr', 'VFF'])), -1)
  const forced = file(['fr', 'Forcés', { forced: true }], ['fr', 'Complets'])
  assert.equal(again(forced, 0, file(['fr', 'Complets'], ['fr', 'Forced'])), 1)
  assert.equal(again(forced, 1, file(['fr', undefined, { forced: true }], ['fr'])), 1)
  const mute = file([undefined, undefined], [undefined, undefined])
  assert.equal(again(mute, 1, mute), 1) // rien d'écrit : c'est la deuxième
  assert.equal(again(mute, 1, file(['fr'], ['en'])), -1)
  assert.equal(sameTrack(two, undefined), undefined)
})
