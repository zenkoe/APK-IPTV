'use strict'
// Ce qu'on a regardé dans l'année, gardé sur l'appareil. Chargé par la page, par le lecteur et par les tests.

/** Une chaîne qu'on ne fait que traverser en zappant ne compte pas. */
const ZAP = 60
/** À partir de cinq minutes, un épisode est regardé. */
const BEGUN = 300
/** Un film compte à partir de dix minutes. */
const MOVIE_SEEN = 600
const MOST = 400 // titres gardés par année

const dayOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Séries regardées, toutes années confondues : leurs identifiants. */
const watchedSeries = stats => Object.values(stats).flatMap(y => Object.keys(y.items)).filter(k => k.startsWith('series:')).map(k => k.slice(7))

/** Ajoute un moment de lecture à `stats`, rangé par année ; `episode` : un épisode de plus vient d'être entamé. */
function addWatch(stats, { item, seconds, episode }, now = Date.now()) {
  const date = new Date(now)
  const year = (stats[date.getFullYear()] ??= { from: now, live: 0, movie: 0, series: 0, hours: Array(24).fill(0), items: {}, day: '', today: 0, best: ['', 0], days: 0 })
  year[item.kind] += seconds
  year.hours[date.getHours()] += seconds
  const day = dayOf(date)
  if (year.day !== day) Object.assign(year, { day, today: 0, days: year.days + 1 })
  year.today += seconds
  if (year.today > year.best[1]) year.best = [day, year.today]
  const [,,, before, episodes] = year.items[item.key] ?? [,,, 0, 0]
  year.items[item.key] = [item.kind, item.name, item.image ?? null, before + seconds, episodes + (episode ? 1 : 0)]
  const all = Object.entries(year.items)
  if (all.length > MOST) year.items = Object.fromEntries(all.sort((a, b) => (b[0] === item.key) - (a[0] === item.key) || b[1][3] - a[1][3]).slice(0, MOST * 3 / 4))
  return stats
}

/** Mesure le temps vraiment regardé : ni les pauses, ni les coupures, ni le zapping. `save` reçoit { item, seconds, episode }. */
class WatchTimer {
  constructor(save, now = Date.now) { Object.assign(this, { save, now, key: null }) }

  /** À appeler souvent pendant la lecture ; `position` en secondes. */
  tick(item, key, position) {
    if (key !== this.key) {
      this.stop()
      Object.assign(this, { item, key, seconds: 0, counted: false, episode: false, position, last: this.now() })
      return
    }
    const now = this.now()
    const passed = now - this.last
    this.last = now
    if (passed > 0 && passed <= 2500) this.seconds += passed / 1000
    if (item.kind === 'series' && this.position < BEGUN && position >= BEGUN) this.episode = true
    this.position = position
    if (this.seconds >= ZAP) this.flush()
  }

  flush() {
    this.save({ item: this.item, seconds: Math.round(this.seconds), episode: this.episode })
    Object.assign(this, { seconds: 0, episode: false, counted: true })
  }

  stop() {
    if (this.key !== null && this.counted && this.seconds >= 1) this.flush()
    this.key = null
  }
}

const MOMENTS = [['le matin', 6, 12], ["l'après-midi", 12, 18], ['le soir', 18, 23], ['la nuit', 23, 30]]

/** Bilan d'une année ; null tant qu'il n'y a rien à raconter. */
function retro(year) {
  if (!year) return null
  const { live, movie, series, hours, from, best, days } = year
  const items = Object.values(year.items).map(([kind, name, image, seconds, episodes]) => ({ kind, name, image, seconds, episodes }))
  const top = kind => items.filter(i => i.kind === kind).sort((a, b) => b.seconds - a.seconds)
  const [moment] = MOMENTS.map(([name, start, end]) => [name, hours.reduce((sum, s, h) => sum + (h >= start && h < end || h + 24 < end ? s : 0), 0)]).sort((a, b) => b[1] - a[1])[0]
  return {
    from, days, live, movie, series, moment, total: live + movie + series, best: { day: best[0], seconds: best[1] },
    movies: top('movie').filter(i => i.seconds >= MOVIE_SEEN).length, episodes: items.reduce((sum, i) => sum + i.episodes, 0), channels: top('live').length,
    top: { movie: top('movie').slice(0, 5), series: top('series').slice(0, 5), live: top('live').slice(0, 5) },
  }
}

/** « 45 min », « 2 h 05 », puis « 132 h ». */
function spent(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  if (minutes < 600) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`
  return `${Math.round(minutes / 60).toLocaleString('fr-FR')} h`
}

if (typeof module !== 'undefined') module.exports = { addWatch, watchedSeries, WatchTimer, retro, spent }
