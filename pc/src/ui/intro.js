'use strict'
// Intro « Galaxie » : une galaxie tourne, ses étoiles tombent et dessinent le logo. Chaque image ne dépend que du temps
// écoulé : un PC lent saute des images sans se décaler du son. Même dessin sur Android (ui/Intro.kt). Chargé en premier.
{
  const LAND = 1.15 // le logo se pose
  const END = 2.35
  const FADE = 0.4
  const PATHS = { BOX: 'M14 14h20a5 5 0 0 1 5 5v13a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5V19a5 5 0 0 1 5-5z', EARS: 'M18 8l6 6 6-6', Z: 'M18.5 20.5h11l-11 10.5h11' }

  const clamp = x => Math.max(0, Math.min(1, x))
  const span = (t, a, b) => clamp((t - a) / (b - a))
  const smooth = x => x * x * (3 - 2 * x)
  const out = x => 1 - (1 - x) ** 3
  const mix = (a, b, x) => a + (b - a) * x
  /** Hasard toujours identique : l'intro est la même à chaque fois. */
  const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647

  function sky() {
    const r = random(23)
    return Array.from({ length: 120 }, () => ({ x: r(), y: r(), size: r() * 0.8 + 0.3, phase: r() * 6.3 }))
  }

  /** Étoiles de la galaxie ; x et y : leur place dans le logo, sur une grille de 48 centrée. */
  function stars() {
    const r = random(11)
    const list = []
    for (const [name, count] of [['BOX', 150], ['EARS', 34], ['Z', 86]]) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      line.setAttribute('d', PATHS[name])
      const length = line.getTotalLength()
      for (let i = 0; i < count; i++) {
        const { x, y } = line.getPointAtLength(length * (i + r() * 0.6) / count)
        const far = r(), turn = r()
        r()
        list.push({ x: x - 24, y: y - 24, far, turn, size: r() * 0.75 + 0.4 })
        r()
      }
    }
    return list
  }

  function painter(canvas) {
    const c = canvas.getContext('2d')
    const night = sky(), galaxy = stars()
    const shapes = Object.fromEntries(Object.entries(PATHS).map(([k, d]) => [k, new Path2D(d)]))
    return t => {
      const W = canvas.width, H = canvas.height
      const size = Math.min(W * 0.34, H * 0.36), cx = W / 2, cy = H * 0.42, unit = size / 48
      const glow = (radius, alpha, color) => {
        if (alpha <= 0) return
        const g = c.createRadialGradient(cx, cy, 0, cx, cy, radius)
        g.addColorStop(0, `rgba(${color},${alpha})`)
        g.addColorStop(0.45, `rgba(${color},${alpha * 0.36})`)
        g.addColorStop(1, `rgba(${color},0)`)
        c.fillStyle = g
        c.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius)
      }
      const dot = (x, y, radius, alpha, white) => {
        c.fillStyle = white ? `rgba(255,255,255,${alpha})` : `rgba(186,156,255,${alpha})`
        c.beginPath()
        c.arc(x, y, Math.max(0.6, radius), 0, 7)
        c.fill()
      }
      c.fillStyle = '#07060b'
      c.fillRect(0, 0, W, H)
      const lit = 0.7 * span(t, 0, 0.4)
      for (const s of night) dot(s.x * W, s.y * H, size * 0.0062 * s.size, lit * (0.35 + 0.3 * Math.sin(s.phase + t * 4)), s.size > 0.7)

      const landed = span(t, LAND - 0.05, LAND + 0.25)
      const flash = t < LAND ? 0 : Math.exp(-(t - LAND) / 0.3)
      glow(size * 2.4, 0.1 * span(t, 0.1, LAND) + 0.55 * flash + 0.34 * smooth(landed), '138,92,255')
      if (landed < 1) {
        const born = out(span(t, 0, 0.45)), reach = Math.max(W, H) * 0.52, cos = Math.cos(-0.32), sin = Math.sin(-0.32)
        c.globalAlpha = 1 - landed
        glow(size * 1.9, 0.34 * born, '138,92,255')
        glow(size * (0.62 - 0.25 * span(t, 0.4, 1.1)), 0.75 * born, '222,206,255')
        galaxy.forEach((s, i) => {
          const radius = reach * (0.06 + 0.94 * s.far ** 0.75)
          const fall = smooth(span(t, 0.28 + 0.3 * s.far, 0.72 + 0.42 * s.far))
          const angle = (i % 3) * 2.094 + radius / reach * 4.4 + (s.turn - 0.5) * 0.75 + t * 1.5 + fall * 2.6 // trois bras en spirale
          const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius * 0.4
          dot(mix(cx + x * cos - y * sin, cx + s.x * unit, fall), mix(cy + x * sin + y * cos, cy + s.y * unit, fall),
            size * 0.0165 * s.size * (1 + 0.35 * fall), born * (0.5 + 0.5 * Math.max(fall, 1 - radius / reach)), s.size > 0.8)
        })
        c.globalAlpha = 1
      }
      if (landed > 0) {
        const ring = out(span(t, LAND - 0.03, LAND + 0.75))
        c.strokeStyle = `rgba(190,160,255,${0.5 * (1 - ring)})`
        c.lineWidth = size * 0.02 * (1 - ring) + 1
        c.beginPath()
        c.arc(cx, cy, size * (0.5 + 1.5 * ring), 0, 7)
        c.stroke()
        const scale = unit * (1 + 0.05 * flash)
        c.save()
        c.globalAlpha = smooth(landed)
        c.translate(cx, cy)
        c.scale(scale, scale)
        c.translate(-24, -24)
        const violet = c.createLinearGradient(0, 0, 48, 48)
        violet.addColorStop(0, '#a98bff')
        violet.addColorStop(1, '#4a1fa8')
        c.fillStyle = violet
        c.beginPath()
        c.roundRect(0, 0, 48, 48, 12)
        c.fill()
        c.strokeStyle = '#fff'
        c.lineCap = c.lineJoin = 'round'
        c.lineWidth = 2.6
        c.stroke(shapes.BOX)
        c.stroke(shapes.EARS)
        c.lineWidth = 3.6
        c.stroke(shapes.Z)
        c.restore()
      }
      const written = out(span(t, 1.25, 2))
      if (written > 0) {
        const font = size * 0.34, letters = [...'Iptv-Zko']
        c.font = `700 ${font}px "Segoe UI", system-ui, sans-serif`
        const widths = letters.map(l => c.measureText(l).width)
        const gap = font * (0.02 + 0.35 * (1 - written))
        let x = cx - (widths.reduce((a, b) => a + b) + gap * (letters.length - 1)) / 2
        c.globalAlpha = smooth(span(t, 1.25, 2))
        letters.forEach((l, i) => {
          c.fillStyle = i > 4 ? '#c0a9ff' : '#fff'
          c.fillText(l, x, cy + size * 0.5 + font * 1.25)
          x += widths[i] + gap
        })
        c.globalAlpha = 1
      }
    }
  }

  /** Joue l'intro par-dessus la page ; terminée quand elle est finie ou passée d'une touche ou d'un clic. */
  function playIntro(sound) {
    const canvas = document.createElement('canvas')
    canvas.className = 'intro'
    const fit = () => Object.assign(canvas, { width: innerWidth * Math.min(2, devicePixelRatio), height: innerHeight * Math.min(2, devicePixelRatio) })
    fit()
    addEventListener('resize', fit)
    document.body.append(canvas)
    const paint = painter(canvas)
    paint(0)
    const audio = sound ? new Audio('sounds/intro.mp3') : null
    return new Promise(done => {
      let start = null, over = false
      const finish = () => {
        if (over) return
        over = true
        for (const name of ['keydown', 'pointerdown']) removeEventListener(name, skip, true)
        removeEventListener('resize', fit)
        canvas.remove()
        done()
      }
      const skip = e => {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (audio) { // le son s'éteint en douceur
          const fade = setInterval(() => { audio.volume = Math.max(0, audio.volume - 0.12); if (!audio.volume) { clearInterval(fade); audio.pause() } }, 20)
        }
        finish()
      }
      for (const name of ['keydown', 'pointerdown']) addEventListener(name, skip, true)
      const frame = now => {
        if (over) return
        const t = (now - start) / 1000
        if (t >= END + FADE) return finish()
        paint(Math.max(0, t))
        canvas.style.opacity = 1 - span(t, END, END + FADE)
        requestAnimationFrame(frame)
      }
      const begin = () => { if (start === null) { start = performance.now(); requestAnimationFrame(frame) } }
      if (!audio) return begin()
      audio.onplaying = begin // image et son partent ensemble
      audio.play().catch(begin)
      setTimeout(begin, 700)
    })
  }

  const choice = new URLSearchParams(location.search).get('intro')
  /** Terminée une fois l'intro finie, passée ou désactivée : les messages du démarrage attendent. */
  globalThis.introDone = choice && !matchMedia('(prefers-reduced-motion: reduce)').matches ? playIntro(choice === 'sound') : Promise.resolve()
}
