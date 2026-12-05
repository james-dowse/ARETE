'use client'
import { useEffect } from 'react'

// "YYYY-MM-DD" du lundi de la semaine, en composants LOCAUX — même calcul que
// le planning (app/(app)/planner/page.tsx), sinon on lirait une autre semaine.
function lundiLocal(): string {
  const d = new Date()
  const jour = d.getDay()
  d.setDate(d.getDate() + (jour === 0 ? -6 : 1 - jour))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Les séances planifiées cette semaine, disponibles sans réseau. Une séance
// jamais ouverte n'était pas en cache : en salle, sans réseau, elle ne se
// lançait pas. Pour chacune : la page de séance active (et les fichiers JS
// qu'elle charge), ses données et ses dernières performances. Le service worker
// met ces réponses en cache au passage (public/sw.js).
//
// Une fois par ouverture, après le chargement, jamais sur une connexion
// économe, et seulement la semaine en cours — pas toute la bibliothèque.
async function prechargerSemaine() {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData || !navigator.onLine) return
  if (sessionStorage.getItem('arete-prechargement')) return
  sessionStorage.setItem('arete-prechargement', '1')

  const res = await fetch(`/api/planner?weekStart=${lundiLocal()}`).catch(() => null)
  if (!res?.ok) return
  const { entries } = await res.json().catch(() => ({ entries: [] })) as { entries?: { workout?: { id?: string } }[] }
  const ids = [...new Set((entries ?? []).map(e => e.workout?.id).filter((x): x is string => !!x))]

  for (const id of ids) {
    const page = await fetch(`/workouts/${id}/active`, { headers: { 'x-arete-prechargement': '1' } }).catch(() => null)
    if (page?.ok) {
      // Les fichiers JS et CSS de l'écran de séance : sans eux, la page en cache
      // s'afficherait sans jamais devenir interactive.
      const html = await page.text()
      const fichiers = [...new Set(html.match(/\/_next\/static\/[^"'\s\\)]+/g) ?? [])]
      await Promise.all(fichiers.map(f => fetch(f).catch(() => null)))
    }
    await Promise.all([
      fetch(`/api/workouts/${id}`).catch(() => null),
      fetch(`/api/workouts/${id}/last-performance`).catch(() => null),
    ])
  }
}

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
      // Après l'activation du service worker (sinon rien n'est mis en cache)
      // et après l'affichage, pour ne rien retarder.
      navigator.serviceWorker.ready.then(() => {
        setTimeout(() => { prechargerSemaine().catch(() => {}) }, 4000)
      }).catch(() => {})
    }
  }, [])
  return null
}
