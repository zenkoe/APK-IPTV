// Ouverture automatique avec Windows. « ouvrir » : l'app s'inscrit, puis on la lance comme Windows le ferait, avec un serveur qui arrive en retard.
// « retirer », après une mise à jour : elle est toujours inscrite, et la désinstaller l'efface de la liste.
const { spawn, execFileSync } = require('node:child_process')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const folder = path.join(process.env.LOCALAPPDATA, 'Programs', 'Iptv-Zko')
const exe = path.join(folder, 'Iptv-Zko.exe')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const check = (ok, message) => { console.log(ok ? 'ok :' : 'RATÉ :', message); if (!ok) throw new Error(message) }
const until = async (seconds, test) => { for (let i = 0; i < seconds * 2; i++) { if (await test()) return true; await sleep(500) } return false }
/** Ce que Windows lancera à l'ouverture de la session, ou null. */
const command = () => {
  try { return /REG_SZ\s+(.+)/.exec(execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'com.iptvplayer.pc'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString())[1].trim() } catch { return null }
}
const running = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq Iptv-Zko.exe', '/NH']).toString().includes('Iptv-Zko.exe')
async function quit() {
  try { execFileSync('taskkill', ['/IM', 'Iptv-Zko.exe', '/T', '/F'], { stdio: 'ignore' }) } catch {}
  check(await until(15, () => !running()), 'application fermée')
}

let logins = 0
const server = http.createServer((q, r) => {
  const action = new URL(q.url, 'http://x').searchParams.get('action')
  if (!action) logins++
  r.end(action ? '[]' : '{"user_info":{"auth":1,"status":"Active"}}')
})

async function open() {
  server.listen(9100, '127.0.0.1')
  spawn(exe, ['--remote-debugging-port=9335'], { stdio: 'inherit' })
  let page
  await until(40, async () => (page = (await fetch('http://127.0.0.1:9335/json/list').then(r => r.json()).catch(() => [])).find(t => t.type === 'page')))
  if (!page) throw new Error("la fenêtre ne s'est pas ouverte")
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko })
  let id = 0
  const evaluate = expression => new Promise(ok => {
    const n = ++id
    ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id === n) ok(d.result.result?.value) })
    ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true } }))
  })
  await sleep(3000)
  const chosen = () => evaluate("iptv.connect('http://127.0.0.1:9100|test').then(u => u.atLogin)")
  check(command() === null && await chosen() === false, "par défaut, l'app ne s'ouvre pas avec Windows")
  await evaluate('iptv.setAtLogin(true)')
  check(command()?.includes(exe) && command().includes('--allumage') && await chosen() === true, `inscrite : ${command()}`)
  await evaluate('iptv.setAtLogin(false)')
  check(command() === null && await chosen() === false, 'option coupée : plus inscrite')
  await evaluate('iptv.setAtLogin(true)')
  await quit()

  server.closeAllConnections()
  await new Promise(done => server.close(done))
  logins = 0
  spawn(command(), { shell: true, stdio: 'ignore', detached: true })
  check(await until(20, running), 'lancée par la commande de Windows')
  await sleep(12000) // le réseau n'est pas encore là
  server.listen(9100, '127.0.0.1')
  check(await until(20, () => logins > 0), "connectée toute seule quand le serveur est arrivé, sans qu'on touche à rien")
  await quit()
}

async function remove() {
  check(command()?.includes(exe) && fs.existsSync(exe), `toujours inscrite après la mise à jour : ${command()}`)
  await quit()
  execFileSync(path.join(folder, 'Uninstall Iptv-Zko.exe'), ['/S'])
  check(await until(60, () => !fs.existsSync(exe)), 'désinstallée')
  check(await until(10, () => command() === null), "Windows ne cherchera plus à l'ouvrir")
}

setTimeout(() => { console.error('délai dépassé'); process.exit(1) }, 200000)
const step = { ouvrir: open, retirer: remove }[process.argv[2]]
step().then(() => process.exit(0), e => { console.error(e.message); quit().catch(() => {}).then(() => process.exit(1)) })
