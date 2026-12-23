// Essai : la vraie app sous Windows lit le vrai guide gratuit.
const { spawn, execFileSync } = require('node:child_process'), http = require('node:http'), path = require('node:path'), fs = require('node:fs')
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Iptv-Zko', 'Iptv-Zko.exe'), sleep = ms => new Promise(r => setTimeout(r, ms))
const names = ['TF1', 'MY TF1', 'FRANCE 1 NOUVELLE-CALEDONIE', 'FRANCE 2', 'FRANCE 3', 'FRANCE 4', 'FRANCE 5', '6TER', 'CANAL+', 'M6']
http.createServer((q, r) => {
  const a = new URL(q.url, 'http://x').searchParams.get('action')
  const o = !a ? { user_info: { auth: 1, status: 'Active' }, server_info: {} } : a === 'get_live_categories' ? [{ category_id: '1', category_name: '|FR| FRANCE FHD' }]
    : a === 'get_live_streams' ? names.map((n, i) => ({ stream_id: i + 1, name: '|FR|FHD|= ' + n, category_id: '1' })) : a === 'get_short_epg' ? { epg_listings: [] } : []
  r.end(q.url.startsWith('/xmltv') ? '<tv></tv>' : JSON.stringify(o))
}).listen(9300, '127.0.0.1')
;(async () => {
  spawn(exe, ['--remote-debugging-port=9335'], { stdio: 'inherit' })
  let page; for (let i = 0; i < 40 && !page; i++) { await sleep(1000); page = (await fetch('http://127.0.0.1:9335/json/list').then(r => r.json()).catch(() => [])).find(t => t.type === 'page') }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(ok => { ws.onopen = ok }); let id = 0
  const call = (method, params) => new Promise(ok => { const n = ++id; ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id === n) ok(d.result) }); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = e => call('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }).then(r => r.result?.value)
  await sleep(2000)
  await run(`(() => { if (document.querySelector('.account button')) [...document.querySelectorAll('button')].find(b => /Ajouter/.test(b.textContent))?.click() })()`); await sleep(500)
  await run(`(() => { const v = ['127.0.0.1:9300', 'bob', 'x']; const f = [...document.querySelectorAll('input')].slice(-4, -1); f.forEach((el, i) => { el.value = v[i]; el.dispatchEvent(new Event('input', { bubbles: true })) }); [...document.querySelectorAll('button')].find(b => /Se connecter/.test(b.textContent)).click() })()`); await sleep(3000)
  await run(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'EPG').click()`); await sleep(12000)
  console.log('GUIDE', await run(`[...document.querySelectorAll('.g-row')].map(r => r.querySelector('.g-chan span').textContent + ' > ' + (r.querySelector('.g-show.on b')?.textContent ?? '-')).join(' ; ')`))
  const shot = await call('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); fs.writeFileSync('guide.jpg', Buffer.from(shot.data, 'base64')); console.log('IMG guide', shot.data)
  try { execFileSync('taskkill', ['/IM', 'Iptv-Zko.exe', '/T', '/F']) } catch {} process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
setTimeout(() => process.exit(1), 120000)
