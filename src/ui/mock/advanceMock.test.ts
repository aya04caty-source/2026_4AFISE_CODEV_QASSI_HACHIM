import { describe, expect, it } from 'vitest'
import { advanceMock } from './advanceMock'
import {
  createMockWorld,
  DAY_LENGTH_MINUTES,
  WAITING_CAPACITY,
} from './world'

/**
 * Le mock doit être **déterministe** : c'est ce qui garantit que l'interface
 * affiche un état stable pour une graine donnée (condition pour déboguer une
 * scène vue à l'écran).
 */
describe('mock — déterminisme', () => {
  it('produit un état identique pour une même graine', () => {
    const first = advanceMock(createMockWorld(42), 200)
    const second = advanceMock(createMockWorld(42), 200)

    expect(first.snapshot).toEqual(second.snapshot)
  })

  it('produit des états différents pour des graines différentes', () => {
    const first = advanceMock(createMockWorld(1), 200)
    const second = advanceMock(createMockWorld(2), 200)

    expect(first.snapshot.patients.length).toBeGreaterThan(0)
    expect(first.snapshot.patients.length).not.toBe(second.snapshot.patients.length)
  })

  it('avance d’un tick à la fois de façon équivalente à un saut global', () => {
    let incremental = createMockWorld(7)
    for (let index = 0; index < 120; index += 1) {
      incremental = advanceMock(incremental, 1)
    }

    const bulk = advanceMock(createMockWorld(7), 120)

    expect(incremental.snapshot.tick).toBe(120)
    expect(bulk.snapshot.tick).toBe(120)
    expect(incremental.snapshot).toEqual(bulk.snapshot)
  })
})

describe('mock — parcours patient', () => {
  it('fait entrer des patients et en traite au moins un sur une matinée', () => {
    const world = advanceMock(createMockWorld(20261201), 240)

    expect(world.snapshot.patients.length).toBeGreaterThan(0)
    expect(world.snapshot.kpis.patientsSeen).toBeGreaterThan(0)
    expect(world.snapshot.kpis.cash).toBeGreaterThan(0)
  })

  it('ne dépasse jamais la capacité de la salle d’attente pendant toute la journée', () => {
    const seeds = [1, 2, 3, 7, 42, 20261201]

    for (const seed of seeds) {
      let world = createMockWorld(seed)

      for (let minute = 1; minute <= DAY_LENGTH_MINUTES; minute += 1) {
        world = advanceMock(world, 1)

        const waiting = world.snapshot.patients.filter(
          (patient) => patient.phase === 'waiting',
        )

        expect(
          waiting.length,
          `Capacité dépassée à la minute ${minute} avec la graine ${seed}`,
        ).toBeLessThanOrEqual(WAITING_CAPACITY)

        expect(world.snapshot.kpis.patientsWaiting).toBe(waiting.length)

        expect(world.snapshot.queue).toHaveLength(waiting.length)
      }
    }
  })

  it('termine la journée au bout de 480 minutes', () => {
    const world = advanceMock(createMockWorld(3), 500)

    expect(world.snapshot.status).toBe('ended')
    expect(world.snapshot.minutesOfDay).toBe(480)
  })
})
