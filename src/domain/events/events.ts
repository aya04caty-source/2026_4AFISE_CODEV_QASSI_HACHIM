import type { EventKind, LogEntry, Minutes, Tick } from '@/domain/contracts'
import type { Random } from '@/domain/core/random'
import {
  EVENT_KINDS,
  EVENTS_CONFIG,
  type EventDefinition,
  type EventsConfig,
} from '@/domain/events/events.config'

/**
 * Tirage déterministe des événements d'une journée (M8, PRD §7.2).
 *
 * - J1 à J3 : calendrier scripté de la campagne.
 * - J4 : une combinaison handicapante de 2 événements tirée dans le flux `events`.
 * - J5 : une combinaison de 2 événements + un 3e événement distinct.
 * - Au-delà de J5 (mode libre) : `freeDayDrawCount` événements distincts tirés au sort.
 */

export interface ScheduledEvent {
  readonly kind: EventKind
  readonly startTick: Tick
}

export function eventDefinition(
  kind: EventKind,
  config: EventsConfig = EVENTS_CONFIG,
): EventDefinition {
  const definition = config.definitions[kind]
  if (definition === undefined) {
    throw new RangeError(`Événement inconnu : ${kind}`)
  }
  return definition
}

function distinctKinds(
  candidates: readonly EventKind[],
): readonly EventKind[] {
  return candidates.filter((kind, index) => candidates.indexOf(kind) === index)
}

function drawDistinct(
  count: number,
  random: Random,
  excluded: readonly EventKind[] = [],
): readonly EventKind[] {
  const pool = EVENT_KINDS.filter((kind) => !excluded.includes(kind))
  const drawn: EventKind[] = []
  const target = Math.min(count, pool.length)
  for (let index = 0; index < target; index += 1) {
    const pickIndex = random.nextInt(0, pool.length - 1)
    const [picked] = pool.splice(pickIndex, 1)
    if (picked !== undefined) drawn.push(picked)
  }
  return drawn
}

/** Tire les types d'événements d'une journée dans le flux PRNG fourni. */
export function drawDayEventKinds(
  day: number,
  random: Random,
  config: EventsConfig = EVENTS_CONFIG,
): readonly EventKind[] {
  if (!Number.isInteger(day) || day < 1) {
    throw new RangeError(`Numéro de journée invalide : ${day}`)
  }

  const fixed = config.fixedDays[day]
  if (fixed !== undefined) {
    return distinctKinds(fixed)
  }

  if (day === 4) {
    const combo = random.pick(config.combinations)
    return distinctKinds(combo).slice(0, config.day4DrawCount)
  }

  if (day === 5) {
    const combo = random.pick(config.combinations)
    const base = distinctKinds(combo).slice(0, config.day5DrawCount)
    const remaining = config.day5DrawCount - base.length
    const extra = remaining > 0 ? drawDistinct(remaining, random, base) : []
    return [...base, ...extra].slice(0, config.day5DrawCount)
  }

  return drawDistinct(config.freeDayDrawCount, random)
}

/** Convertit les types tirés en événements planifiés, triés par heure de déclenchement. */
export function scheduleDayEvents(
  day: number,
  random: Random,
  config: EventsConfig = EVENTS_CONFIG,
): readonly ScheduledEvent[] {
  const kinds = drawDayEventKinds(day, random, config)
  return kinds
    .map((kind) => ({ kind, startTick: eventDefinition(kind, config).startTick }))
    .sort((left, right) => {
      if (left.startTick !== right.startTick) return left.startTick - right.startTick
      return EVENT_KINDS.indexOf(left.kind) - EVENT_KINDS.indexOf(right.kind)
    })
}

/** Données observées par le contrôle surprise au moment de son déclenchement. */
export interface ControleSurpriseInput {
  readonly tick: Tick
  /** Attente maximale observée depuis l'ouverture, en minutes. */
  readonly peakWaitMinutes: Minutes
  /** Occupation courante de la salle d'attente (0–1 ou plus). */
  readonly waitingRoomOccupancy: number
  readonly arrivals: number
  readonly abandoned: number
  readonly log: readonly LogEntry[]
}

export interface ControleSurpriseResult {
  /** Note de conformité 0–100, jamais un retrait direct de points d'IPC. */
  readonly compliance: number
  readonly passed: boolean
  readonly reputationDelta: number
  readonly waitPenalty: number
  readonly saturationPenalty: number
  readonly abandonPenalty: number
  readonly logPenalty: number
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Évalue rétroactivement la discipline de la journée (PRD §7.1, domain-model §9).
 *
 * Le contrôle lit le journal des `lookbackMinutes` précédentes, l'attente
 * maximale, l'occupation de la salle d'attente et le taux d'abandon. Le
 * résultat modifie la réputation — donc les arrivées futures — sans toucher
 * directement à l'IPC.
 */
export function evaluateControleSurprise(
  input: ControleSurpriseInput,
  config: EventsConfig = EVENTS_CONFIG,
): ControleSurpriseResult {
  const rules = config.controleSurprise
  if (!Number.isInteger(input.tick) || input.tick < 0) {
    throw new RangeError(`Tick de contrôle invalide : ${input.tick}`)
  }
  if (!Number.isFinite(input.waitingRoomOccupancy) || input.waitingRoomOccupancy < 0) {
    throw new RangeError(
      `Occupation de salle invalide : ${input.waitingRoomOccupancy}`,
    )
  }
  if (!Number.isInteger(input.arrivals) || input.arrivals < 0) {
    throw new RangeError(`Nombre d'arrivées invalide : ${input.arrivals}`)
  }
  if (!Number.isInteger(input.abandoned) || input.abandoned < 0) {
    throw new RangeError(`Nombre d'abandons invalide : ${input.abandoned}`)
  }

  const windowStart = input.tick - rules.lookbackMinutes
  let logPenalty = 0
  for (const entry of input.log) {
    if (entry.tick < windowStart || entry.tick > input.tick) continue
    if (entry.level === 'warn') logPenalty += rules.logWarningPenalty
    else if (entry.level === 'critical') logPenalty += rules.logCriticalPenalty
  }

  const waitPenalty =
    Math.max(0, input.peakWaitMinutes - rules.maxWaitThreshold) *
    rules.maxWaitPenaltyPerMinute
  const saturationPenalty =
    input.waitingRoomOccupancy >= rules.saturationThreshold ? rules.saturationPenalty : 0
  const abandonRate =
    input.arrivals > 0 ? input.abandoned / input.arrivals : 0
  const abandonPenalty = abandonRate * rules.abandonPenaltyPerRate
  const compliance = round1(
    clamp(
      100 - waitPenalty - saturationPenalty - abandonPenalty - logPenalty,
      0,
      100,
    ),
  )
  const passed = compliance >= rules.goodThreshold

  return {
    compliance,
    passed,
    reputationDelta: passed ? rules.reputationGoodDelta : rules.reputationBadDelta,
    waitPenalty,
    saturationPenalty,
    abandonPenalty,
    logPenalty,
  }
}
