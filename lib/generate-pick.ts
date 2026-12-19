// Tirage aléatoire de mouvements sans doublon, ni dans un bloc ni dans la séance.
//
// Extrait de app/api/generate/route.ts pour être testé. Avant, chaque bloc
// piochait dans son propre pool : deux blocs aux filtres proches (Core, puis
// Complet) pouvaient sortir le même mouvement, et un ajout aléatoire à un bloc
// pouvait reprendre un mouvement déjà présent ailleurs dans la séance.

export function melanger<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Tire jusqu'à `count` mouvements de `pool` qui ne sont pas dans `deja`, et les
// ajoute à `deja` (partagé entre les blocs d'une même génération). Un pool trop
// petit donne MOINS de mouvements, jamais un doublon : l'écran le signale.
export function tirerSansDoublon<T extends { id: string }>(
  pool: T[],
  count: number,
  deja: Set<string>,
  rand: () => number = Math.random,
): T[] {
  const libres = melanger(pool.filter(m => !deja.has(m.id)), rand)
  const tires: T[] = []
  for (const m of libres) {
    if (tires.length >= count) break
    // Un même id présent deux fois dans le pool ne doit pas passer deux fois.
    if (deja.has(m.id)) continue
    deja.add(m.id)
    tires.push(m)
  }
  return tires
}
