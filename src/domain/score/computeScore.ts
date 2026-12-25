import type {
  Centimes,
  Grade,
  KpiView,
  Minutes,
  PillarScore,
  ScoreBreakdown,
  ScoreConfig,
  ScorePillar,
  TitleId,
} from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { GRADE_THRESHOLDS, SCORE_CONFIG, TITLE_CONFIG } from '@/domain/score/score.config'

/**
 * Calcul de l'IPC (PRD §6).
 *
 * Chaque indicateur est normalisé par des paliers explicites et interpolés
 * linéairement. Les cinq piliers sont ensuite moyennés avec les poids de la
 * configuration, puis multipliés par la pénalité de négligence éventuelle.
 * La fonction est pure : elle ne modifie ni les KPI ni la configuration.
 */

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function assertFinite(value: number, field: string): void {
  if (!Number.isFinite(value)) {
    throw new InvariantError(`${field} invalide : ${value}`)
  }
}

function thresholdFor(
  config: ScoreConfig,
  key: string,
): readonly (readonly [number, number])[] {
  const thresholds = config.thresholds[key]
  if (thresholds === undefined) {
    throw new InvariantError(`Paliers de score manquants : ${key}`)
  }
  return thresholds
}

/**
 * Normalise une valeur par paliers `[entrée, note]`, avec interpolation linéaire.
 * En dehors des bornes, la première ou la dernière note s'applique.
 */
export function normalize(
  value: number,
  thresholds: readonly (readonly [number, number])[],
): number {
  assertFinite(value, 'Valeur à normaliser')
  if (thresholds.length < 2) {
    throw new InvariantError('Un barème de score exige au moins deux paliers.')
  }

  const first = thresholds[0]
  const last = thresholds[thresholds.length - 1]
  if (first === undefined || last === undefined) {
    throw new InvariantError('Barème de score incomplet.')
  }

  for (let index = 0; index < thresholds.length; index += 1) {
    const point = thresholds[index]
    if (point === undefined) {
      throw new InvariantError('Barème de score incomplet.')
    }
    const [input, note] = point
    if (!Number.isFinite(input) || !Number.isFinite(note)) {
      throw new InvariantError(`Palier de score invalide : ${input} → ${note}`)
    }
    if (note < 0 || note > 100) {
      throw new InvariantError(`Note de palier hors de [0, 100] : ${note}`)
    }
    if (index > 0) {
      const previous = thresholds[index - 1]
      if (previous === undefined || input <= previous[0]) {
        throw new InvariantError('Les entrées des paliers doivent être strictement croissantes.')
      }
    }
  }

  if (value <= first[0]) return first[1]
  if (value >= last[0]) return last[1]

  for (let index = 1; index < thresholds.length; index += 1) {
    const left = thresholds[index - 1]
    const right = thresholds[index]
    if (left === undefined || right === undefined) {
      throw new InvariantError('Barème de score incomplet.')
    }
    if (value <= right[0]) {
      const ratio = (value - left[0]) / (right[0] - left[0])
      return left[1] + ratio * (right[1] - left[1])
    }
  }

  return last[1]
}

/** Note A–E à partir de l'IPC final. */
export function gradeOf(total: number): Grade {
  assertFinite(total, 'IPC')
  for (const threshold of GRADE_THRESHOLDS) {
    if (total >= threshold.min) return threshold.grade
  }
  return 'E'
}

function buildPillar(value: number, weight: number, kpis: Record<string, number>): PillarScore {
  return { value: round1(value), weight, kpis }
}

/** Mesures brutes de la journée servant aux titres (PRD §8.1). */
export interface ScoreTitleMetrics {
  /** `1 - (temps morts + conflits de salle) / temps total`, borné à [0, 1]. */
  readonly coordination: number
  /** Temps moyen de retour à la normale après un pic d'événement, en minutes. */
  readonly recoveryMinutes: Minutes
  /** Dépenses exceptionnelles engagées dans la journée, en centimes. */
  readonly emergencySpend: Centimes
  /** Nombre d'échecs au contrôle de conformité de la journée. */
  readonly majorNonConformities: number
}

