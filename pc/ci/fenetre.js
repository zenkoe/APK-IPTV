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
// Faux serveur : trois chaînes, avec la même mire derrière.
const asked = []
http.createServer((q, r) => {
  const action = new URL(q.url, 'http://x').searchParams.get('action')
  if (q.url.startsWith('/live/')) { asked.push(q.url); return r.end(fs.readFileSync(path.join(__dirname, 'mire.ts'))) }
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
  // Compte venu d'une ancienne version : l'app résume ce qui a changé, une fois.
  const news = expression => call('Runtime.evaluate', { expression }).then(r => r.result.value)
  for (let i = 0; i < 15 && !(await news("Boolean(document.querySelector('.whats-new'))")); i++) await sleep(1000) // l'intro d'abord
  if (!(await news("document.querySelector('.whats-new')?.innerText ?? ''")).includes(`Version ${require('../src/nouveautes.json')[0].version}`)) throw new Error("le résumé de la mise à jour ne s'affiche pas")
  const summary = await call('Page.captureScreenshot')
  fs.writeFileSync('resume.png', Buffer.from(summary.data, 'base64'))
  await news("document.querySelector('.whats-new button').click()")
  await sleep(500)
  const shot = await call('Page.captureScreenshot')
  fs.writeFileSync('fenetre.png', Buffer.from(shot.data, 'base64'))
  if (!result.value.includes('Compte de test')) throw new Error('le compte enregistré est introuvable')
  if (!result.value.includes('Ça commence sur Chaîne test')) throw new Error("le rappel ne s'est pas affiché")
  await channelPanel(expression => call('Runtime.evaluate', { expression }))
  await trailer(expression => call('Runtime.evaluate', { expression }))
  await sheets(expression => call('Runtime.evaluate', { expression, awaitPromise: true }))
  if (errors.includes('notification refusée')) throw new Error('Windows a refusé la notification')
}

/** Les fiches d'un film et d'une série s'ouvrent. */
async function sheets(evaluate) {
  for (const kind of ['movie', 'series']) {
    const { result, exceptionDetails } = await evaluate(`showDetails({ kind: '${kind}', id: '1', key: '${kind}:1', name: 'Essai de fiche', image: null }).then(() => document.querySelector('.fiche h1').innerText)`)
    if (result.value !== 'Essai de fiche') throw new Error(`la fiche ${kind} ne s'ouvre pas : ${exceptionDetails?.exception?.description ?? result.value}`)
    console.log(`ok : fiche ${kind}`)
  }
}

/** Bande-annonce : le lecteur de YouTube s'ouvre dans l'app et Échap le ferme. La lecture dépend de YouTube : elle est notée, sans bloquer. */
async function trailer(evaluate) {
  const find = () => fetch('http://127.0.0.1:9333/json/list').then(r => r.json()).then(list => list.find(t => t.title === 'Bande-annonce'))
  await evaluate("iptv.trailer('aqz-KE-bpKQ', 'Essai')")
  await sleep(1500)
  const target = await find()
  if (!target) throw new Error("la bande-annonce ne s'ouvre pas dans l'app")
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko })
  const state = () => new Promise(ok => {
    ws.onmessage = m => ok(JSON.parse(m.data).result?.result?.value)
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: "started + ' ' + (player && player.getCurrentTime ? player.getPlayerState() + ' ' + player.getCurrentTime().toFixed(1) + ' s' : 'pas prêt') + ' ' + document.getElementById('why').textContent" } }))
  })
  let last
  for (let i = 0; i < 20 && !/^true .*[1-9]\d*\.\d s/.test(last); i++) { await sleep(1000); last = await state() }
  desktop('bande-annonce.jpg')
  console.log('bande-annonce YouTube :', last)
  ws.close()
  key('{ESC}')
  await sleep(1500)
  if (await find()) throw new Error('Échap ne ferme pas la bande-annonce')
  console.log('ok : bande-annonce fermée par Échap')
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
  desktop('lecteur.jpg')
  await realInput(send, async name => {
    replies = ''
    mpv.write(JSON.stringify({ command: ['get_property', name], request_id: 78 }) + '\n')
    await sleep(700)
    return JSON.parse(replies.split('\n').find(l => l.includes('"request_id":78')) ?? '{}').data
  })
  mpv.destroy()
}

