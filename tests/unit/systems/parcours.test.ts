import { describe, expect, it } from 'vitest'
import type { Minutes, Seed } from '@/domain/contracts'
import { advanceClock, createClock, DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { createIds } from '@/domain/core/ids'
import { createRandom } from '@/domain/core/random'
import {
  EMPTY_DAY_COUNTERS,
  recordAbandon,
  recordArrival,
  recordSeen,
  type DayCounters,
} from '@/domain/entities/day-counters'
import { transitionPatient, waitPatient, type Patient } from '@/domain/entities/patient'
import { createRoom, type Room } from '@/domain/entities/room'
import { addFatigue, createStaff, type Staff } from '@/domain/entities/staff'
import { generateArrival } from '@/domain/systems/arrivals'
import {
  finishConsultation,
  startConsultation,
  type Consultation,
} from '@/domain/systems/consultation'

/**
 * Parcours complet d'un patient en headless (porte de validation M4) :
 * arrivées seedées (P1) → accueil → file (patience) → consultation (P5) →
 * facturation → départ, avec compteurs de journée et flux qualité seedé.
 *
 * Les processus P2/P3/P4/P6/P7/P8 ne sont pas encore livrés : la boucle de test
 * joue leurs transitions minimales pour éprouver le parcours de bout en bout.
 */

interface DayResult {
  readonly counters: DayCounters
  readonly errors: number
  readonly patients: readonly Patient[]
  readonly staff: Staff
  readonly room: Room
  readonly arrivalMinutes: readonly Minutes[]
  readonly digest: string
}

const REPUTATION = 50
const SEED = 20261220

function runHeadlessDay(seed: Seed = SEED): DayResult {
  const ids = createIds()
  const arrivals = createRandom(seed).fork('arrivals')
  const quality = createRandom(seed).fork('quality')

  let clock = createClock()
  let staff = createStaff({
    id: ids.next('staff'),
    name: 'Dr Martin',
    role: 'medecin_generaliste',
    competence: 65,
    speed: 60,
    shiftEndsAt: DAY_LENGTH_TICKS,
  })
  let room = createRoom({ id: ids.next('room'), kind: 'cabinet' })
  let patients: readonly Patient[] = []
  let counters = EMPTY_DAY_COUNTERS
  let active: Consultation | undefined
  let errors = 0
  const arrivalMinutes: Minutes[] = []

  const hasActivePatients = () => patients.some((patient) => patient.phase !== 'left')

  while (clock.tick < DAY_LENGTH_TICKS || active !== undefined || hasActivePatients()) {
    if (clock.tick > DAY_LENGTH_TICKS * 4) {
      throw new Error('La simulation headless ne se termine pas.')
    }

    clock = advanceClock(clock, 1)

    const arriving = generateArrival({
      minutesOfDay: clock.minutesOfDay,
      reputation: REPUTATION,
      random: arrivals,
      ids,
    })
    if (arriving !== undefined) {
      const waiting = transitionPatient(
        transitionPatient(arriving, 'reception'),
        'waiting',
      )
      patients = [...patients, waiting]
      counters = recordArrival(counters)
      arrivalMinutes.push(clock.minutesOfDay)
    }

    if (active !== undefined && clock.tick >= active.endsAtTick) {
      const patient = patients.find((item) => item.id === active?.patientId)
      if (patient === undefined) throw new Error('Patient en consultation introuvable.')
      const outcome = finishConsultation({
        consultation: active,
        patient,
        staff,
        room,
        tick: clock.tick,
        quality,
      })
      if (outcome.error) errors += 1
      staff = outcome.staff
      room = outcome.room
      counters = recordSeen(counters, outcome.patient.waitedMinutes)
      const left = transitionPatient(
        transitionPatient(outcome.patient, 'leaving'),
        'left',
      )
      patients = patients.map((item) => (item.id === left.id ? left : item))
      active = undefined
    }

    if (active === undefined && room.occupantIds.length === 0) {
      const next = patients.find((patient) => patient.phase === 'waiting')
      if (next !== undefined) {
        const started = startConsultation({
          patient: next,
          staff,
          room,
          tick: clock.tick,
        })
        staff = started.staff
        room = started.room
        active = started.consultation
        patients = patients.map((item) => (item.id === next.id ? started.patient : item))
      }
    }

    patients = patients.map((patient) => {
      if (patient.phase !== 'waiting') return patient
      const result = waitPatient(patient, 1)
      if (result.abandoned) {
        counters = recordAbandon(counters, result.patient.waitedMinutes)
      }
      return result.patient
    })

    staff = addFatigue(staff, 1)
  }

  const digest = JSON.stringify({
    tick: clock.tick,
    counters,
    errors,
    staff: {
      fatigue: staff.fatigue,
      patient: staff.currentPatientId ?? null,
      room: staff.roomId ?? null,
    },
    room: { occupants: room.occupantIds, open: room.open },
    patients: patients.map((patient) => [
      patient.id,
      patient.phase,
      patient.patience,
      patient.waitedMinutes,
    ]),
  })

  return { counters, errors, patients, staff, room, arrivalMinutes, digest }
}

describe('parcours complet headless — M4', () => {
  it('déroule arrivées, consultations et départs sur une journée simulée', () => {
    const result = runHeadlessDay()

    expect(result.counters.arrived).toBeGreaterThan(0)
    expect(result.counters.seen).toBeGreaterThan(0)
    expect(result.patients).toHaveLength(result.counters.arrived)
    expect(result.counters.seen + result.counters.abandoned).toBe(result.counters.arrived)
    expect(result.errors).toBeGreaterThanOrEqual(0)
    expect(result.errors).toBeLessThanOrEqual(result.counters.seen)

    const totalWait = result.patients.reduce((sum, patient) => sum + patient.waitedMinutes, 0)
    expect(result.counters.waitMinutes).toBe(totalWait)
    expect(result.patients.every((patient) => patient.phase === 'left')).toBe(true)
    expect(result.staff.currentPatientId).toBeUndefined()
    expect(result.staff.roomId).toBeUndefined()
    expect(result.room.occupantIds).toEqual([])
  })

  it('ne génère aucun patient en dehors des heures d’ouverture', () => {
    const result = runHeadlessDay()

    expect(result.arrivalMinutes.length).toBe(result.counters.arrived)
    for (const minute of result.arrivalMinutes) {
      expect(minute).toBeGreaterThanOrEqual(0)
      expect(minute).toBeLessThan(DAY_LENGTH_TICKS)
    }
  })

  it('est strictement reproductible à graine égale', () => {
    const first = runHeadlessDay(SEED)
    const second = runHeadlessDay(SEED)

    expect(first.digest).toBe(second.digest)
  })

  it('produit une journée différente avec une autre graine', () => {
    expect(runHeadlessDay(SEED + 1).digest).not.toBe(runHeadlessDay(SEED).digest)
  })
})
