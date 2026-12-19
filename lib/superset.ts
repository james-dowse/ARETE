// Règle d'un bloc enchaîné (superset), partagée par le générateur.
//
// Dans un superset on enchaîne les mouvements d'un tour sans pause : le repos
// de chaque mouvement vaut 0, sauf celui du DERNIER du bloc, qui est le repos
// avant le tour suivant. Et un tour fait passer tout le monde le même nombre
// de fois : toutes les lignes prennent les séries de la première.
//
// C'est la même règle que l'éditeur de fiche (handleToggleRegime,
// zeroRestExceptLast et le filet de sécurité de handleSave dans
// WorkoutDetailClient.tsx). Elle s'applique à l'AFFICHAGE et à l'ENVOI, jamais
// en écrasant l'état saisi : désactiver le superset rend donc à chaque
// mouvement le repos qu'il avait avant, et un réordonnancement fait du nouveau
// dernier celui qui porte le repos.

export interface LigneEnchainable { sets: number; rest: number | null }

/**
 * @param blocs    blocs[i] = indice du bloc de la ligne i (lignes d'un même
 *                 bloc dans leur ordre d'exécution, pas forcément contiguës)
 * @param lignes   séries et repos saisis, parallèles à `blocs`
 * @param enchaine dit si un bloc est en superset
 * @param reposDuBloc repos à donner au dernier mouvement d'un bloc enchaîné
 *                 quand le sien est absent ou nul (sinon le tour suivant
 *                 repartirait sans aucune pause)
 */
export function appliquerEnchainement<L extends LigneEnchainable>(
  blocs: number[],
  lignes: L[],
  enchaine: (bloc: number) => boolean,
  reposDuBloc: (bloc: number) => number | null = () => null,
): L[] {
  const parBloc = new Map<number, number[]>()
  blocs.forEach((b, i) => { if (!parBloc.has(b)) parBloc.set(b, []); parBloc.get(b)!.push(i) })
  const out = lignes.slice()
  for (const [b, idx] of parBloc) {
    if (!enchaine(b) || idx.length === 0) continue
    const series = lignes[idx[0]].sets
    const dernier = idx[idx.length - 1]
    for (const i of idx) {
      if (i === dernier) {
        const r = lignes[i].rest
        out[i] = { ...lignes[i], sets: series, rest: r ? r : (reposDuBloc(b) ?? r) }
      } else {
        out[i] = { ...lignes[i], sets: series, rest: 0 }
      }
    }
  }
  return out
}
