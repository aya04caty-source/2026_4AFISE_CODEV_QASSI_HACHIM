import type { Centimes, Seed } from '@/domain/contracts'

/**
 * Configuration du harnais d'équilibrage M10 (PRD §11.2–11.3).
 *
 * Les stratégies sont des politiques déterministes : tous leurs seuils vivent
 * ici pour que l'équilibrage soit mesurable et reproductible, sans dépendre
 * du hasard ni de l'interface.
 */
export interface BalanceConfig {
  /** Nombre de graines simulées par défaut par le script `npm run balance`. */
  readonly defaultSeedCount: number
  /** Première graine de la série déterministe. */
  readonly baseSeed: Seed
  /** Écart entre deux graines de la série. */
  readonly seedStride: number
  readonly active: {
    /** Patience sous laquelle un patient est repriorisé en urgence 1. */
    readonly rescuePatienceThreshold: number
  }
  readonly prudent: {
    /** Patience sous laquelle un patient est repriorisé en urgence 1. */
    readonly rescuePatienceThreshold: number
    /** Un professionnel au-dessus de ce seuil n'est plus affecté (rotation). */
    readonly maxStaffFatigue: number
    /** Taille de file à partir de laquelle un renfort est appelé. */
    readonly backupQueueThreshold: number
    /** Trésorerie minimale conservée avant d'engager un renfort. */
    readonly backupMinCash: Centimes
    /** Trésorerie minimale conservée avant de payer une réparation. */
    readonly repairMinCash: Centimes
  }
}

export const BALANCE_CONFIG: BalanceConfig = {
  defaultSeedCount: 20,
  baseSeed: 20_261_222,
  seedStride: 104_729,
  active: {
    rescuePatienceThreshold: 20,
  },
  prudent: {
    rescuePatienceThreshold: 20,
    maxStaffFatigue: 65,
    backupQueueThreshold: 5,
    backupMinCash: 0,
    repairMinCash: 0,
  },
}
