import { describe, expect, it } from 'vitest'
import { deplacerBlocDans, ordreDuCasier, rangsFinaux } from './workout-order'

describe('ordreDuCasier', () => {
  it('trie par rang', () => {
    expect(ordreDuCasier([{ id: 'b', rang: 5 }, { id: 'a', rang: 1 }, { id: 'c', rang: 9 }])).toEqual(['a', 'b', 'c'])
  })
  it('place les ajouts (rang très grand) après les existants, dans leur ordre d’ajout', () => {
    expect(ordreDuCasier([{ id: 'x', rang: 1e9 + 1 }, { id: 'a', rang: 3 }, { id: 'w', rang: 1e9 }])).toEqual(['a', 'w', 'x'])
  })
  it('garde l’ordre d’entrée en cas d’égalité (rangs abîmés en base)', () => {
    expect(ordreDuCasier([{ id: 'a', rang: 2 }, { id: 'b', rang: 2 }, { id: 'c', rang: 2 }])).toEqual(['a', 'b', 'c'])
  })
})

describe('rangsFinaux', () => {
  const casiers = [['a1', 'a2'], ['b1', 'b2', 'b3'], [], ['hors1']]
  const rangs = rangsFinaux(casiers)

  it('ne produit aucun doublon', () => {
    const valeurs = [...rangs.values()]
    expect(new Set(valeurs).size).toBe(valeurs.length)
  })
  it('garde les mouvements d’un bloc contigus', () => {
    const b = ['b1', 'b2', 'b3'].map(id => rangs.get(id)!)
    expect(b).toEqual([b[0], b[0] + 1, b[0] + 2])
  })
  it('met le hors-bloc en dernier', () => {
    expect(rangs.get('hors1')).toBe(Math.max(...rangs.values()))
  })
  it('ne décale rien pour un bloc vide', () => {
    expect([...rangs.entries()]).toEqual([['a1', 0], ['a2', 1], ['b1', 2], ['b2', 3], ['b3', 4], ['hors1', 5]])
  })
  it('répare des rangs entrelacés : l’ordre ne dépend que des casiers', () => {
    // Avant : a1=0, b1=1, a2=2 (entrelacés). Après : bloc A d'un tenant.
    const r = rangsFinaux([ordreDuCasier([{ id: 'a1', rang: 0 }, { id: 'a2', rang: 2 }]), ordreDuCasier([{ id: 'b1', rang: 1 }])])
    expect([...r.entries()]).toEqual([['a1', 0], ['a2', 1], ['b1', 2]])
  })
})

describe('deplacerBlocDans', () => {
  // A et B dans PUSH, C et D dans PULL, E sans section.
  const sections: Record<string, string> = { A: 'PUSH', B: 'PUSH', C: 'PULL', D: 'PULL', E: '' }
  const sectionDe = (id: string) => sections[id]
  const ids = ['A', 'B', 'C', 'D', 'E']

  it('entre dans une section : prend celle du bloc au-dessus', () => {
    // E lâché entre C et D (zone 3).
    expect(deplacerBlocDans(ids, 'E', 3, sectionDe)).toEqual({ ids: ['A', 'B', 'C', 'E', 'D'], section: 'PULL' })
  })
  it('lâché tout en haut : prend celle du bloc en dessous', () => {
    expect(deplacerBlocDans(ids, 'C', 0, sectionDe)).toEqual({ ids: ['C', 'A', 'B', 'D', 'E'], section: 'PUSH' })
  })
  it('sortie vers le bas après un bloc sans section : plus de section', () => {
    expect(deplacerBlocDans(ids, 'A', 5, sectionDe)).toEqual({ ids: ['B', 'C', 'D', 'E', 'A'], section: '' })
  })
  it('reposé à sa place (zone juste avant ou juste après lui) : rien ne change', () => {
    expect(deplacerBlocDans(ids, 'C', 2, sectionDe)).toBeNull()
    expect(deplacerBlocDans(ids, 'C', 3, sectionDe)).toBeNull()
  })
  it('bloc inconnu : rien', () => {
    expect(deplacerBlocDans(ids, 'Z', 1, sectionDe)).toBeNull()
  })
})
