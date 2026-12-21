import type { CampaignFailureKind, Centimes, Minutes } from '@/domain/contracts'
import { EVENTS_CONFIG } from '@/domain/events/events.config'

/**
 * Configuration de la campagne de cinq journées (M9, PRD §3 et §6.4–6.6).
 *
 * Tous les seuils d'échec, la formule du bonus de progression et la
 * transmission d'état sont des données : `campaign.ts` ne contient aucun seuil
 * métier en dur.
 */
export interface CampaignConfig {
  /** Nombre de journées liées de la campagne (lundi → vendredi). */
  readonly dayCount: number
  /** Écart de graine entre deux journées pour décorréler leurs flux PRNG. */
  readonly daySeedStride: number
  /** Note maximale de la campagne (IPC moyen + bonus, plafonné). */
  readonly maxScore: number
  /** Seuil strict de faillite : trésorerie inférieure à cette valeur. */
  readonly bankruptcyThreshold: Centimes
  readonly teamCollapse: {
    readonly fatigueThreshold: number
    readonly resignationsToFail: number
  }
  readonly scandal: {
    /** Taux d'erreurs strictement supérieur à ce seuil pendant N jours consécutifs. */
    readonly errorRateThreshold: number
    readonly consecutiveDays: number
  }
  readonly agreementWithdrawal: {
    readonly majorNonConformitiesToFail: number
  }
  readonly progressionBonus: {
    readonly maxBonus: number
    /** Gain d'IPC (dernier − premier) qui donne le bonus maximal. */
    readonly improvementForMaxBonus: number
  }
  readonly carryOver: {
    /** Indisponibilité par défaut d'un équipement cassé sans échéance connue. */
    readonly brokenRepairMinutes: Minutes
  }
  readonly failureMessages: Readonly<Record<CampaignFailureKind, string>>
}

export const CAMPAIGN_CONFIG: CampaignConfig = {
  dayCount: 5,
  daySeedStride: 7_919,
  maxScore: 100,
  bankruptcyThreshold: -500_000,
  teamCollapse: {
    fatigueThreshold: 80,
    resignationsToFail: 2,
  },
  scandal: {
    errorRateThreshold: 0.15,
    consecutiveDays: 2,
  },
  agreementWithdrawal: {
    majorNonConformitiesToFail: 3,
  },
  progressionBonus: {
    maxBonus: 5,
    improvementForMaxBonus: 20,
  },
  carryOver: {
    brokenRepairMinutes: EVENTS_CONFIG.definitions.panne_equipement.durationMinutes,
  },
  failureMessages: {
    faillite:
      'Les dépenses (renforts, réparations, salles ouvertes) ont fait passer la trésorerie sous le seuil de faillite : le cabinet ne peut plus payer ses charges.',
    effondrement_equipe:
      "Deux professionnels ont démissionné d'épuisement : les cadences et le manque de pauses ont vidé l'équipe.",
    scandale:
      "Le taux d'erreurs est resté au-dessus de 15 % deux journées consécutives : les consultations écourtées ou confiées à une équipe épuisée ont nourri le scandale.",
    retrait_agrement:
      "Trois contrôles surprise ont relevé une non-conformité majeure (attente excessive, pauses non prises, salle saturée) : l'agrément est retiré.",
  },
}
