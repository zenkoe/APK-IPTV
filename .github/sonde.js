// Ouvre trailer.html comme l'app, et note ce que YouTube répond au moment de lire.
const fs = require('fs'); let pw; try { pw = require('playwright') } catch { pw = require('playwright-core') }
;(async () => {
  const b = await pw.chromium.launch(process.env.CI ? { channel: 'chrome' } : {})
  const html = fs.readFileSync(process.argv[2], 'utf8')
  await Promise.all(['aqz-KE-bpKQ', 'EXeTwQWrcwY', 'YoHD9XEInc0'].map(async id => {
    const p = await b.newPage(); const log = []
    p.on('console', m => /YouTube/.test(m.text()) && log.push(m.text()))
    p.on('response', async r => {
      if (/youtubei\/v1\/player/.test(r.url())) { const j = await r.json().catch(() => ({})); log.push('PLAYER ' + JSON.stringify({ s: j.playabilityStatus?.status, r: j.playabilityStatus?.reason, formats: j.streamingData?.adaptiveFormats?.length })) }
      if (/videoplayback/.test(r.url()) && !log.some(l => /VIDEO/.test(l))) log.push('VIDEO ' + r.status())
    })
    await p.route('https://com.iptvplayer.app/', r => r.fulfill({ contentType: 'text/html', body: html.replace('/*DATA*/null', JSON.stringify({ id, title: 'x', bar: true })) }))
    await p.goto('https://com.iptvplayer.app/'); await p.waitForTimeout(12000)
    const st = await p.evaluate(() => player && player.getPlayerState ? player.getPlayerState() + ' à ' + player.getCurrentTime() + ' s' : 'fermé')
    console.log('SONDE', id, '|', log.join(' ; '), '| état', st)
  }))
  await b.close()
})()
