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

// Déplacer un bloc à la position `pos` (comptée AVANT le retrait, comme la
// zone de dépôt visée à l'écran). Renvoie le nouvel ordre et la section que
// prend le bloc, ou null s'il est reposé à sa place : rien ne doit changer,
// sinon le premier bloc d'une section saisi puis relâché en sortait.
//
// La section : celle du bloc AU-DESSUS de sa nouvelle place, le groupe qu'il
// prolonge ; lâché tout en haut, celle du bloc en dessous. Entre deux blocs
// d'une même section, les deux règles donnent la même.
export function deplacerBlocDans(
  ids: string[],
  blocId: string,
  pos: number,
  sectionDe: (id: string) => string,
): { ids: string[]; section: string } | null {
  const depuis = ids.indexOf(blocId)
  if (depuis === -1) return null
  const reste = ids.filter(id => id !== blocId)
  const vers = Math.max(0, Math.min(pos > depuis ? pos - 1 : pos, reste.length))
  if (vers === depuis) return null
  reste.splice(vers, 0, blocId)
  const voisin = vers > 0 ? reste[vers - 1] : reste[vers + 1]
  return { ids: reste, section: voisin ? sectionDe(voisin) : '' }
}
