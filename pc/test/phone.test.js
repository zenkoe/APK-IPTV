'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { PhoneKeyboard, localAddress } = require('../src/phone')

test('adresse du PC sur le réseau de la maison', () => {
  const card = (address, more) => [{ address, family: 'IPv4', internal: false, ...more }]
  assert.equal(localAddress({ 'vEthernet (WSL)': card('172.20.1.1'), 'VPN': card('10.8.0.2'), Ethernet: card('10.0.0.4'), 'Wi-Fi': card('192.168.1.20') }), '192.168.1.20')
  assert.equal(localAddress({ lo: card('127.0.0.1', { internal: true }), Internet: card('81.2.3.4') }), null)
})

test('la recherche tapée sur le téléphone arrive dans l\'app', async t => {
  const heard = []
  const phone = new PhoneKeyboard({ address: '127.0.0.1', value: '<dune>', onText: (text, done) => heard.push([text, done]) })
  t.after(() => phone.close())
  const url = await phone.open()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[a-z2-9]{6}$/)
  const first = await fetch(url)
  assert.match(first.headers.get('content-security-policy'), /default-src 'none'/)
  assert.ok((await first.text()).includes('value="&#60;dune&#62;"'))
  const send = body => fetch(url, { method: 'POST', body: new URLSearchParams(body) }).then(r => r.status)
  assert.equal(await send({ texte: 'Astérix & Obélix', valider: '' }), 200)
  assert.equal(await send({ texte: 'x'.repeat(300), valider: '1' }), 200)
  assert.deepEqual(heard, [['Astérix & Obélix', false], ['x'.repeat(100), true]])
  assert.equal((await fetch(new URL('/', url))).status, 404)
  assert.equal((await fetch(url, { method: 'PUT' })).status, 400)
  await assert.rejects(fetch(url, { method: 'POST', body: 'a'.repeat(9000) }))
  assert.equal(heard.length, 2)
})
