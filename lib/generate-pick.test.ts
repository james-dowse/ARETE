import { describe, expect, it } from 'vitest'
import { tirerSansDoublon } from './generate-pick'

const mv = (...ids: string[]) => ids.map(id => ({ id }))

describe('tirerSansDoublon', () => {
  it('aucun doublon dans un bloc, même si le pool en contient', () => {
    const t = tirerSansDoublon(mv('a', 'a', 'b', 'b', 'c'), 5, new Set())
    expect(new Set(t.map(m => m.id)).size).toBe(t.length)
    expect(t).toHaveLength(3)
  })

  it('aucun doublon entre deux blocs de la même séance', () => {
    const deja = new Set<string>()
    const b1 = tirerSansDoublon(mv('a', 'b', 'c'), 2, deja)
    const b2 = tirerSansDoublon(mv('a', 'b', 'c', 'd'), 2, deja)
    const ids = [...b1, ...b2].map(m => m.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('pool épuisé : moins de mouvements plutôt qu’un doublon', () => {
    const deja = new Set(['a', 'b'])
    expect(tirerSansDoublon(mv('a', 'b', 'c'), 3, deja).map(m => m.id)).toEqual(['c'])
  })

  it('ignore les mouvements déjà présents dans la séance', () => {
    expect(tirerSansDoublon(mv('a', 'b'), 2, new Set(['a'])).map(m => m.id)).toEqual(['b'])
  })
})
