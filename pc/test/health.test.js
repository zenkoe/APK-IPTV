'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Health } = require('../src/health')

const S = 1000
const view = { width: 1920, height: 1080, fps: 50, ready: 8.4, waiting: false }

test('infos : une chaîne saine', () => {
  const health = new Health()
  health.open(0)
  assert.deepEqual(health.lines(2 * S, { waiting: true }), [['Qualité', '…'], ['Débit reçu', '…'], ['Avance', '0 s'], ['Coupures', 'aucune'], ['État', 'Ouverture…', true]])
  for (const s of [3, 4, 5]) health.sample(s * S, { bytes: s % 2 ? 1e6 : 0, skipped: 0 })
  assert.deepEqual(health.lines(6 * S, view), [
    ['Qualité', 'Full HD · 1920×1080 · 50 images/s'], ['Débit reçu', '5,3 Mbit/s'], ['Avance', '8 s'], ['Coupures', 'aucune'], ['État', 'Tout va bien', true]])
  assert.equal(health.asks(6 * S, false), false)
  const name = (width, height) => health.lines(6 * S, { ...view, width, height })[0][1].split(' · ')[0]
  assert.deepEqual([name(3840, 1600), name(1920, 800), name(1280, 720), name(720, 576)], ['4K', 'Full HD', 'HD', 'SD'])
})

test('infos : une coupure, puis d\'où vient le souci', () => {
  const health = new Health()
  health.open(0)
  health.cut(20 * S); health.cut(25 * S) // le blocage puis la relance : une seule coupure
  const said = s => health.lines(s * S, view).slice(3).map(l => l[1])
  assert.equal(health.asks(25 * S, false), true)
  assert.equal(health.asks(30 * S, false), false)
  assert.deepEqual(said(30), ['1, la dernière il y a 5 s', "Vérification d'Internet…"])
  health.answered(120)
  assert.deepEqual(said(31), ['1, la dernière il y a 6 s', "C'est reparti : c'était sans doute le serveur"])
  assert.equal(health.asks(41 * S, false), true)
  health.answered(null)
  assert.equal(said(42)[1], "C'est reparti : Internet avait coupé chez vous")
  assert.equal(health.verdict(42 * S, true)[0], 'Internet ne répond pas : souci chez vous')
  health.answered(3000)
  assert.equal(health.verdict(43 * S, true)[0], 'Internet est lent : souci chez vous')
  health.cut(60 * S)
  assert.equal(said(61)[0], '2, la dernière il y a 1 s')
  assert.deepEqual(said(180), ['2, la dernière il y a 2 min', 'Tout va bien'])
  health.open(200 * S)
  assert.deepEqual(said(201), ['aucune', 'Tout va bien'])
})

test('infos : une chaîne qui ne s\'ouvre pas, et un appareil trop lent', () => {
  const health = new Health()
  health.open(0)
  assert.equal(health.asks(9 * S, true), false)
  assert.equal(health.asks(11 * S, true), true)
  health.open(0)
  for (let s = 1; s <= 12; s++) health.sample(s * S, { bytes: 1, skipped: s * 6 })
  assert.equal(health.verdict(12 * S, false)[0], 'Cet appareil peine avec cette qualité')
  health.sample(13 * S, { bytes: 1, skipped: 0 }) // flux rouvert : le compte repart de zéro
  assert.ok(health.samples.at(-1).lost === 0)
})
