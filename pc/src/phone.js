'use strict'
const http = require('node:http')
const os = require('node:os')
const crypto = require('node:crypto')
const qrcode = require('qrcode-generator')

const PORT = 8788
const MAX = 4096
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789' // sans i, l, o, 0 ni 1, qu'on confond en recopiant
const newCode = () => Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')

/** Cartes réseau des machines virtuelles et des VPN : un téléphone ne peut pas les joindre. */
const VIRTUAL = /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|tailscale|zerotier|wireguard|vpn|\btun|\btap|loopback/i
const isPrivate = ip => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)

/** Adresse de ce PC sur le Wi-Fi ou le câble ; null s'il n'y est pas. */
function localAddress(cards = os.networkInterfaces()) {
  const all = Object.entries(cards).filter(([name]) => !VIRTUAL.test(name)).flatMap(([, list]) => list)
    .filter(a => !a.internal && (a.family === 'IPv4' || a.family === 4) && isPrivate(a.address)).map(a => a.address)
  return all.find(ip => ip.startsWith('192.168.')) ?? all[0] ?? null
}

/** QR code d'une adresse : { size, path }, à dessiner sur une grille de `size` cases. */
function qr(text) {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const size = code.getModuleCount()
  let path = ''
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
  return { size, path }
}

const escape = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

/** Page du téléphone : ce qu'on y tape s'écrit au fur et à mesure dans la recherche. Marche aussi sans script, avec le bouton. */
const typingPage = (value, nonce, sent) => page(`<h1>Rechercher</h1><p>Ce que vous tapez ici s'écrit dans Iptv-Zko.</p>
<form method="post"><input type="hidden" name="valider" value="1"><input name="texte" type="search" enterkeyhint="search" value="${escape(value)}" placeholder="Film, série ou chaîne" aria-label="Rechercher" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="100" autofocus>
<button>Voir les résultats</button></form><p id="etat" role="status">${sent ? 'Les résultats sont affichés.' : ''}</p>
<script nonce="${nonce}">
var form=document.forms[0],field=form.texte,state=document.getElementById('etat'),timer,running=false,waiting=null
function send(done){waiting=done||waiting||'';if(running)return;running=true;var valider=waiting==='1'?'1':'';waiting=null
fetch(location.pathname,{method:'POST',body:new URLSearchParams({texte:field.value,valider:valider})}).then(function(r){if(!r.ok)throw 0;state.textContent=valider?'Les résultats sont affichés.':''}).catch(function(){state.textContent="Iptv-Zko ne répond plus. Rouvrez la recherche et scannez le nouveau code."}).then(function(){running=false;if(waiting!==null)send(waiting)})}
field.oninput=function(){clearTimeout(timer);timer=setTimeout(send,180)}
form.onsubmit=function(e){e.preventDefault();clearTimeout(timer);field.blur();send('1')}
</script>`)

const page = content => `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Iptv-Zko</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:32px 20px;font:17px/1.45 system-ui,sans-serif;color:#f3f1f8;background:linear-gradient(160deg,#2c2b31,#0b0a0f 38%,#35205f 90%) fixed}
main{max-width:440px;margin:auto}h1{font-size:28px;margin:0 0 8px}p{color:#aeaaba;margin:0 0 20px}
input{display:block;width:100%;padding:16px;font-size:19px;color:#fff;background:#242329;border:1px solid #4d4a58;border-radius:12px}
input:focus{outline:2px solid #a98bff;border-color:#a98bff}
button{width:100%;margin:14px 0 18px;padding:15px;font-size:17px;font-weight:700;color:#180b33;background:#a98bff;border:0;border-radius:12px}
</style></head><body><main>${content}</main></body></html>`

/**
 * Page servie sur le réseau local le temps d'une recherche. L'adresse contient un code tiré au hasard ; rien d'autre n'est servi.
 * @param onText (texte, validé) à chaque envoi ; @param onOpen un téléphone vient d'ouvrir la page
 */
class PhoneKeyboard {
  constructor({ address, value = '', onText, onOpen = () => {}, code = newCode() }) {
    Object.assign(this, { address, value, onText, onOpen, code })
    this.server = http.createServer((request, response) => this.serve(request, response))
    Object.assign(this.server, { headersTimeout: 10_000, requestTimeout: 10_000, maxConnections: 12 })
  }

  /** Ouvre la page et renvoie son adresse. */
  async open() {
    const listen = port => new Promise((done, fail) => {
      this.server.once('error', fail)
      this.server.listen(port, this.address, () => { this.server.off('error', fail); done() })
    })
    await listen(PORT).catch(() => listen(0))
    this.url = `http://${this.address}:${this.server.address().port}/${this.code}`
    return this.url
  }

  close() {
    this.server.close()
    this.server.closeAllConnections()
  }

  async serve(request, response) {
    const nonce = crypto.randomBytes(12).toString('base64')
    const reply = (status, text) => response.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'`,
    }).end(text)
    if (request.url !== `/${this.code}`) return reply(404, page('<h1>Page introuvable</h1><p>Scannez à nouveau le code affiché dans Iptv-Zko.</p>'))
    if (request.method === 'GET') {
      reply(200, typingPage(this.value, nonce))
      return this.onOpen()
    }
    if (request.method !== 'POST') return reply(400, page('<h1>Demande illisible</h1>'))
    let body = ''
    try { for await (const part of request.setEncoding('utf8')) if ((body += part).length > MAX) return request.destroy() } catch { return }
    const fields = new URLSearchParams(body)
    this.value = (fields.get('texte') ?? '').replace(/\p{Cc}/gu, ' ').slice(0, 100)
    const done = fields.get('valider') === '1'
    this.onText(this.value, done)
    reply(200, typingPage(this.value, nonce, done))
  }
}

module.exports = { PhoneKeyboard, localAddress, qr }
