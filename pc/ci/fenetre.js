// Ouvre l'application installée, vérifie qu'elle retrouve un compte enregistré sous son ancien nom qu'un rappel s'affiche
// et que la liste des chaînes du lecteur vidéo répond.
const { spawn, execFileSync } = require('node:child_process')
const http = require('node:http')
const net = require('node:net')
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
// Faux serveur : trois chaînes, sans vidéo derrière.
const asked = []
http.createServer((q, r) => {
  const action = new URL(q.url, 'http://x').searchParams.get('action')
  if (q.url.startsWith('/live/')) { asked.push(q.url); r.statusCode = 404; return r.end() }
  if (action === 'get_live_categories') return r.end('[{"category_id":"1","category_name":"Essai"}]')
  if (action === 'get_live_streams') return r.end(JSON.stringify([1, 2, 3].map(i => ({ stream_id: i, name: `Chaîne ${i}`, category_id: '1' }))))
  r.end(action ? '[]' : '{"user_info":{"auth":1,"status":"Active"}}')
}).listen(9100, '127.0.0.1')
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
  await channelPanel(expression => call('Runtime.evaluate', { expression }))
  if (errors.includes('notification refusée')) throw new Error('Windows a refusé la notification')
}

/** Capture du bureau : mpv ne sait pas se photographier sans vidéo. */
const desktop = file => execFileSync('powershell', ['-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$r = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $r.Width, $r.Height
[Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save('${path.resolve(file)}', [Drawing.Imaging.ImageFormat]::Jpeg)`])

/** Ouvre la chaîne du rappel, puis passe à une autre depuis la liste du lecteur, au clavier et à la souris. */
async function channelPanel(evaluate) {
  await evaluate("[...document.querySelectorAll('.announce button')].find(b => b.textContent.includes('Regarder')).click()")
  let name
  for (let i = 0; i < 30 && !name; i++) {
    await sleep(1000)
    name = fs.readdirSync('//./pipe/').find(n => n.startsWith('iptv-player-'))
  }
  if (!name) throw new Error('le lecteur vidéo ne démarre pas')
  const mpv = net.connect('//./pipe/' + name)
  let replies = ''
  mpv.on('data', d => { replies += d })
  const send = async (...command) => { mpv.write(JSON.stringify({ command }) + '\n'); await sleep(700) }
  await sleep(4000)
  await send('keypress', 'TAB')
  await sleep(2000)
  await send('keypress', 'DOWN')
  await send('keypress', 'ENTER')
  await sleep(1500)
  const keyboard = asked.at(-1)
  // La fenêtre prend la forme de la vidéo : sa taille est à relire à chaque fois.
  const size = async () => {
    replies = ''
    mpv.write('{"command":["get_property","osd-dimensions"],"request_id":77}\n')
    await sleep(700)
    return JSON.parse(replies.split('\n').find(l => l.includes('"request_id":77'))).data
  }
  let { w, h } = await size()
  await send('mouse', Math.round(w - h * 0.3), Math.round(h * (62 + 56 * 2.5) / 720))
  await send('keypress', 'MBTN_LEFT')
  await sleep(1500)
  console.log('chaînes demandées', asked.join(' '))
  if (!keyboard?.includes('/2.')) throw new Error('le choix au clavier dans la liste ne marche pas')
  if (!asked.at(-1).includes('/3.')) throw new Error('le choix à la souris dans la liste ne marche pas')
  // Une mire, une fois les relances de l'app terminées, pour voir la barre du lecteur et son bouton de liste.
  await sleep(22000)
  await send('keypress', 'ESC')
  await send('loadfile', 'av://lavfi:testsrc2', 'replace')
  await send('script-message', 'osc-visibility', 'always')
  await sleep(1500)
  desktop('lecteur.jpg')
  ;({ w, h } = await size())
  await send('mouse', Math.round(w * 0.018), Math.round(h * 0.94))
  await sleep(500)
  // La barre du lecteur attend un appui puis un relâchement, pas un « keypress ».
  await send('keydown', 'MBTN_LEFT')
  await send('keyup', 'MBTN_LEFT')
  await sleep(1000)
  desktop('liste.jpg')
  // La liste s'ouvre sur la chaîne 3, la dernière : descendre ramène à la première.
  await send('keypress', 'DOWN')
  await send('keypress', 'ENTER')
  await sleep(1500)
  if (!asked.at(-1).includes('/1.')) throw new Error("le bouton ☰ n'ouvre pas la liste")
  mpv.destroy()
}

let errors = ''
const app = spawn(exe, ['--remote-debugging-port=9333'], { stdio: ['ignore', 'inherit', 'pipe'] })
app.stderr.on('data', d => { errors += d; process.stderr.write(d) })
const limit = setTimeout(() => { console.error('délai dépassé'); stop(1) }, 150000)
function stop(code) {
  clearTimeout(limit)
  try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F']) } catch {}
  process.exit(code)
}
app.on('error', e => { console.error(e.message); process.exit(1) })
main().then(() => stop(0), e => { console.error(e.message); stop(1) })
