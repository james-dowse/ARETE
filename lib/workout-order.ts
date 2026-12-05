// Ordre des mouvements d'une séance à l'enregistrement de l'éditeur.
//
// Extrait de WorkoutDetailClient.tsx (handleSave) pour être testé : c'est là
// que les rangs s'étaient corrompus (doublons, blocs entrelacés), et la séance
// active, qui suit les rangs, sautait alors d'un bloc à l'autre.

export type Rangeable = { id: string; rang: number }

// L'ordre affiché dans un casier (un bloc, ou le hors-bloc) : tri par rang,
// les égalités gardant l'ordre d'entrée (tri stable).
export function ordreDuCasier(lignes: Rangeable[]): string[] {
  return [...lignes].sort((a, b) => a.rang - b.rang).map(l => l.id)
}

// Le rang FINAL de chaque mouvement : les casiers dans l'ordre donné (blocs,
// puis blocs créés pendant l'édition, puis le hors-bloc), et dans chacun
// l'ordre affiché. Numérotation continue à partir de 0 : aucun doublon, chaque
// bloc d'un seul tenant, et un bloc vide ne consomme aucun rang.
export function rangsFinaux(casiers: string[][]): Map<string, number> {
  const rangs = new Map<string, number>()
  let n = 0
  for (const ids of casiers) for (const id of ids) rangs.set(id, n++)
  return rangs
}
