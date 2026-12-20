import type { EquipmentKind, Minutes, PatientMotive, Priority } from '@/domain/contracts'
import { DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { InvariantError } from '@/domain/core/errors'
import type { IdGenerator } from '@/domain/core/ids'
import type { Random } from '@/domain/core/random'
import { createPatient, type Patient } from '@/domain/entities/patient'
import {
  ARRIVAL_CONFIG,
  type ArrivalConfig,
  type WeightedValue,
} from '@/domain/systems/arrivals.config'

/**
 * Processus P1 — arrivée des patients (docs/domain-model.md §5).
 *
 * Chaque minute ouverte, un tirage de Bernoulli décide de l'arrivée d'un patient.
 * La probabilité vient du profil horaire, modulé par la réputation (0–100, 50 = neutre)
 * et, plus tard, par les événements (`rateMultiplier`). Le motif, l'âge et la priorité
 * sont ensuite tirés dans le flux PRNG `arrivals` : même graine ⇒ mêmes patients.
 *
 * `minutesOfDay` est le temps écoulé depuis l'ouverture (0 = 8 h, 480 = 16 h, fermé).
 */

const MINUTES_PER_HOUR: Minutes = 60

function assertConfigRates(config: ArrivalConfig): void {
  for (const rate of config.hourlyRates) {
    if (!Number.isFinite(rate) || rate < 0) {
      throw new InvariantError(`Taux d'arrivée horaire invalide : ${rate}`)
    }
  }
}

function hourIndex(minutesOfDay: Minutes, config: ArrivalConfig): number | undefined {
  if (!Number.isInteger(minutesOfDay)) {
    throw new RangeError(`Minutes de la journée invalides : ${minutesOfDay}`)
  }
  if (minutesOfDay < 0 || minutesOfDay >= DAY_LENGTH_TICKS) {
    return undefined
  }
  const index = Math.floor(minutesOfDay / MINUTES_PER_HOUR)
  return index < config.hourlyRates.length ? index : undefined
}

/** Nombre attendu d'arrivées pour l'heure contenant `minutesOfDay` (0 hors ouverture). */
export function hourlyArrivalRate(
  minutesOfDay: Minutes,
  config: ArrivalConfig = ARRIVAL_CONFIG,
): number {
  assertConfigRates(config)
  const index = hourIndex(minutesOfDay, config)
  if (index === undefined) return 0
  return config.hourlyRates[index] ?? 0
}

/**
 * Facteur de réputation linéaire : 0 → `minFactor`, 50 → 1 (configuration par défaut),
 * 100 → `maxFactor`. Une bonne réputation attire plus de patients (boucle de rétroaction).
 */
export function reputationFactor(
  reputation: number,
  config: ArrivalConfig = ARRIVAL_CONFIG,
): number {
  if (!Number.isFinite(reputation) || reputation < 0 || reputation > 100) {
    throw new InvariantError(`Réputation hors de [0, 100] : ${reputation}`)
  }
  const { minFactor, maxFactor } = config.reputation
  return minFactor + (maxFactor - minFactor) * (reputation / 100)
}

export interface ArrivalProbabilityOptions {
  /** Multiplicateur d'événement (ex. vague de grippe ×2,5) ; 1 par défaut. */
  readonly rateMultiplier?: number
  readonly config?: ArrivalConfig
}

/** Probabilité qu'un patient arrive à cette minute précise. */
export function arrivalProbability(
  minutesOfDay: Minutes,
  reputation: number,
  options: ArrivalProbabilityOptions = {},
): number {
  const config = options.config ?? ARRIVAL_CONFIG
  const multiplier = options.rateMultiplier ?? 1
  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new RangeError(`Multiplicateur de taux d'arrivée invalide : ${multiplier}`)
  }

  const factor = reputationFactor(reputation, config)
  const ratePerHour = hourlyArrivalRate(minutesOfDay, config)
  if (ratePerHour === 0 || multiplier === 0) return 0

  const probability = (ratePerHour / MINUTES_PER_HOUR) * factor * multiplier
  return Math.min(1, Math.max(0, probability))
}

function pickWeighted<T>(random: Random, entries: readonly WeightedValue<T>[]): T {
  let total = 0
  for (const entry of entries) {
    if (!Number.isFinite(entry.weight) || entry.weight < 0) {
      throw new InvariantError(`Pondération invalide : ${entry.weight}`)
    }
    total += entry.weight
  }
  if (entries.length === 0 || total <= 0) {
    throw new InvariantError('Un tirage pondéré exige au moins une entrée de poids positif.')
  }

  let cursor = random.nextUnit() * total
  let last: WeightedValue<T> | undefined
  for (const entry of entries) {
    last = entry
    if (entry.weight <= 0) continue
    if (cursor < entry.weight) return entry.value
    cursor -= entry.weight
  }
  // nextUnit() < 1 garantit un retour dans la boucle ; la garde rassure le typage.
  if (last === undefined) {
    throw new InvariantError('Tirage pondéré impossible.')
  }
  return last.value
}

/** Profil organisationnel tiré pour un nouvel arrivant. */
export interface PatientProfile {
  readonly age: number
  readonly motive: PatientMotive
  readonly priority: Priority
  readonly requiresEquipment?: EquipmentKind
}

/**
 * Tire le motif, l'âge, la priorité (et l'équipement pour un examen) depuis le flux PRNG.
 * L'ordre des tirages est fixe : âge, motif, priorité, équipement éventuel.
 */
export function drawPatientProfile(
  random: Random,
  config: ArrivalConfig = ARRIVAL_CONFIG,
): PatientProfile {
  if (!Number.isInteger(config.age.min) || !Number.isInteger(config.age.max) || config.age.max < config.age.min) {
    throw new InvariantError(`Bornes d'âge invalides : ${config.age.min}..${config.age.max}`)
  }

  const age = random.nextInt(config.age.min, config.age.max)
  const motive = pickWeighted(random, config.motives)
  const priority = pickWeighted(random, config.priorities[motive])
  const requiresEquipment =
    motive === 'examen' ? pickWeighted(random, config.examEquipment) : undefined

  return requiresEquipment === undefined
    ? { age, motive, priority }
    : { age, motive, priority, requiresEquipment }
}

export interface ArrivalInput {
  readonly minutesOfDay: Minutes
  readonly reputation: number
  /** Flux PRNG dédié aux arrivées (ADR-0004). */
  readonly random: Random
  readonly ids: IdGenerator
  readonly rateMultiplier?: number
  readonly config?: ArrivalConfig
}

/**
 * Tente une arrivée à la minute courante.
 *
 * Retourne un patient en phase `arriving` (l'accueil et la mise en file relèvent
 * des processus suivants), ou `undefined`. Hors des heures d'ouverture, aucun
 * tirage n'est consommé : la suite aléatoire reste alignée sur les minutes ouvertes.
 */
export function generateArrival(input: ArrivalInput): Patient | undefined {
  const { minutesOfDay, reputation, random, ids, rateMultiplier, config = ARRIVAL_CONFIG } = input
  const probability = arrivalProbability(minutesOfDay, reputation, { rateMultiplier, config })
  if (probability <= 0) return undefined
  if (!random.chance(probability)) return undefined

  const profile = drawPatientProfile(random, config)
  return createPatient({ id: ids.next('patient'), ...profile })
}
