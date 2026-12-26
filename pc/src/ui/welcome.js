'use strict'
// Premier démarrage : trois questions, une par écran. Chargé avant app.js, dont il utilise les briques.

/** @param again relancé depuis Paramètres. Se termine quand on a répondu, ou passé. */
function showWelcome(again) {
  const STEPS = [askPosters, askStart, askChannels]
  let step = 0
  let known = api.knownChannels() // la liste a le temps d'arriver pendant les deux premières questions
  known.catch(() => {})

  /** Deux grandes cartes ; en choisir une enregistre et passe à la suite. */
  function cards(name, save, options) {
    return h('.w-cards', {}, options.map(([value, art, title, help]) => h('button.w-card', {
      'aria-pressed': String(state.user[name] === value),
      onclick: async () => {
        try { await save(value) } catch (e) { return toast(e.message) }
        state.user[name] = value
        go(step + 1)
      },
    }, art, h('b', {}, title), h('span.muted', {}, help))))
  }
  const poster = (...tags) => h('.w-poster', {}, tags.map(t => h('i', {}, t)))

  function askPosters() {
    return ['Comment voulez-vous voir les films et les séries ?', "Le même titre existe souvent en 4K, en VF, en VOSTFR…",
      cards('grouped', api.setGrouped, [
        [true, h('.w-art', { 'aria-hidden': 'true' }, poster('4K', 'HD', 'VOSTFR')), 'Une affiche par titre', 'Plus clair : la version se choisit sur sa fiche.'],
        [false, h('.w-art', { 'aria-hidden': 'true' }, poster('4K'), poster('HD'), poster('VOSTFR')), 'Une affiche par version', 'Chaque version a son affiche dans la liste.'],
      ])]
  }

  function askStart() {
    return ["À l'ouverture de l'application ?", 'Ce que vous verrez en premier la prochaine fois.',
      cards('startLast', api.setStartLast, [
        [false, h('.w-art', {}, icon('home')), "L'accueil", 'Le menu, pour choisir à chaque fois.'],
        [true, h('.w-art', {}, icon('live')), 'La dernière chaîne', 'Comme une télé : elle se remet sur la chaîne que vous regardiez.'],
      ])]
  }

  function askChannels() {
    const list = h('.w-channels', {}, spinner('Chargement de vos chaînes…'))
    const token = step
    const button = ({ label, item }) => {
      const b = h('button.w-channel', {
        'aria-pressed': String(isFavorite(item)),
        onclick: async () => { try { b.setAttribute('aria-pressed', String(await toggleFavorite(item))) } catch (e) { toast(e.message) } },
      }, h('.w-logo', {}, icon('live')), h('span', {}, label ?? guideName(item.name)))
      if (item.image) {
        const logo = h('img', { alt: '', onload: () => b.querySelector('.w-logo').replaceChildren(logo) })
        logo.src = item.image
      }
      return b
    }
    const load = () => known.then(channels => {
      if (step !== token || !box.open) return
      list.replaceChildren(...(channels.length ? channels.map(button) : [h('p.muted', {}, 'Aucune chaîne dans votre abonnement.')]))
      if (document.activeElement === done || document.activeElement === document.body || document.activeElement === box) list.querySelector('button')?.focus({ focusVisible: false })
    }, e => {
      if (step === token && box.open) list.replaceChildren(failure(e.message, () => { list.replaceChildren(spinner('Chargement de vos chaînes…')); known = api.knownChannels(); load() }))
    })
    load()
    const done = h('button.pill.primary', { onclick: () => go(step + 1) }, 'Terminer')
    // Sous la dernière ligne, la flèche va sur « Terminer », pas sur le bouton le plus proche.
    list.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' || [...list.children].some(c => c.offsetTop > e.target.offsetTop)) return
      e.preventDefault()
      done.focus({ focusVisible: true })
    })
    return ['Quelles chaînes regardez-vous le plus ?', 'Elles seront dans « Mes chaînes ». Vous pourrez en ajouter d\'autres avec leur étoile, dans Direct.', list, done]
  }

  function go(to) {
    if (to < 0 || to >= STEPS.length) return box.close(to < 0 ? '' : 'fini')
    step = to
    const [title, help, content, done] = STEPS[step]()
    box.replaceChildren(h('div', {},
      h('header', {}, h('.brand', {}, logo(), h('span', {}, again ? 'Réglage guidé' : 'Bienvenue dans Iptv-Zko')),
        h('.w-steps', {}, h('span', {}, `Question ${step + 1} sur ${STEPS.length}`), h('.w-dots', { 'aria-hidden': 'true' }, STEPS.map((_, i) => h(i <= step ? 'i.on' : 'i'))))),
      h('.w-page', {}, h('h1', {}, title), h('p.muted', {}, help), content),
      h('footer', {}, step > 0 && h('button.pill', { onclick: () => go(step - 1) }, 'Précédent'),
        h('button.pill.w-skip', { onclick: () => box.close() }, again ? 'Fermer' : 'Passer'), done)))
    const first = box.querySelector('.w-card[aria-pressed=true]') ?? done
    first?.focus({ focusVisible: false })
  }

  const box = h('dialog.welcome', { 'aria-label': 'Réglage guidé', oncancel: e => { e.preventDefault(); if (step > 0) go(step - 1); else box.close() } })
  document.body.append(box)
  box.showModal()
  go(0)
  return new Promise(end => box.addEventListener('close', () => {
    const { returnValue } = box
    box.remove()
    if (!again) { state.user.welcome = false; api.welcomed().catch(() => {}) }
    if (returnValue === 'fini') toast("C'est réglé. Tout se change dans Paramètres, en haut à droite de l'accueil.")
    end()
  }))
}
