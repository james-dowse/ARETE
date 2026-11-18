import { describe, it, expect } from 'vitest'
import { buildSteps, previousStep } from './session-steps'

const superset = { circuit: true, movements: [{ id: 'A', sets: 3 }, { id: 'B', sets: 3 }] }
const lineaire = { circuit: false, movements: [{ id: 'C', sets: 2 }, { id: 'D', sets: 2 }] }
const steps = buildSteps([superset, lineaire])
const label = (s: { wmId: string; set: number }) => `${s.wmId}${s.set + 1}`

describe('buildSteps — l’ordre réel des séries', () => {
  it('un superset tourne par tours, un bloc ordinaire enchaîne les séries', () => {
    expect(steps.map(label)).toEqual(['A1', 'B1', 'A2', 'B2', 'A3', 'B3', 'C1', 'C2', 'D1', 'D2'])
  })
  it('un mouvement à moins de séries sort du tour où il a fini', () => {
    const s = buildSteps([{ circuit: true, movements: [{ id: 'A', sets: 1 }, { id: 'B', sets: 2 }] }])
    expect(s.map(label)).toEqual(['A1', 'B1', 'B2'])
  })
})

describe('previousStep — « Précédent » recule d’une série', () => {
  it('dans un superset, de B vers A du même tour, sans rien perdre d’autre', () => {
    // tour 2 : A2 fait, on est sur B2
    expect(previousStep(steps, { A: 2, B: 1 }, 'B')).toEqual({ wmId: 'A', undo: true })
  })
  it('au début d’un tour, vers la dernière station du tour précédent', () => {
    // tour 1 bouclé, on est sur A2 (pendant le repos par exemple)
    expect(previousStep(steps, { A: 1, B: 1 }, 'A')).toEqual({ wmId: 'B', undo: true })
  })
  it('dans un bloc ordinaire, la série précédente du même mouvement', () => {
    expect(previousStep(steps, { A: 3, B: 3, C: 1 }, 'C')).toEqual({ wmId: 'C', undo: true })
  })
  it('au premier mouvement d’un bloc, la dernière série du bloc d’avant', () => {
    expect(previousStep(steps, { A: 3, B: 3, C: 2 }, 'D')).toEqual({ wmId: 'C', undo: true })
  })
  it('séance terminée : la toute dernière série', () => {
    expect(previousStep(steps, { A: 3, B: 3, C: 2, D: 2 }, null)).toEqual({ wmId: 'D', undo: true })
  })
  it('un mouvement sauté se retrouve sans rien décocher', () => {
    // C sauté par « Suivant », on est sur D
    expect(previousStep(steps, { A: 3, B: 3, C: 0 }, 'D')).toEqual({ wmId: 'C', undo: false })
  })
  it('début de séance : rien avant', () => {
    expect(previousStep(steps, {}, 'A')).toBeNull()
  })
})
