import { useStore } from 'zustand'
import { createGameEngine, type GameState, type GameStorage } from '@/engine/game'

/** Graine par défaut de la journée de démonstration (rejouable à l'identique). */
export const DEFAULT_SEED = 20261201

/** Clé de sauvegarde de la campagne en cours (état complet + graine). */
export const STORAGE_KEY = 'clinique-sous-pression:campagne:v1'

/**
 * Persistance `localStorage` côté navigateur uniquement (ADR-0002, ADR-0006).
 * Le serveur Next ne connaît pas `window` ; la restauration est déclenchée
 * après le montage pour éviter tout écart d'hydratation.
 */
const browserStorage: GameStorage | undefined =
  typeof window === 'undefined'
    ? undefined
    : {
        load: () => {
          try {
            return window.localStorage.getItem(STORAGE_KEY)
          } catch {
            return null
          }
        },
        save: (value) => {
          try {
            window.localStorage.setItem(STORAGE_KEY, value)
          } catch {
            // Quota dépassé ou stockage désactivé : la partie reste jouable en mémoire.
          }
        },
      }

/** Instance unique du moteur pour l'application (une partie = une campagne M9). */
export const gameEngine = createGameEngine({
  seed: DEFAULT_SEED,
  day: 1,
  ...(browserStorage === undefined ? {} : { storage: browserStorage }),
})

/** Hook React : sélectionne une tranche de l'état du moteur. */
export function useGameStore<T>(selector: (state: GameState) => T): T {
  return useStore(gameEngine.store, selector)
}
