'use strict'
// Fin de l'abonnement. Chargé par la page, et par les tests.

/** On prévient à partir de ce nombre de jours. */
const EXPIRY_WARNING = 7

/** Jours entiers avant la fin, 0 le dernier jour ; null pour un abonnement sans fin. */
function daysLeft(expiresAt, now) {
  if (!expiresAt) return null
  const day = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000 }
  return day(expiresAt) - day(now)
}

const inDays = days => (days < 0 ? 'terminé' : days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : `dans ${days} jours`)

if (typeof module !== 'undefined') module.exports = { EXPIRY_WARNING, daysLeft, inDays }
