'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { Controls, trackName, time } = require('../src/controls')
const { mpvKey } = require('../src/keys')

function setup(state) {
  const acts = [], sent = []
  const c = new Controls({ send: (...a) => sent.push(a), act: (...a) => acts.push(a) })
  c.resize({ w: 1920, h: 1080 })
  c.set({ title: 'Film', time: 60, duration: 1000, loading: false, ...state })
  c.wake()
  const to = (x, y) => c.move({ x: x * 1.5, y: y * 1.5, hover: true })
  const on = id => { const a = c.areas().find(b => b.id === id); assert.ok(a, id); to(a.x + a.w / 2, a.y + a.h / 2) }
  return { c, acts, sent, to, on, click: id => { on(id); c.press('p') } }
}

test('les boutons font leur travail et ne se recouvrent pas', () => {
  const tracks = [{ id: 1, type: 'audio', lang: 'fre', selected: true }, { id: 2, type: 'audio', lang: 'eng' }, { id: 1, type: 'sub', lang: 'fr' }]
  const { c, acts, click } = setup({ prev: true, next: true, tracks })
  for (const id of ['retour', 'prev', 'reculer', 'pause', 'avancer', 'next', 'muet', 'mini', 'plein']) click(id)
  assert.deepEqual(acts.map(a => a[0]), ['retour', 'prev', 'reculer', 'pause', 'avancer', 'next', 'muet', 'mini', 'plein'])
  const row = c.areas().filter(a => a.id !== 'retour' && a.id !== 'barre').sort((a, b) => a.x - b.x)
  row.reduce((a, b) => { assert.ok(a.x + a.w <= b.x, `${a.id} et ${b.id}`); return b })
  click('audio')
  click('piste:2')
  assert.deepEqual(acts.at(-1), ['audio', '2'])
  click('sub')
  click('piste:no')
  assert.deepEqual(acts.at(-1), ['sub', 'no'])
  assert.equal(c.menu, null)
  c.reset()
})