const powershell = script => execFileSync('powershell', ['-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(System.Drawing.Point p); [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n); [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int n);' -ReferencedAssemblies System.Drawing
${script}`]).toString().trim()
const key = k => powershell(`[System.Windows.Forms.SendKeys]::SendWait('${k}')`)
const click = (x, y) => powershell(`[System.Windows.Forms.Cursor]::Position = New-Object Drawing.Point ${x - 9}, ${y}; Start-Sleep -Milliseconds 300
[System.Windows.Forms.Cursor]::Position = New-Object Drawing.Point ${x}, ${y}; Start-Sleep -Milliseconds 400
[W.U]::mouse_event(1, 1, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 200; [W.U]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 60; [W.U]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)`)

/** Vrais clavier et souris de Windows : la vidéo est dans la fenêtre de l'app et ses commandes répondent. */
async function realInput(send, get) {
  const check = (ok, message) => { console.log(ok ? 'ok :' : 'RATÉ :', message); if (!ok) throw new Error(message) }
  powershell(`(New-Object -ComObject WScript.Shell).AppActivate(${app.pid})`)
  const windows = powershell("(Get-Process mpv).MainWindowHandle")
  check(windows === '0', `mpv n'a pas de fenêtre à lui (${windows})`)
  const [sw, sh] = powershell('$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "$($b.Width) $($b.Height)"').split(' ').map(Number)
  key('{ESC}') // la liste reste ouverte après un choix
  await sleep(800)
  key('f')
  await sleep(2500)
  const { w, h } = await get('osd-dimensions')
  check(w === sw && h === sh, `F : plein écran (${w}x${h} sur ${sw}x${sh})`)
  await sleep(3500) // commandes cachées
  const k = h / 720
  const under = () => powershell(`$s = New-Object Text.StringBuilder 200; $p = [System.Windows.Forms.Cursor]::Position; $null = [W.U]::GetClassName([W.U]::WindowFromPoint($p), $s, 200); "$s $p"`)
  click(Math.round(105 * k), Math.round(677 * k)) // bouton pause d'une chaîne qui a des voisines
  await sleep(1200)
  desktop('commandes.jpg')
  console.log('sous la souris :', under(), JSON.stringify(await get('mouse-pos')))
  check(await get('pause') === true, 'clic : pause')
  key(' ')
  await sleep(1200)
  check(await get('pause') === false, 'espace après un clic : lecture')
  click(Math.round(w - 176 * k), Math.round(677 * k))
  await sleep(2000)
  desktop('liste.jpg')
  const before = asked.length
  key('{DOWN}')
  key('{ENTER}')
  await sleep(2500)
  check(asked.length > before, 'bouton Chaînes, puis choix au clavier')
  key('{ESC}') // ferme la liste
  await sleep(800)
  key('{ESC}')
  await sleep(2000)
  const back = await get('osd-dimensions')
  check(back.w < sw, `Échap : plein écran quitté (${back.w}x${back.h})`)
  key('i')
  await sleep(2000)
  const small = await get('osd-dimensions')
  desktop('mini.jpg')
  check(small.w < back.w / 2 && small.h > 100, `I : mini-fenêtre (${small.w}x${small.h})`)
  const above = powershell('$h = (Get-Process -Id ' + app.pid + ').MainWindowHandle; [W.U]::GetWindowLong($h, -20) -band 8')
  check(above === '8', 'la mini-fenêtre reste au-dessus des autres')
  key('i')
  await sleep(2000)
  const again = await get('osd-dimensions')
  check(again.w === back.w && again.h === back.h, `I : taille d'avant (${again.w}x${again.h})`)
  key('{ESC}')
  await sleep(2500)
  desktop('retour.jpg')
  check(!execFileSync('tasklist', ['/FI', 'IMAGENAME eq mpv.exe', '/NH']).toString().includes('mpv.exe'), 'Échap : retour à l\'app')
}

let errors = ''
const app = spawn(exe, ['--remote-debugging-port=9333'], { stdio: ['ignore', 'inherit', 'pipe'] })
app.stderr.on('data', d => { errors += d; process.stderr.write(d) })
const limit = setTimeout(() => { console.error('délai dépassé'); stop(1) }, 190000)
function stop(code) {
  clearTimeout(limit)
  try { execFileSync('taskkill', ['/PID', String(app.pid), '/T', '/F']) } catch {}
  process.exit(code)
}
app.on('error', e => { console.error(e.message); process.exit(1) })
main().then(() => stop(0), e => { console.error(e.message); stop(1) })
