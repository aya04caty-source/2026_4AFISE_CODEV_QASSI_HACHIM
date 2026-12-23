import type { EventId, EventKind, Minutes, Tick } from '@/domain/contracts'
import { hasOperationalEquipment, type Equipment } from '@/domain/entities/equipment'
import type { Patient } from '@/domain/entities/patient'
import { canAdmit, type Room } from '@/domain/entities/room'
import { canTakePatient, type Staff } from '@/domain/entities/staff'
import type { DayConfig } from '@/domain/systems/day.config'

/**
 * Mesures dédiées aux titres de fin de journée (PRD §8.1–8.2).
 *
 * - Coordination : temps morts du personnel disponible (patient éligible en
 *   attente, salle disponible) et conflits de salle (patient éligible mais
 *   aucune salle accueillante), rapportés au temps total du personnel.
 * - Résilience : délai entre le pic d'un événement et le retour à une file
 *   courte avec une satisfaction acceptable.
 *
 * Les compteurs sont des agrégats purs, mis à jour à chaque pas de journée ;
 * ils ne consomment aucun flux PRNG et ne modifient donc pas le déterminisme.
 */

export interface CoordinationCounters {
  readonly staffMinutes: number
  readonly idleMinutes: number
  readonly roomBlockedMinutes: number
}

export const EMPTY_COORDINATION_COUNTERS: CoordinationCounters = {
  staffMinutes: 0,
  idleMinutes: 0,
  roomBlockedMinutes: 0,
}

export interface CoordinationSampleInput {
  readonly staff: readonly Staff[]
  readonly waiting: readonly Patient[]
  readonly rooms: readonly Room[]
  readonly equipment: readonly Equipment[]
  readonly config: Pick<DayConfig, 'allowedRoles' | 'roomKindsByRole'>
}

/** Agrège un échantillon d'une minute de coordination. */
export function recordCoordinationSample(
  counters: CoordinationCounters,
  input: CoordinationSampleInput,
): CoordinationCounters {
  let staffMinutes = counters.staffMinutes
  let idleMinutes = counters.idleMinutes
  let roomBlockedMinutes = counters.roomBlockedMinutes

  for (const member of input.staff) {
    if (!member.available) continue
    staffMinutes += 1
    if (!canTakePatient(member)) continue

    const eligible = input.waiting.some(
      (patient) =>
        input.config.allowedRoles[patient.motive].includes(member.role) &&
        (patient.requiresEquipment === undefined ||
          hasOperationalEquipment(input.equipment, patient.requiresEquipment)),
    )
    if (!eligible) continue

    const allowedKinds = input.config.roomKindsByRole[member.role] ?? []
    const hasRoom = input.rooms.some(
      (room) => allowedKinds.includes(room.kind) && room.open && canAdmit(room),
    )
    if (hasRoom) idleMinutes += 1
    else roomBlockedMinutes += 1
  }

  return { staffMinutes, idleMinutes, roomBlockedMinutes }
}

/** `1 - (temps morts + conflits de salle) / temps total`, borné à [0, 1]. */
export function coordinationRatio(counters: CoordinationCounters): number {
  if (counters.staffMinutes <= 0) return 1
  const waste = counters.idleMinutes + counters.roomBlockedMinutes
  return Math.min(1, Math.max(0, 1 - waste / counters.staffMinutes))
}

export interface PressureSample {
  readonly queueLength: number
  readonly waitingSatisfaction: number
}

/** File vide = satisfaction neutre à 100, sinon moyenne des patients en file. */
export function waitingPressure(queue: readonly Patient[]): PressureSample {
  if (queue.length === 0) return { queueLength: 0, waitingSatisfaction: 100 }
  const sum = queue.reduce((total, patient) => total + patient.satisfaction, 0)
  return { queueLength: queue.length, waitingSatisfaction: sum / queue.length }
}

function pressureOf(sample: PressureSample): number {
  return sample.queueLength + (100 - sample.waitingSatisfaction) / 100
}

