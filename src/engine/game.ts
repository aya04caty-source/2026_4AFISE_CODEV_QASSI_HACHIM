import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Action, Seed, Snapshot } from '@/domain/contracts'
import {
  createCampaignSimulation,
  deserializeCampaignState,
  serializeCampaignState,
  type CampaignSimulation,
} from '@/domain/systems/campaign'

/**
 * Moteur de jeu côté client (M7–M9).
 *
 * Le moteur ne contient aucune règle métier : il détient l'instance
 * `Simulation` de campagne du domaine et publie son `Snapshot` dans un store.
 * Toute action passe par `dispatch` ; une action refusée par le domaine
 * (InvariantError) est capturée pour l'interface sans corrompre la partie.
 */

export interface GameState {
  readonly snapshot: Snapshot
  readonly error: string | null
}

/** Adaptateur de persistance locale (injecté par l'application, absent des tests). */
export interface GameStorage {
  load(): string | null
  save(value: string): void
}

export interface GameEngine {
  /** Store lisible par l'interface (hook Zustand côté React). */
  readonly store: StoreApi<GameState>
  getSnapshot(): Snapshot
  dispatch(action: Action): Snapshot
  advance(ticks: number): Snapshot
  reset(options?: { readonly seed?: Seed; readonly day?: number }): Snapshot
  /** Restaure la campagne sauvegardée dans le stockage, si elle est valide. */
  restoreSaved(): boolean
}

export interface GameEngineOptions {
  readonly seed: Seed
  readonly day?: number
  readonly storage?: GameStorage
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createGameEngine(options: GameEngineOptions): GameEngine {
  let day = options.day ?? 1
  let simulation: CampaignSimulation = createCampaignSimulation(options.seed, { startDay: day })
  const store = createStore<GameState>(() => ({
    snapshot: simulation.getSnapshot(),
    error: null,
  }))

  const publish = (snapshot: Snapshot, error: string | null = null): Snapshot => {
    store.setState({ snapshot, error })
    return snapshot
  }

  const persist = (): void => {
    if (options.storage === undefined) return
    try {
      options.storage.save(serializeCampaignState(simulation.getState()))
    } catch {
      // Une sauvegarde locale indisponible (quota, navigation privée) ne doit
      // jamais interrompre la partie en cours.
    }
  }

  return {
    store,

    getSnapshot(): Snapshot {
      return store.getState().snapshot
    },

    dispatch(action: Action): Snapshot {
      try {
        const snapshot = simulation.dispatch(action)
        persist()
        return publish(snapshot)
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
        const snapshot = simulation.advance(ticks)
        persist()
        return publish(snapshot)
      } catch (error) {
        store.setState({ error: errorMessage(error) })
        return current
      }
    },

    reset(resetOptions = {}): Snapshot {
      const seed = resetOptions.seed ?? store.getState().snapshot.seed
      day = resetOptions.day ?? day
      simulation = createCampaignSimulation(seed, { startDay: day })
      persist()
      return publish(simulation.getSnapshot())
    },

    restoreSaved(): boolean {
      if (options.storage === undefined) return false
      try {
        const saved = options.storage.load()
        if (saved === null || saved.length === 0) return false
        const restored = deserializeCampaignState(saved)
        simulation = createCampaignSimulation(restored.seed, {
          startDay: restored.dayState.day,
        })
        const snapshot = simulation.restore(restored)
        day = restored.dayState.day
        publish(snapshot)
        return true
      } catch {
        // Sauvegarde corrompue ou incompatible : on conserve la nouvelle campagne.
        return false
      }
    },
  }
}
