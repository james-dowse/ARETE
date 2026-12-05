import { describe, expect, it } from 'vitest'
import { annulationDeTour, tourCourantCircuit } from './session-undo'

// Un superset de trois stations, trois tours.
const bloc = [{ id: 'a', sets: 3 }, { id: 'b', sets: 3 }, { id: 'c', sets: 3 }]

describe('tourCourantCircuit', () => {
  it('ignore les stations déjà à leur cible (sinon le tour ne bouge plus)', () => {
    const court = [{ id: 'a', sets: 1 }, { id: 'b', sets: 3 }]
    expect(tourCourantCircuit(court, { a: 1, b: 1 })).toBe(1)
  })
  it('bloc vide : tour 0', () => {
    expect(tourCourantCircuit([], {})).toBe(0)
  })
})

describe('annulationDeTour', () => {
  it('tour entamé : revient au début du tour', () => {
    // Tour 2 entamé : a et b faits, c pas encore.
    expect(annulationDeTour(bloc, { a: 2, b: 2, c: 1 })).toEqual({ cible: 1, perdus: 2 })
  })
  it('tour tout juste bouclé : défait ce tour entier', () => {
    expect(annulationDeTour(bloc, { a: 2, b: 2, c: 2 })).toEqual({ cible: 1, perdus: 3 })
  })
  it('bloc fini : défait le dernier tour', () => {
    expect(annulationDeTour(bloc, { a: 3, b: 3, c: 3 })).toEqual({ cible: 2, perdus: 3 })
  })
  it('rien de fait : rien à perdre', () => {
    expect(annulationDeTour(bloc, {})).toEqual({ cible: 0, perdus: 0 })
  })
  it('premier tour entamé : revient à zéro', () => {
    expect(annulationDeTour(bloc, { a: 1 })).toEqual({ cible: 0, perdus: 1 })
  })
})
