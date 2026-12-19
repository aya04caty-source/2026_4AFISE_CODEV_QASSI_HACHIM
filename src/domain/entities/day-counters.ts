import type { Minutes } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'

/**
 * Compteurs d'une journée simulée.
 *
 * Le patient ne connaît pas les KPI ; c'est ce petit agrégat qui accumule les
 * faits de la journée (arrivées, consultations, abandons, attente totale) et
 * alimentera le calcul des indicateurs en M6.
 */
export interface DayCounters {
  readonly arrived: number
  readonly seen: number
  readonly abandoned: number
  readonly waitMinutes: Minutes
}

export const EMPTY_DAY_COUNTERS: DayCounters = {
  arrived: 0,
  seen: 0,
  abandoned: 0,
  waitMinutes: 0,
}

export function recordArrival(counters: DayCounters): DayCounters {
  return { ...counters, arrived: counters.arrived + 1 }
}

export function recordSeen(counters: DayCounters, waitedMinutes: Minutes): DayCounters {
  assertMinutes(waitedMinutes)
  return {
    ...counters,
    seen: counters.seen + 1,
    waitMinutes: counters.waitMinutes + waitedMinutes,
  }
}

export function recordAbandon(counters: DayCounters, waitedMinutes: Minutes): DayCounters {
  assertMinutes(waitedMinutes)
  return {
    ...counters,
    abandoned: counters.abandoned + 1,
    waitMinutes: counters.waitMinutes + waitedMinutes,
  }
}

function assertMinutes(value: Minutes): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new InvariantError(`Durée en minutes invalide : ${value}`)
  }
}
