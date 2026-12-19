import { describe, expect, it } from 'vitest'
import { appliquerEnchainement } from './superset'

const l = (sets: number, rest: number | null) => ({ sets, rest })

describe('appliquerEnchainement', () => {
  it('met le repos à 0 partout sauf sur le dernier mouvement du bloc', () => {
    const r = appliquerEnchainement([0, 0, 0], [l(3, 60), l(3, 60), l(3, 90)], () => true)
    expect(r.map(x => x.rest)).toEqual([0, 0, 90])
  })
  it('aligne les séries sur le premier mouvement du bloc', () => {
    const r = appliquerEnchainement([0, 0, 0], [l(4, 60), l(2, 60), l(3, 60)], () => true)
    expect(r.map(x => x.sets)).toEqual([4, 4, 4])
  })
  it('ne touche pas aux blocs classiques', () => {
    const lignes = [l(3, 60), l(2, 45), l(4, 30), l(4, 30)]
    const r = appliquerEnchainement([0, 0, 1, 1], lignes, b => b === 1)
    expect(r.slice(0, 2)).toEqual(lignes.slice(0, 2))
    expect(r.slice(2).map(x => x.rest)).toEqual([0, 30])
  })
  it('suit le nouveau dernier après un réordonnancement', () => {
    // Avant : [a, b] avec b dernier. Après : [b, a] — c'est a qui porte le repos.
    const r = appliquerEnchainement([0, 0], [l(3, 60), l(3, 45)], () => true)
    expect(r.map(x => x.rest)).toEqual([0, 45])
  })
  it('donne le repos du bloc au dernier quand le sien est nul', () => {
    const r = appliquerEnchainement([0, 0], [l(3, 60), l(3, 0)], () => true, () => 75)
    expect(r[1].rest).toBe(75)
  })
  it('ne modifie pas le tableau d’entrée (désactiver rend les repos d’avant)', () => {
    const lignes = [l(3, 60), l(3, 60)]
    appliquerEnchainement([0, 0], lignes, () => true)
    expect(lignes.map(x => x.rest)).toEqual([60, 60])
  })
  it('un seul mouvement : garde son repos', () => {
    expect(appliquerEnchainement([0], [l(3, 60)], () => true)[0].rest).toBe(60)
  })
})
