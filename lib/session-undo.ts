// Annuler dans un bloc enchaîné (superset, circuit, dropset) pendant la séance.
//
// Extrait de app/(app)/workouts/[id]/active/page.tsx (handleUndo) pour être
// testé. L'unité d'un bloc enchaîné est le TOUR, pas la station : décocher une
// seule station laissait les autres verrouillées par la porte d'ordre, sans un
// mot. On défait donc le tour entier.

export type Station = { id: string; sets?: number | null }

// Le tour en cours d'un bloc enchaîné : le minimum des séries faites parmi les
// stations qui n'ont pas atteint leur cible. Si toutes y sont, le minimum du
// bloc. Voir le commentaire au point d'appel dans active/page.tsx : le minimum
// brut sur toutes les stations rendait la séance impossible à terminer.
export function tourCourantCircuit(blocMovs: Station[], done: Record<string, number>): number {
  const enCours = blocMovs.filter(m => (done[m.id] ?? 0) < (m.sets ?? 3))
  const base = enCours.length > 0 ? enCours : blocMovs
  // Math.min() sans argument vaut Infinity : un bloc vide n'ouvre aucun tour.
  if (base.length === 0) return 0
  return Math.min(...base.map(m => done[m.id] ?? 0))
}

// Jusqu'où ramener chaque station, et combien de séries validées cela efface.
// Un tour entamé se défait jusqu'à son début ; un tour tout juste bouclé se
// défait d'un cran de plus, sinon « annuler » ne ferait rien.
export function annulationDeTour(blocMovs: Station[], done: Record<string, number>): { cible: number; perdus: number } {
  const tour = tourCourantCircuit(blocMovs, done)
  const entame = blocMovs.some(m => (done[m.id] ?? 0) > tour)
  const cible = entame ? tour : Math.max(0, tour - 1)
  const perdus = blocMovs.reduce((n, m) => n + Math.max(0, (done[m.id] ?? 0) - cible), 0)
  return { cible, perdus }
}
