'use strict'
// Sous Windows, une fenêtre ajoutée dans celle de l'app passe derrière la page : il faut la remonter à la main.

let api
/** Fonctions de Windows ; null si elles ne se chargent pas. */
function user32() {
  if (api !== undefined) return api
  try {
    const lib = require('koffi').load('user32.dll')
    api = {
      find: lib.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 name, str16 title)'),
      enable: lib.func('bool __stdcall EnableWindow(intptr_t window, bool on)'),
      place: lib.func('bool __stdcall SetWindowPos(intptr_t window, intptr_t after, int x, int y, int w, int h, uint32_t flags)'),
    }
  } catch (e) {
    console.error('vidéo intégrée impossible', e.message)
    api = null
  }
  return api
}

/** La vidéo peut-elle s'afficher dans la fenêtre de l'app ? */
const canEmbed = () => process.platform !== 'win32' || user32() !== null

const KEEP = 0x0001 | 0x0002 | 0x0010 // ni taille, ni position, ni activation

/** Met la vidéo au-dessus de la page et lui donne la souris ; faux si elle n'est pas encore là. */
function raise(wid) {
  if (process.platform !== 'win32') return true
  const video = user32()?.find(Number(wid), 0, 'mpv', null)
  if (!video) return false
  user32().enable(video, true) // mpv la désactive : les clics iraient à la page
  return user32().place(video, 0, 0, 0, 0, 0, KEEP)
}

module.exports = { canEmbed, raise }