test('mini-fenêtre : grands boutons, dans l\'image, et double-clic pour agrandir', () => {
  for (const state of [{ live: true, prev: true, next: true }, {}, { failed: 'Lecture impossible : flux interrompu.' }]) {
    const { c, acts } = setup(state)
    c.set({ mini: true })
    c.resize({ w: 480, h: 270 })
    c.wake()
    const all = c.areas()
    for (const a of all) assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 480 && a.y + a.h <= 270, a.id)
    all.forEach((a, i) => all.slice(i + 1).forEach(b => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} et ${b.id}`)))
    for (const id of ['mini', 'retour']) { const a = all.find(b => b.id === id); c.move({ x: a.x + 20, y: a.y + 20, hover: true }); c.press('p') }
    assert.deepEqual(acts.map(a => a[0]), ['mini', 'retour'])
    c.move({ x: 100, y: 80, hover: true })
    c.doubleClick()
    assert.equal(acts.at(-1)[0], 'mini')
    c.set({ mini: false })
    assert.ok(c.areas().some(a => a.id === (state.failed ? 'retry' : 'plein')))
    c.reset()
  }
})

test('la barre se glisse et ne saute qu’au relâchement', () => {
  const { c, acts, on, to } = setup()
  on('barre')
  c.press('d')
  to(1280, 300) // hors de la barre, au-delà de sa fin
  assert.deepEqual(acts, [])
  c.press('u')
  assert.deepEqual(acts, [['aller', 1000]])
  c.reset()
})

test('clic sur la vidéo : pause ; double-clic : plein écran seulement', async () => {
  const { c, acts, to } = setup()
  to(640, 300)
  c.press('p')
  await new Promise(r => setTimeout(r, 320))
  assert.deepEqual(acts, [['pause']])
  c.press('p'); c.press('d'); c.doubleClick(); c.press('u')
  await new Promise(r => setTimeout(r, 320))
  assert.deepEqual(acts, [['pause'], ['plein']])
  c.reset()
})

test('commandes cachées : un clic ne touche aucun bouton', () => {
  const { c, acts, on } = setup({ live: true })
  on('pause')
  c.hide()
  c.press('p')
  assert.deepEqual(acts, [])
  c.reset()
})

test('noms des pistes, durées et touches', () => {
  assert.equal(trackName({ lang: 'fre' }, 0), 'Français')
  assert.equal(trackName({ lang: 'eng', title: 'Commentaire' }, 1), 'Anglais · Commentaire')
  assert.equal(trackName({}, 2), 'Piste 3')
  assert.equal(time(2476), '41:16')
  assert.equal(time(3725), '1:02:05')
  assert.equal(mpvKey({ type: 'keyDown', key: 'ArrowUp' }), 'UP')
  assert.equal(mpvKey({ type: 'keyDown', key: 'é' }), 'é')
  assert.equal(mpvKey({ type: 'keyDown', key: 'Shift' }), null)
  assert.equal(mpvKey({ type: 'keyUp', key: 'f' }), null)
})

test('un film dit à quelle heure il se termine, un direct non', () => {
  const now = new Date(2026, 0, 5, 20, 30).getTime()
  const { c } = setup({ time: 600, duration: 7800 })
  const ends = () => /Se termine à (\d\d:\d\d)/.exec(c.render(now))?.[1]
  assert.equal(ends(), '22:30')
  c.set({ time: 3000 })
  assert.equal(ends(), '21:50')
  const tracks = [{ id: 1, type: 'audio' }, { id: 2, type: 'audio' }, { id: 1, type: 'sub' }]
  c.set({ tracks })
  assert.equal(ends(), '21:50')
  c.resize({ w: 700, h: 720 }) // petite fenêtre : les boutons d'abord
  assert.equal(ends(), undefined)
  c.set({ live: true, duration: 0 })
  c.resize({ w: 1920, h: 1080 })
  assert.equal(ends(), undefined)
  c.reset()
})

test('en direct : l\'émission en cours, ses heures et la suivante, sans rien si le guide est vide', () => {
  const start = new Date(2026, 0, 5, 20, 50).getTime(), end = start + 6_000_000
  const { c } = setup({ live: true, duration: 0, title: 'TF1', programme: { title: 'Le film du soir', start, end }, after: { title: 'Le journal', start: end, end: end + 1 } })
  const text = () => c.render(start + 3_000_000).split('\n').map(l => l.replace(/\{[^}]*\}/g, ''))
  for (const wanted of ['TF1', 'Le film du soir', '20:50', '22:30', 'Ensuite à 22:30 : Le journal']) assert.ok(text().includes(wanted), wanted)
  c.set({ programme: { title: 'Un titre vraiment très long '.repeat(6), start, end } })
  assert.ok(text().some(l => /^Un titre.*…$/.test(l)))
  c.resize({ w: 700, h: 720 })
  assert.ok(!text().some(l => l.startsWith('Ensuite'))) // petite fenêtre : l'essentiel
  c.set({ programme: null, after: null })
  assert.ok(!text().some(l => /\d\d:\d\d|Un titre/.test(l)))
  c.reset()
})

test('versions d\'un film : dans le lecteur, et quand la lecture échoue', () => {
  const versions = [{ id: 'movie:1', name: 'VF Full HD', on: true }, { id: 'movie:2', name: 'VF 4K' }]
  const tracks = [{ id: 1, type: 'audio', lang: 'fre', selected: true }, { id: 2, type: 'audio', lang: 'eng' }, { id: 1, type: 'sub', lang: 'fr' }]
  const { c, acts, click } = setup({ versions, tracks })
  const row = c.areas().filter(a => a.y > 640).sort((a, b) => a.x - b.x)
  row.reduce((a, b) => { assert.ok(a.x + a.w <= b.x, `${a.id} et ${b.id}`); return b })
  click('version')
  click('piste:movie:2')
  assert.deepEqual(acts.at(-1), ['version', 'movie:2'])
  c.set({ failed: 'Lecture impossible : flux interrompu.' })
  click('version')
  assert.match(c.render(0), /VF 4K/)
  for (const a of c.areas()) assert.ok(a.y + a.h <= 720, a.id)
  click('piste:movie:2')
  assert.equal(acts.length, 2)
  c.set({ failed: null, versions: versions.slice(0, 1) })
  assert.ok(!c.areas().some(a => a.id === 'version'))
  c.reset()
})
