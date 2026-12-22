// Ouvre l'application installée et vérifie qu'elle retrouve un compte enregistré sous son ancien nom.
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Iptv-Zko', 'Iptv-Zko.exe')
const data = path.join(process.env.APPDATA, 'IPTV Player')
fs.mkdirSync(data, { recursive: true })
fs.writeFileSync(path.join(data, 'donnees.json'), JSON.stringify({
  accounts: [{ id: 'http://127.0.0.1:9|test', name: 'Compte de test', server: 'http://127.0.0.1:9', username: 'test', secret: 'p:test' }],
}))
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
  const { result } = await call('Runtime.evaluate', { expression: 'document.body.innerText + " | " + document.visibilityState' })
  console.log(result.value)
  const shot = await call('Page.captureScreenshot')
  fs.writeFileSync('fenetre.png', Buffer.from(shot.data, 'base64'))
  if (!result.value.includes('Compte de test')) throw new Error('le compte enregistré est introuvable')
}

const app = spawn(exe, ['--remote-debugging-port=9333'], { stdio: 'inherit' })
const limit = setTimeout(() => { console.error('délai dépassé'); stop(1) }, 90000)
function stop(code) {
  clearTimeout(limit)
  try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F']) } catch {}
  process.exit(code)
}
app.on('error', e => { console.error(e.message); process.exit(1) })
main().then(() => stop(0), e => { console.error(e.message); stop(1) })
