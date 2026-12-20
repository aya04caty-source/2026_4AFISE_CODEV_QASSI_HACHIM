import type { Minutes, PatientMotive } from '@/domain/contracts'
import { FATIGUE_RISK_THRESHOLD } from '@/domain/entities/staff'

/** Facteur linéaire entre une valeur 0 et une valeur 100. */
export interface FactorRange {
  readonly atZero: number
  readonly atHundred: number
}

export interface ConsultationErrorConfig {
  /** Risque de base à compétence nulle, avant modulation. */
  readonly baseProbability: number
  /** Part du risque de base supprimée par une compétence de 100. */
  readonly competenceReduction: number
  /** Pente du facteur de fatigue : 1 + slope × (fatigue / 100). */
  readonly fatigueSlope: number
  /** Seuil de fatigue à partir duquel le risque est fortement augmenté. */
  readonly highFatigueThreshold: number
  readonly highFatigueMultiplier: number
  /** Multiplicateur appliqué à une consultation écourtée. */
  readonly shortenedMultiplier: number
  readonly maxProbability: number
}

export interface ConsultationConfig {
  /** Durées de référence par motif (docs/domain-model.md §5.1). */
  readonly baseDurationMinutes: Readonly<Record<PatientMotive, Minutes>>
  /** Facteur de durée selon la vitesse du professionnel. */
  readonly speedFactor: FactorRange
  /** Facteur de durée selon la fatigue du professionnel. */
  readonly fatigueFactor: FactorRange
  /** Part de la durée conservée quand la consultation est écourtée. */
  readonly shortenedDurationFactor: number
  readonly minimumDurationMinutes: Minutes
  readonly error: ConsultationErrorConfig
}

/**
 * Configuration par défaut du cycle de consultation (P5, docs/domain-model.md §5).
 *
 * Les durées de base et tous les coefficients de qualité vivent ici : le code de
 * `consultation.ts` ne contient aucun seuil métier en dur.
 */
export const CONSULTATION_CONFIG: ConsultationConfig = {
  baseDurationMinutes: {
    consultation: 15,
    suivi_chronique: 20,
    vaccination: 10,
    examen: 15,
    urgence_legere: 20,
  },
  speedFactor: { atZero: 1, atHundred: 0.5 },
  fatigueFactor: { atZero: 1, atHundred: 1.5 },
  shortenedDurationFactor: 0.5,
  minimumDurationMinutes: 1,
  error: {
    baseProbability: 0.08,
    competenceReduction: 0.75,
    fatigueSlope: 0.5,
    highFatigueThreshold: FATIGUE_RISK_THRESHOLD,
    highFatigueMultiplier: 3,
    shortenedMultiplier: 2,
    maxProbability: 0.9,
  },
}
