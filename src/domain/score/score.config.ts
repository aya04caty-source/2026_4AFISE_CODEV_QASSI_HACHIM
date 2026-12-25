import type { Grade, ScoreConfig } from '@/domain/contracts'

/**
 * Configuration du score (PRD §6).
 *
 * Les seuils sont des données : aucun palier n'est codé en dur dans le calcul.
 * Les valeurs monétaires sont exprimées en centimes, comme `KpiView.cash` et
 * `KpiView.dayResult`.
 */
export const SCORE_CONFIG = {
  weights: {
    acces: 0.2,
    qualite: 0.25,
    satisfaction: 0.2,
    viabilite: 0.2,
    bien_etre: 0.15,
  },
  penalties: {
    negligence: { threshold: 30, factor: 0.8 },
    defaillance: { threshold: 15, factor: 0.6 },
  },
  thresholds: {
    attenteMoyenne: [
      [10, 100],
      [20, 75],
      [30, 50],
      [45, 25],
      [60, 0],
    ],
    tauxAbandon: [
      [0, 100],
      [0.05, 80],
      [0.1, 60],
      [0.2, 30],
      [0.3, 0],
    ],
    tauxErreur: [
      [0, 100],
      [0.02, 90],
      [0.05, 75],
      [0.1, 50],
      [0.15, 25],
      [0.2, 0],
    ],
    satisfaction: [
      [0, 0],
      [50, 50],
      [70, 70],
      [100, 100],
    ],
    // M10 : paliers recalibrés sur les montants réels d'une journée
    // (recettes ~ 700–1 500 €, trésorerie initiale 10 000 €). Sans cela,
    // les leviers payants (renfort, réparation) n'avaient aucun poids.
    margeJour: [
      [-500000, 0],
      [0, 50],
      [50000, 65],
      [100000, 80],
      [150000, 100],
    ],
    tresorerie: [
      [-500000, 0],
      [0, 40],
      [500000, 60],
      [1000000, 80],
      [1500000, 100],
    ],
    fatigue: [
      [0, 100],
      [30, 90],
      [50, 70],
      [80, 30],
      [100, 0],
    ],
    // Temps moyen (minutes) de retour à la normale après le pic d'un événement.
    resilience: [
      [0, 100],
      [10, 95],
      [20, 85],
      [30, 75],
      [60, 50],
      [120, 25],
      [240, 0],
    ],
    // Dépenses exceptionnelles de la journée : 1 réparation = 200 €, 1 renfort = 500 €.
    budgetUrgence: [
      [0, 100],
      [20000, 100],
      [50000, 75],
      [100000, 40],
      [150000, 0],
    ],
    // Échecs au contrôle surprise : 0, 1 ou 2 non-conformités majeures.
    nonConformites: [
      [0, 100],
      [1, 40],
      [2, 0],
    ],
  },
} as const satisfies ScoreConfig

/** Paliers de la note finale A–E. */
export const GRADE_THRESHOLDS: readonly { readonly min: number; readonly grade: Grade }[] = [
  { min: 85, grade: 'A' },
  { min: 70, grade: 'B' },
  { min: 55, grade: 'C' },
  { min: 40, grade: 'D' },
  { min: 0, grade: 'E' },
]

/** Seuil sous lequel la journée reçoit le titre `journee_noire` (PRD §8.2). */
export const TITLE_CONFIG = {
  journeeNoireThreshold: 40,
  /**
   * Profil de référence du scénario (PRD §8.2) : chaque groupe de piliers est
   * comparé à cette base, et le titre récompense le plus fort écart positif.
   */
  reference: {
    chef_orchestre: 70,
    as_imprevu: 70,
    champion_patients: 70,
    gardien_equipe: 70,
    gestionnaire_prudent: 70,
  },
} as const
