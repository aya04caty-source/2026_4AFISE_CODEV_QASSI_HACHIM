import type { Action, Seed, Simulation, Snapshot } from '@/domain/contracts'
import { advanceDay, applyDayAction, createDay } from '@/domain/systems/day'
import { DAY_CONFIG, type DayConfig } from '@/domain/systems/day.config'
import { buildSnapshot } from '@/domain/systems/day-snapshot'

/**
 * Façade `Simulation` du domaine (contrat `src/domain/contracts/`).
 *
 * Elle enveloppe la boucle pure de `day.ts` dans une petite cellule d'état
 * détenue par le moteur. Aucune dépendance navigateur : la même instance est
 * utilisable dans les tests headless, le store Zustand ou un script d'équilibrage.
 */
export interface SimulationOptions {
  readonly day?: number
  readonly config?: DayConfig
}

export function createSimulation(
  seed: Seed,
  options: SimulationOptions = {},
): Simulation {
  const config = options.config ?? DAY_CONFIG
  const day = options.day ?? 1
  let state = createDay(seed, { day, config })

  return {
    getSnapshot: (): Snapshot => buildSnapshot(state),
    dispatch(action: Action): Snapshot {
      state = applyDayAction(state, action, config)
      return buildSnapshot(state)
    },
    advance(ticks: number): Snapshot {
      state = advanceDay(state, ticks, config)
      return buildSnapshot(state)
    },
  }
}
