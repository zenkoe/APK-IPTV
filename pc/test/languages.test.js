'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { NO_SUBTITLES, codeOf, isFrench, pickAudio, pickSubtitles } = require('../src/languages')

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
