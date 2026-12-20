import type { EquipmentKind, PatientMotive, Priority } from '@/domain/contracts'

/** Option pondérée : le tirage est proportionnel au `weight` de chaque entrée. */
export interface WeightedValue<T> {
  readonly value: T
  readonly weight: number
}

export interface ArrivalConfig {
  /**
   * Nombre attendu d'arrivées par heure d'ouverture, indexé depuis l'ouverture
   * (indice 0 = 8 h–9 h). Le pic 8 h–10 h est porté par les deux premiers créneaux.
   */
  readonly hourlyRates: readonly number[]
  /** La réputation (0–100) module le taux d'arrivée entre `minFactor` et `maxFactor`. */
  readonly reputation: {
    readonly minFactor: number
    readonly maxFactor: number
  }
  readonly age: {
    readonly min: number
    readonly max: number
  }
  /** Répartition des motifs de venue (catégories organisationnelles, jamais une pathologie). */
  readonly motives: readonly WeightedValue<PatientMotive>[]
  /** Priorité tirée selon le motif : une urgence légère passe avant un suivi non urgent. */
  readonly priorities: Readonly<Record<PatientMotive, readonly WeightedValue<Priority>[]>>
  /** Équipement tiré pour un motif `examen` (obligatoire pour créer le patient). */
  readonly examEquipment: readonly WeightedValue<EquipmentKind>[]
}

/**
 * Configuration par défaut du système d'arrivée (P1, docs/domain-model.md §5).
 *
 * Tous les réglages de fréquence et de répartition vivent ici : le code de
 * `arrivals.ts` ne contient aucun seuil métier en dur.
 */
export const ARRIVAL_CONFIG: ArrivalConfig = {
  hourlyRates: [7, 6, 4, 3, 3, 3, 2, 2],
  reputation: { minFactor: 0.5, maxFactor: 1.5 },
  age: { min: 18, max: 90 },
  motives: [
    { value: 'consultation', weight: 40 },
    { value: 'suivi_chronique', weight: 25 },
    { value: 'vaccination', weight: 15 },
    { value: 'examen', weight: 10 },
    { value: 'urgence_legere', weight: 10 },
  ],
  priorities: {
    consultation: [
      { value: 2, weight: 15 },
      { value: 3, weight: 40 },
      { value: 4, weight: 35 },
      { value: 5, weight: 10 },
    ],
    suivi_chronique: [
      { value: 1, weight: 5 },
      { value: 2, weight: 20 },
      { value: 3, weight: 40 },
      { value: 4, weight: 25 },
      { value: 5, weight: 10 },
    ],
    vaccination: [
      { value: 3, weight: 10 },
      { value: 4, weight: 50 },
      { value: 5, weight: 40 },
    ],
    examen: [
      { value: 2, weight: 15 },
      { value: 3, weight: 45 },
      { value: 4, weight: 30 },
      { value: 5, weight: 10 },
    ],
    urgence_legere: [
      { value: 1, weight: 55 },
      { value: 2, weight: 35 },
      { value: 3, weight: 10 },
    ],
  },
  examEquipment: [
    { value: 'ecg', weight: 50 },
    { value: 'echo', weight: 30 },
    { value: 'analyseur_biologie', weight: 20 },
  ],
}
