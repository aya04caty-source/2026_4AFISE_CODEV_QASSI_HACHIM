import type { Centimes, KpiView, Minutes } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import {
  EMPTY_DAY_COUNTERS,
  recordAbandon,
  recordArrival,
  recordSeen,
  type DayCounters,
} from '@/domain/entities/day-counters'

/**
 * KPI de journée (docs/domain-model.md §8).
 *
 * Les totaux sont cumulés au fil des faits du domaine : une arrivée, une
 * consultation terminée, un abandon. `computeKpis` ne parcourt donc jamais la
 * liste des patients : il ne fait que dériver des moyennes et des taux bornés
 * à partir de ces compteurs.
 */

export interface KpiTotals {
  readonly counters: DayCounters
  readonly consultMinutes: Minutes
  readonly satisfactionSum: number
  readonly satisfactionSamples: number
  readonly errors: number
  readonly cash: Centimes
  readonly dayResult: Centimes
  readonly staffFatigueSum: number
  readonly staffCount: number
  readonly patientsWaiting: number
  readonly waitingRoomPatients: number
  readonly waitingRoomCapacity: number
}

export const EMPTY_KPI_TOTALS: KpiTotals = {
  counters: EMPTY_DAY_COUNTERS,
  consultMinutes: 0,
  satisfactionSum: 0,
  satisfactionSamples: 0,
  errors: 0,
  cash: 0,
  dayResult: 0,
  staffFatigueSum: 0,
  staffCount: 0,
  patientsWaiting: 0,
  waitingRoomPatients: 0,
  waitingRoomCapacity: 0,
}

export interface KpiConsultationInput {
  readonly waitedMinutes: Minutes
  readonly consultMinutes: Minutes
  /** Satisfaction du patient à la fin de la consultation, 0–100. */
  readonly satisfaction: number
  readonly error: boolean
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new InvariantError(`${field} doit être un entier positif ou nul : ${value}`)
  }
}

function assertNonNegativeNumber(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new InvariantError(`${field} doit être un nombre positif ou nul : ${value}`)
  }
}

function assertSatisfaction(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new InvariantError(`Satisfaction hors de [0, 100] : ${value}`)
  }
}

function assertCentimes(value: number, field: string): void {
  if (!Number.isInteger(value)) {
    throw new InvariantError(`${field} doit être un entier de centimes : ${value}`)
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Enregistre une arrivée. */
export function recordKpiArrival(totals: KpiTotals): KpiTotals {
  return { ...totals, counters: recordArrival(totals.counters) }
}

/**
 * Enregistre une consultation terminée : temps d'attente, durée, satisfaction
 * et erreur éventuelle. Les finances sont mises à jour séparément.
 */
export function recordKpiConsultation(
  totals: KpiTotals,
  input: KpiConsultationInput,
): KpiTotals {
  assertNonNegativeInteger(input.waitedMinutes, "Temps d'attente")
  assertNonNegativeInteger(input.consultMinutes, 'Durée de consultation')
  assertSatisfaction(input.satisfaction)

  return {
    ...totals,
    counters: recordSeen(totals.counters, input.waitedMinutes),
    consultMinutes: totals.consultMinutes + input.consultMinutes,
    satisfactionSum: totals.satisfactionSum + input.satisfaction,
    satisfactionSamples: totals.satisfactionSamples + 1,
    errors: totals.errors + (input.error ? 1 : 0),
  }
}

/** Enregistre un abandon et son temps d'attente cumulé. */
export function recordKpiAbandon(totals: KpiTotals, waitedMinutes: Minutes): KpiTotals {
  assertNonNegativeInteger(waitedMinutes, "Temps d'attente")

  return {
    ...totals,
    counters: recordAbandon(totals.counters, waitedMinutes),
  }
}

/** Met à jour le nombre de patients actuellement en file. */
export function setKpiWaiting(totals: KpiTotals, patientsWaiting: number): KpiTotals {
  assertNonNegativeInteger(patientsWaiting, 'Patients en attente')
  return { ...totals, patientsWaiting }
}

/** Met à jour la somme des fatigues et l'effectif, sans recalcul par patient. */
export function setKpiStaffFatigue(
  totals: KpiTotals,
  fatigueSum: number,
  staffCount: number,
): KpiTotals {
  assertNonNegativeNumber(fatigueSum, 'Somme des fatigues')
  assertNonNegativeInteger(staffCount, 'Effectif')
  return { ...totals, staffFatigueSum: fatigueSum, staffCount }
}

/** Met à jour la trésorerie et le résultat de la journée. */
export function setKpiFinances(
  totals: KpiTotals,
  cash: Centimes,
  dayResult: Centimes,
): KpiTotals {
  assertCentimes(cash, 'Trésorerie')
  assertCentimes(dayResult, 'Résultat de la journée')
  return { ...totals, cash, dayResult }
}

/** Met à jour l'occupation de la salle d'attente. */
export function setKpiWaitingRoom(
  totals: KpiTotals,
  patients: number,
  capacity: number,
): KpiTotals {
  assertNonNegativeInteger(patients, "Patients dans la salle d'attente")
  assertNonNegativeInteger(capacity, "Capacité de la salle d'attente")
  return { ...totals, waitingRoomPatients: patients, waitingRoomCapacity: capacity }
}

/** Dérive les KPI exposables dans le Snapshot, sans transformation côté interface. */
export function computeKpis(totals: KpiTotals): KpiView {
  const { counters } = totals
  const departed = counters.seen + counters.abandoned

  const avgWaitMinutes = departed > 0 ? counters.waitMinutes / departed : 0
  const avgConsultMinutes = counters.seen > 0 ? totals.consultMinutes / counters.seen : 0
  // M10 : un patient qui quitte sans consultation compte comme un échantillon
  // de satisfaction à 0. Sans cela, l'inaction obtenait une satisfaction de 100.
  const satisfactionSamples = totals.satisfactionSamples + counters.abandoned
  const satisfaction =
    satisfactionSamples > 0 ? totals.satisfactionSum / satisfactionSamples : 100
  const errorRate = counters.seen > 0 ? totals.errors / counters.seen : 0
  const staffFatigue =
    totals.staffCount > 0 ? totals.staffFatigueSum / totals.staffCount : 0
  const occupancy =
    totals.waitingRoomCapacity > 0
      ? totals.waitingRoomPatients / totals.waitingRoomCapacity
      : 0

  return {
    patientsSeen: counters.seen,
    patientsWaiting: totals.patientsWaiting,
    patientsAbandoned: counters.abandoned,
    avgWaitMinutes: round1(avgWaitMinutes),
    avgConsultMinutes: round1(avgConsultMinutes),
    satisfaction: round1(clamp(satisfaction, 0, 100)),
    errorRate: round4(clamp(errorRate, 0, 1)),
    cash: totals.cash,
    dayResult: totals.dayResult,
    staffFatigue: round1(clamp(staffFatigue, 0, 100)),
    occupancy: round4(clamp(occupancy, 0, 1)),
  }
}