function isNormal(sample: PressureSample, config: ResilienceConfig): boolean {
  return (
    sample.queueLength <= config.normalMaxQueue &&
    sample.waitingSatisfaction >= config.normalMinSatisfaction
  )
}

export interface ResilienceConfig {
  readonly normalMaxQueue: number
  readonly normalMinSatisfaction: number
}

export interface EventWindow {
  readonly id: EventId
  readonly kind: EventKind
  readonly endsAtTick?: Tick
}

export interface ResilienceEpisode {
  readonly eventId: EventId
  readonly kind: EventKind
  readonly endsAtTick: Tick
  readonly peakTick: Tick
  readonly peakPressure: number
  readonly disrupted: boolean
  readonly recoveredAtTick?: Tick
}

export interface ResilienceState {
  readonly pending: readonly ResilienceEpisode[]
  readonly recoveryMinutes: Minutes
  readonly episodes: number
}

export const EMPTY_RESILIENCE_STATE: ResilienceState = {
  pending: [],
  recoveryMinutes: 0,
  episodes: 0,
}

/**
 * Suit un échantillon de pression pour chaque événement actif : pic observé
 * pendant l'événement, puis premier retour à la normale après ce pic.
 */
export function recordResilienceSample(
  state: ResilienceState,
  sample: PressureSample,
  activeEvents: readonly EventWindow[],
  tick: Tick,
  config: ResilienceConfig,
): ResilienceState {
  const pressure = pressureOf(sample)
  const normal = isNormal(sample, config)
  const activeById = new Map(activeEvents.map((event) => [event.id, event] as const))
  let recoveryMinutes = state.recoveryMinutes
  let episodes = state.episodes
  const pending: ResilienceEpisode[] = []

  for (const episode of state.pending) {
    const active = activeById.get(episode.eventId)
    const endsAtTick = active?.endsAtTick ?? episode.endsAtTick
    let next: ResilienceEpisode = { ...episode, endsAtTick }

    if (tick < endsAtTick) {
      if (pressure > next.peakPressure) {
        next = {
          ...next,
          peakTick: tick,
          peakPressure: pressure,
          recoveredAtTick: undefined,
        }
      }
      if (!normal) {
        next = { ...next, disrupted: true }
      } else if (next.disrupted && next.recoveredAtTick === undefined) {
        next = { ...next, recoveredAtTick: tick }
      }
      pending.push(next)
      continue
    }

    if (!next.disrupted) {
      episodes += 1
      continue
    }
    if (next.recoveredAtTick !== undefined) {
      recoveryMinutes += Math.max(0, next.recoveredAtTick - next.peakTick)
      episodes += 1
      continue
    }
    if (normal) {
      recoveryMinutes += Math.max(0, tick - next.peakTick)
      episodes += 1
      continue
    }
    pending.push(next)
  }

  const known = new Set(state.pending.map((episode) => episode.eventId))
  for (const event of activeEvents) {
    if (known.has(event.id)) continue
    const endsAtTick = event.endsAtTick ?? tick
    if (tick >= endsAtTick) continue
    pending.push({
      eventId: event.id,
      kind: event.kind,
      endsAtTick,
      peakTick: tick,
      peakPressure: pressure,
      disrupted: !normal,
    })
  }

  return { pending, recoveryMinutes, episodes }
}

/** Clôt les épisodes en cours : un rétablissement inachevé court jusqu'à la fermeture. */
export function finalizeResilience(
  state: ResilienceState,
  tick: Tick,
): ResilienceState {
  let recoveryMinutes = state.recoveryMinutes
  let episodes = state.episodes
  for (const episode of state.pending) {
    episodes += 1
    if (episode.disrupted) {
      const recoveredAt = episode.recoveredAtTick ?? tick
      recoveryMinutes += Math.max(0, recoveredAt - episode.peakTick)
    }
  }
  return { pending: [], recoveryMinutes, episodes }
}

/** Temps moyen de rétablissement après un pic d'événement, en minutes. */
export function averageRecoveryMinutes(state: ResilienceState): Minutes {
  return state.episodes > 0 ? state.recoveryMinutes / state.episodes : 0
}
