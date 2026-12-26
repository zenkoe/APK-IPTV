'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { MARK, Startup, patiently } = require('../src/startup')

test('ouverture automatique : le choix est confié à Windows', () => {
  let asked, active = true
  const app = { setLoginItemSettings: s => { asked = s }, getLoginItemSettings: () => ({ openAtLogin: true, executableWillLaunchAtLogin: active }) }
  const startup = new Startup(app, null, 'win32')
  startup.set(true)
  assert.deepEqual(asked, { openAtLogin: true, args: [MARK] })
  assert.equal(startup.on, true)
  active = false // coupée dans le Gestionnaire des tâches
  assert.equal(startup.on, false)
  startup.set(false)
  assert.equal(asked.openAtLogin, false)
})

test('à l\'allumage, on attend le réseau une minute, mais pas un compte refusé', async () => {
  let time = 0, tries = 0
  const clock = { now: () => time, wait: async ms => { time += ms } }
  const away = Object.assign(new Error('Serveur introuvable'), { unreachable: true })
  assert.equal(await patiently(async () => { if (++tries < 4) throw away; return 'connecté' }, clock), 'connecté')
  assert.equal(time, 9000)
  await assert.rejects(patiently(async () => { throw away }, clock), /introuvable/)
  assert.equal(time, 69_000)
  tries = 0
  await assert.rejects(patiently(async () => { tries++; throw new Error('Mot de passe refusé') }, clock), /refusé/)
  assert.equal(tries, 1)
})
