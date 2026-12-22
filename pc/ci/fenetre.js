// Ouvre l'application installée, vérifie qu'elle retrouve un compte enregistré sous son ancien nom et qu'un rappel s'affiche.
const { spawn, execFileSync } = require('node:child_process')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const ID = 'http://127.0.0.1:9100|test'
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Iptv-Zko', 'Iptv-Zko.exe')
const data = path.join(process.env.APPDATA, 'IPTV Player')
fs.mkdirSync(data, { recursive: true })
fs.writeFileSync(path.join(data, 'donnees.json'), JSON.stringify({
  accounts: [{ id: ID, name: 'Compte de test', server: 'http://127.0.0.1:9100', username: 'test', secret: 'p:test' }],
  last: ID,
  users: { [ID]: { favorites: [], recents: [], positions: {}, reminders: [
    { key: 'live:1@x', item: { kind: 'live', id: '1', key: 'live:1', name: 'Chaîne test' }, title: 'Grand match', start: Date.now() + 15000, end: Date.now() + 3600000 },
  ] } },
}))
// Faux serveur : le compte est accepté, les catalogues sont vides.
http.createServer((q, r) => r.end(q.url.includes('action=') ? '[]' : '{"user_info":{"auth":1,"status":"Active"}}')).listen(9100, '127.0.0.1')
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function main() {
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await sleep(1000)
    const list = await fetch('http://127.0.0.1:9333/json/list').then(r => r.json()).catch(() => [])
    page = list.find(t => t.type === 'page')
  }
  if (!page) throw new Error("la fenêtre ne s'est pas ouverte")
  await sleep(3000)
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko })
  let id = 0
  const call = (method, params = {}) => new Promise(ok => {
    const n = ++id
    ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id === n) ok(d.result) })
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  let result
  for (let i = 0; i < 30; i++) {
    ({ result } = await call('Runtime.evaluate', { expression: 'document.body.innerText + " | " + document.visibilityState' }))
    if (result.value.includes('Ça commence sur')) break
    await sleep(1000)
  }
  await sleep(2000)
  console.log(result.value)
  const shot = await call('Page.captureScreenshot')
  fs.writeFileSync('fenetre.png', Buffer.from(shot.data, 'base64'))
  if (!result.value.includes('Compte de test')) throw new Error('le compte enregistré est introuvable')
  if (!result.value.includes('Ça commence sur Chaîne test')) throw new Error("le rappel ne s'est pas affiché")
  if (errors.includes('notification refusée')) throw new Error('Windows a refusé la notification')
}

let errors = ''
const app = spawn(exe, ['--remote-debugging-port=9333'], { stdio: ['ignore', 'inherit', 'pipe'] })
app.stderr.on('data', d => { errors += d; process.stderr.write(d) })
const limit = setTimeout(() => { console.error('délai dépassé'); stop(1) }, 90000)
function stop(code) {
  clearTimeout(limit)
  try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F']) } catch {}
  process.exit(code)
}
app.on('error', e => { console.error(e.message); process.exit(1) })
main().then(() => stop(0), e => { console.error(e.message); stop(1) })
