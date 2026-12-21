import { useStore } from 'zustand'
import { createGameEngine, type GameState } from '@/engine/game'

/** Graine par défaut de la journée de démonstration (rejouable à l'identique). */
export const DEFAULT_SEED = 20261201

/** Instance unique du moteur pour l'application (une partie = une journée en M7). */
export const gameEngine = createGameEngine({ seed: DEFAULT_SEED, day: 1 })

/** Hook React : sélectionne une tranche de l'état du moteur. */
export function useGameStore<T>(selector: (state: GameState) => T): T {
  return useStore(gameEngine.store, selector)
}