export function computeScore(
  kpis: KpiView,
  titleMetrics: ScoreTitleMetrics,
  config: ScoreConfig = SCORE_CONFIG,
): ScoreBreakdown {
  assertFinite(kpis.avgWaitMinutes, "Attente moyenne")
  assertFinite(kpis.avgConsultMinutes, 'Durée moyenne de consultation')
  assertFinite(kpis.satisfaction, 'Satisfaction')
  assertFinite(kpis.errorRate, "Taux d'erreur")
  assertFinite(kpis.cash, 'Trésorerie')
  assertFinite(kpis.dayResult, 'Résultat de la journée')
  assertFinite(kpis.staffFatigue, 'Fatigue moyenne')
  assertFinite(kpis.occupancy, "Occupation de la salle d'attente")
  assertFinite(titleMetrics.coordination, 'Coordination')
  assertFinite(titleMetrics.recoveryMinutes, 'Temps de rétablissement')
  assertFinite(titleMetrics.emergencySpend, "Budget d'urgence")
  assertFinite(titleMetrics.majorNonConformities, 'Non-conformités')

  const seen = Math.max(0, kpis.patientsSeen)
  const abandoned = Math.max(0, kpis.patientsAbandoned)
  const departed = seen + abandoned
  const abandonRate = departed > 0 ? abandoned / departed : 0

  const acces = round1(
    (normalize(kpis.avgWaitMinutes, thresholdFor(config, 'attenteMoyenne')) +
      normalize(abandonRate, thresholdFor(config, 'tauxAbandon'))) /
      2,
  )
  // M10 : sans aucune consultation, aucune qualité n'est démontrée. Un taux
  // d'erreur nul ne doit pas récompenser l'inaction (stratégie passive).
  const qualite =
    seen === 0
      ? 0
      : round1(normalize(kpis.errorRate, thresholdFor(config, 'tauxErreur')))
  const satisfaction = round1(
    normalize(kpis.satisfaction, thresholdFor(config, 'satisfaction')),
  )
  const viabilite = round1(
    (normalize(kpis.dayResult, thresholdFor(config, 'margeJour')) +
      normalize(kpis.cash, thresholdFor(config, 'tresorerie'))) /
      2,
  )
  const bienEtre = round1(
    normalize(kpis.staffFatigue, thresholdFor(config, 'fatigue')),
  )

  const weighted = round1(
    acces * config.weights.acces +
      qualite * config.weights.qualite +
      satisfaction * config.weights.satisfaction +
      viabilite * config.weights.viabilite +
      bienEtre * config.weights.bien_etre,
  )

  const pillarValues = [acces, qualite, satisfaction, viabilite, bienEtre]
  let penalty = 1
  if (pillarValues.some((value) => value < config.penalties.defaillance.threshold)) {
    penalty = config.penalties.defaillance.factor
  } else if (pillarValues.some((value) => value < config.penalties.negligence.threshold)) {
    penalty = config.penalties.negligence.factor
  }

  const total = round1(clamp(weighted * penalty, 0, 100))

  const coordination = round1(clamp(titleMetrics.coordination, 0, 1) * 100)
  const resilience = round1(
    normalize(
      Math.max(0, titleMetrics.recoveryMinutes),
      thresholdFor(config, 'resilience'),
    ),
  )
  const prudence = round1(
    (normalize(kpis.dayResult, thresholdFor(config, 'margeJour')) +
      normalize(
        Math.max(0, titleMetrics.emergencySpend),
        thresholdFor(config, 'budgetUrgence'),
      ) +
      normalize(
        Math.max(0, titleMetrics.majorNonConformities),
        thresholdFor(config, 'nonConformites'),
      )) /
      3,
  )

  type NominalTitleId = Exclude<TitleId, 'journee_noire'>
  const candidates: readonly (readonly [NominalTitleId, number])[] = [
    ['chef_orchestre', coordination],
    ['as_imprevu', resilience],
    ['champion_patients', (acces + satisfaction) / 2],
    ['gardien_equipe', bienEtre],
    ['gestionnaire_prudent', (viabilite + prudence) / 2],
  ]

  let title: TitleId = 'chef_orchestre'
  let best = Number.NEGATIVE_INFINITY
  for (const [candidate, value] of candidates) {
    const deviation = value - TITLE_CONFIG.reference[candidate]
    if (deviation > best) {
      best = deviation
      title = candidate
    }
  }
  if (total < TITLE_CONFIG.journeeNoireThreshold) {
    title = 'journee_noire'
  }

  const pillars: Record<ScorePillar, PillarScore> = {
    acces: buildPillar(acces, config.weights.acces, {
      attenteMoyenne: round1(kpis.avgWaitMinutes),
      tauxAbandon: round1(abandonRate * 100),
    }),
    qualite: buildPillar(qualite, config.weights.qualite, {
      tauxErreur: round1(kpis.errorRate * 100),
    }),
    satisfaction: buildPillar(satisfaction, config.weights.satisfaction, {
      satisfaction: round1(kpis.satisfaction),
    }),
    viabilite: buildPillar(viabilite, config.weights.viabilite, {
      margeJour: kpis.dayResult,
      tresorerie: kpis.cash,
    }),
    bien_etre: buildPillar(bienEtre, config.weights.bien_etre, {
      fatigue: round1(kpis.staffFatigue),
    }),
  }

  return {
    pillars,
    weighted,
    penalty,
    total,
    grade: gradeOf(total),
    title,
    metrics: {
      coordination,
      resilience,
      prudence,
    },
  }
}
