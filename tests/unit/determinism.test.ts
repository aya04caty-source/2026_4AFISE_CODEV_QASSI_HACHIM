import { describe, expect, it } from 'vitest'
import type { Priority, Seed } from '@/domain/contracts'
import { advanceClock, createClock, DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { createIds } from '@/domain/core/ids'
import { createRandom } from '@/domain/core/random'
import { EMPTY_DAY_COUNTERS, recordAbandon, recordArrival, recordSeen, type DayCounters } from '@/domain/entities/day-counters'
import { breakEquipment, createEquipment, tickEquipmentRepair, type Equipment } from '@/domain/entities/equipment'
import { createPatient, transitionPatient, waitPatient, type Patient } from '@/domain/entities/patient'
import { admitPatient, createRoom, dischargePatient, type Room } from '@/domain/entities/room'
import { addFatigue, assignStaff, createStaff, releaseStaff, type Staff } from '@/domain/entities/staff'

/**
 * Scénario headless de 1000 ticks (issue #9) : arrivées, file, consultation,
 * panne d'équipement et fatigue, tous alimentés par le PRNG seedé.
 *
 * Il exerce ensemble les fondations M2 (PRNG, horloge, identifiants) et les
 * entités M3, et retourne une empreinte d'état aux ticks 250, 500, 750, 1000.
 */

const MOTIVES = ['consultation', 'suivi_chronique', 'vaccination', 'urgence_legere'] as const
const CONSULT_TICKS = 15

interface DayState {
  clock: ReturnType<typeof createClock>
  staff: Staff
  room: Room
  equipment: Equipment
  patients: readonly Patient[]
  counters: DayCounters
  activePatientId: string | undefined
  activeSince: number
}

function digest(state: DayState): string {
  return JSON.stringify({
    tick: state.clock.tick,
    minutesOfDay: state.clock.minutesOfDay,
    staff: {
      fatigue: state.staff.fatigue,
      patient: state.staff.currentPatientId ?? null,
      room: state.staff.roomId ?? null,
    },
    room: { open: state.room.open, occupants: state.room.occupantIds },
    equipment: {
      operational: state.equipment.operational,
      repairEndsAtTick: state.equipment.repairEndsAtTick ?? null,
    },
    patients: state.patients.map((p) => [p.id, p.phase, p.patience, p.waitedMinutes]),
    counters: state.counters,
  })
}

function runDay(seed: Seed, ticks: number): string[] {
  const ids = createIds()
  const arrivals = createRandom(seed).fork('arrivals')
  const trace: string[] = []

  let state: DayState = {
    clock: createClock(),
    staff: createStaff({
      id: ids.next('staff'),
      name: 'Dr Martin',
      role: 'medecin_generaliste',
      competence: 65,
      speed: 60,
      shiftEndsAt: DAY_LENGTH_TICKS,
    }),
    room: createRoom({ id: ids.next('room'), kind: 'cabinet' }),
    equipment: createEquipment({ id: ids.next('equipment'), kind: 'ecg', roomId: 'salle-examen' }),
    patients: [],
    counters: EMPTY_DAY_COUNTERS,
    activePatientId: undefined,
    activeSince: 0,
  }

  for (let t = 1; t <= ticks; t += 1) {
    const clock = advanceClock(state.clock, 1)

    // Panne planifiée toutes les 250 minutes, puis remise en service au tick dû.
    let equipment = state.equipment
    if (t % 250 === 0 && equipment.operational) {
      equipment = breakEquipment(equipment, 40, clock.tick)
    }
    equipment = tickEquipmentRepair(equipment, clock.tick)

    // Arrivées : un patient toutes les ~12 minutes en moyenne.
    let patients = state.patients
    let counters = state.counters
    if (arrivals.chance(0.08)) {
      const motive = arrivals.pick(MOTIVES)
      const arriving = createPatient({
        id: ids.next('patient'),
        age: arrivals.nextInt(18, 90),
        motive,
        priority: arrivals.nextInt(1, 5) as Priority,
      })
      const waiting = transitionPatient(
        transitionPatient(arriving, 'reception'),
        'waiting',
      )
      patients = [...patients, waiting]
      counters = recordArrival(counters)
    }

    let staff = state.staff
    let room = state.room
    let activePatientId = state.activePatientId
    let activeSince = state.activeSince

    // Fin de consultation : le patient facture puis part, les ressources sont libérées.
    if (activePatientId !== undefined && t - activeSince >= CONSULT_TICKS) {
      const finished = patients.find((p) => p.id === activePatientId)
      const patientId = activePatientId
      patients = patients.map((p) => {
        if (p.id !== patientId) return p
        return transitionPatient(
          transitionPatient(transitionPatient(p, 'billing'), 'leaving'),
          'left',
        )
      })
      if (finished !== undefined) {
        counters = recordSeen(counters, finished.waitedMinutes)
      }
      room = dischargePatient(room, patientId)
      staff = releaseStaff(staff)
      activePatientId = undefined
    }

    // File d'attente : le premier patient démarre une consultation, les autres voient leur patience fondre.
    patients = patients.map((p) => {
      if (p.phase !== 'waiting') return p
      if (activePatientId === undefined) {
        staff = assignStaff(staff, p.id, room.id)
        room = admitPatient(room, p.id)
        activePatientId = p.id
        activeSince = t
        return transitionPatient(p, 'consulting', { staffId: staff.id, roomId: room.id })
      }
      const result = waitPatient(p, 1)
      if (result.abandoned) {
        counters = recordAbandon(counters, result.patient.waitedMinutes)
      }
      return result.patient
    })

    staff = addFatigue(staff, 1)
    state = { clock, staff, room, equipment, patients, counters, activePatientId, activeSince }

    if (t % 250 === 0) {
      trace.push(digest(state))
    }
  }

  return trace
}

describe('déterminisme — 1000 ticks', () => {
  it('même graine ⇒ empreintes identiques aux quatre points de contrôle', () => {
    const first = runDay(20261201, 1000)
    const second = runDay(20261201, 1000)

    expect(first).toHaveLength(4)
    expect(second).toEqual(first)
  })

  it('graine différente ⇒ simulation différente', () => {
    const reference = runDay(20261201, 1000)
    const other = runDay(20261202, 1000)

    expect(other.at(-1)).not.toBe(reference.at(-1))
  })

  it('horloge : 1000 ticks dépassent la journée de 480 minutes, plafonnée', () => {
    const final = JSON.parse(runDay(20261201, 1000).at(-1) ?? '{}') as {
      tick: number
      minutesOfDay: number
    }

    expect(final.tick).toBe(1000)
    expect(final.minutesOfDay).toBe(DAY_LENGTH_TICKS)
  })

  it('produit des faits non triviaux : consultations, abandons, panne et fatigue', () => {
    const final = JSON.parse(runDay(20261201, 1000).at(-1) ?? '{}') as {
      counters: DayCounters
      equipment: { operational: boolean; repairEndsAtTick: number | null }
      staff: { fatigue: number }
    }

    expect(final.counters.arrived).toBeGreaterThan(0)
    expect(final.counters.seen).toBeGreaterThan(0)
    expect(final.counters.abandoned).toBeGreaterThan(0)
    expect(final.staff.fatigue).toBe(100)
    // La panne déclenchée au tick 1000 court jusqu'au tick 1040 : encore en panne au bilan.
    expect(final.equipment.operational).toBe(false)
    expect(final.equipment.repairEndsAtTick).toBe(1040)
  })
})
