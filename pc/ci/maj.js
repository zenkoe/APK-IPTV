// L'application installée doit trouver une version plus récente, la télécharger, l'installer et redémarrer dedans.
const { spawn, execFileSync } = require('node:child_process')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Iptv-Zko', 'Iptv-Zko.exe')
const wanted = '99.0.0'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const installed = () => {
  try { return execFileSync('powershell', ['-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' }
}
const running = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq Iptv-Zko.exe', '/NH']).toString().includes('Iptv-Zko.exe')

http.createServer((q, r) => {
  const file = path.join('dist-maj', path.basename(new URL(q.url, 'http://x').pathname))
  console.log('demandé', q.url)
  if (!fs.existsSync(file)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Length', fs.statSync(file).size)
  fs.createReadStream(file).pipe(r)
}).listen(9200, '127.0.0.1')

async function main() {
  console.log('version de départ', installed())
  spawn(exe, ['--remote-debugging-port=9334'], { stdio: 'inherit', env: { ...process.env, IPTV_UPDATE_URL: 'http://127.0.0.1:9200/' } })
  let page
  for (let i = 0; i < 40 && !page; i++) {
    await sleep(1000)
    page = (await fetch('http://127.0.0.1:9334/json/list').then(r => r.json()).catch(() => [])).find(t => t.type === 'page')
  }
  if (!page) throw new Error("la fenêtre ne s'est pas ouverte")
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko })
  let id = 0
  const evaluate = expression => new Promise(ok => {
    const n = ++id
    ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id === n) ok(d.result.result?.value) })
    ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression } }))
  })
  let text
  for (let i = 0; i < 90 && !text; i++) {
    await sleep(1000)
    text = await evaluate("document.querySelector('.new-version')?.innerText ?? ''")
  }
  console.log('annonce :', text)
  if (!text?.includes(wanted)) throw new Error("la mise à jour n'est pas annoncée")
  evaluate("[...document.querySelectorAll('.new-version button')].find(b => b.textContent === 'Redémarrer').click()")
  for (let i = 0; i < 90; i++) {
    await sleep(1000)
    if (installed().startsWith(wanted) && running()) return console.log('version installée', installed(), 'et relancée')
  }
  throw new Error(`toujours en version ${installed()}, ouverte : ${running()}`)
}
const limit = setTimeout(() => { console.error('délai dépassé'); process.exit(1) }, 260000)
main().then(() => 0, e => { console.error(e.message); return 1 }).then(code => {
  clearTimeout(limit)
  try { execFileSync('taskkill', ['/IM', 'Iptv-Zko.exe', '/T', '/F']) } catch {}
  process.exit(code)
})
