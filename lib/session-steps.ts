// L'ordre réel d'une séance, série par série — ce que « Précédent » remonte.
//
// Une séance n'est pas une suite de mouvements mais une suite de SÉRIES :
//  - bloc ordinaire : A1 A2 A3, puis B1 B2 B3 (toutes les séries d'un mouvement) ;
//  - bloc enchaîné (superset, circuit, dropset) : tour 1 = A1 B1 C1, tour 2 =
//    A2 B2 C2… Un mouvement qui a moins de séries sort du tour où il a fini.
//
// « Précédent » remontait la liste des MOUVEMENTS : dans un superset il visait
// le mouvement d'avant dans l'ordre du bloc (pas la station d'avant dans le
// tour), le remettait à zéro, et la porte d'ordre du circuit le refusait
// aussitôt — le bouton semblait ne rien faire, ou effaçait des séries.

export interface StepMovement { id: string; sets?: number | null }
export interface StepGroup { circuit: boolean; movements: StepMovement[] }
export interface Step { wmId: string; set: number }   // set : 0 = première série

const target = (m: StepMovement) => m.sets ?? 3

export function buildSteps(groups: StepGroup[]): Step[] {
  const out: Step[] = []
  for (const g of groups) {
    if (g.circuit) {
      const rounds = Math.max(0, ...g.movements.map(target))
      for (let r = 0; r < rounds; r++) for (const m of g.movements) if (r < target(m)) out.push({ wmId: m.id, set: r })
    } else {
      for (const m of g.movements) for (let s = 0; s < target(m); s++) out.push({ wmId: m.id, set: s })
    }
  }
  return out
}

// L'étape où l'on se trouve : la prochaine série du mouvement courant. Sans
// mouvement courant (tout est fait), on est après la dernière étape.
function positionOf(steps: Step[], done: Record<string, number>, currentId: string | null): number {
  if (!currentId) return steps.length
  const d = done[currentId] ?? 0
  const exact = steps.findIndex(s => s.wmId === currentId && s.set === d)
  if (exact >= 0) return exact
  // Mouvement déjà complet sous le curseur : juste après sa dernière série.
  let last = -1
  steps.forEach((s, i) => { if (s.wmId === currentId) last = i })
  return last >= 0 ? last + 1 : steps.length
}

// Où mène « Précédent » depuis la position courante.
//  - undo: true  → la série juste avant était validée : on la décoche et on y
//                  retourne pour la refaire (ses saisies restent).
//  - undo: false → la série juste avant n'a jamais été faite (mouvement sauté
//                  par « Suivant ») : on y retourne sans rien décocher.
//  - null        → début de séance, rien avant.
export function previousStep(steps: Step[], done: Record<string, number>, currentId: string | null): { wmId: string; undo: boolean } | null {
  for (let j = positionOf(steps, done, currentId) - 1; j >= 0; j--) {
    const { wmId, set } = steps[j]
    const d = done[wmId] ?? 0
    // Seule la DERNIÈRE série validée d'un mouvement se décoche sans laisser de trou.
    if (d === set + 1) return { wmId, undo: true }
    if (d <= set && wmId !== currentId) return { wmId, undo: false }
  }
  return null
}
