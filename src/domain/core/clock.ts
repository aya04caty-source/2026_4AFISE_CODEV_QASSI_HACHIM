import type { Minutes, Tick } from '@/domain/contracts'

/** Une journée simulée dure huit heures, soit 480 minutes. */
export const DAY_LENGTH_TICKS = 8 * 60

/** Horloge pure de la journée simulée. */
export interface SimulationClock {
  readonly tick: Tick
  readonly minutesOfDay: Minutes
}

/** Crée une horloge au début de la journée. */
export function createClock(): SimulationClock {
  return { tick: 0, minutesOfDay: 0 }
}

/**
 * Avance l'horloge d'un nombre entier de ticks.
 *
 * Le tick reste monotone, tandis que les minutes de la journée sont plafonnées
 * à la fermeture du cabinet.
 */
export function advanceClock(clock: SimulationClock, ticks: number): SimulationClock {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(`Le nombre de ticks doit être un entier positif ou nul, reçu ${ticks}`)
  }

  const nextTick = clock.tick + ticks
  return {
    tick: nextTick,
    minutesOfDay: Math.min(DAY_LENGTH_TICKS, clock.minutesOfDay + ticks),
  }
}
