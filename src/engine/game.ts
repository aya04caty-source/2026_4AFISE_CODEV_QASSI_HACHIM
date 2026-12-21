import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Action, Seed, Simulation, Snapshot } from '@/domain/contracts'
import { createSimulation } from '@/domain/systems/simulation'

/**
 * Moteur de jeu côté client (M7).
 *
 * Le moteur ne contient aucune règle métier : il détient l'instance
 * `Simulation` du domaine et publie son `Snapshot` dans un store. Toute action
 * passe par `dispatch` ; une action refusée par le domaine (InvariantError) est
 * capturée pour l'interface sans corrompre la partie en cours.
 */

export interface GameState {
  readonly snapshot: Snapshot
  readonly error: string | null
}

export interface GameEngine {
  /** Store lisible par l'interface (hook Zustand côté React). */
  readonly store: StoreApi<GameState>
  getSnapshot(): Snapshot
  dispatch(action: Action): Snapshot
  advance(ticks: number): Snapshot
  reset(options?: { readonly seed?: Seed; readonly day?: number }): Snapshot
}

export interface GameEngineOptions {
  readonly seed: Seed
  readonly day?: number
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createGameEngine(options: GameEngineOptions): GameEngine {
  let day = options.day ?? 1
  let simulation: Simulation = createSimulation(options.seed, { day })
  const store = createStore<GameState>(() => ({
    snapshot: simulation.getSnapshot(),
    error: null,
  }))

  const publish = (snapshot: Snapshot, error: string | null = null): Snapshot => {
    store.setState({ snapshot, error })
    return snapshot
  }

  return {
    store,

    getSnapshot(): Snapshot {
      return store.getState().snapshot
    },

    dispatch(action: Action): Snapshot {
      try {
        return publish(simulation.dispatch(action))
      } catch (error) {
        const current = store.getState().snapshot
        store.setState({ error: errorMessage(error) })
        return current
      }
    },

    advance(ticks: number): Snapshot {
      const current = store.getState().snapshot
      if (ticks <= 0 || current.status !== 'running') return current
      try {
        return publish(simulation.advance(ticks))
      } catch (error) {
        store.setState({ error: errorMessage(error) })
        return current
      }
    },

    reset(resetOptions = {}): Snapshot {
      const seed = resetOptions.seed ?? store.getState().snapshot.seed
      day = resetOptions.day ?? day
      simulation = createSimulation(seed, { day })
      return publish(simulation.getSnapshot())
    },
  }
}
