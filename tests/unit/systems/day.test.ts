import { describe, expect, it } from 'vitest'
import type { Priority, Snapshot } from '@/domain/contracts'
import { DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { InvariantError } from '@/domain/core/errors'
import { breakEquipment } from '@/domain/entities/equipment'
import { createPatient, transitionPatient, type Patient } from '@/domain/entities/patient'
import { admitPatient } from '@/domain/entities/room'
import {
  advanceDay,
  applyDayAction,
  createDay,
  type DayState,
} from '@/domain/systems/day'
import { EVENTS_CONFIG } from '@/domain/events/events.config'
import { DAY_CONFIG } from '@/domain/systems/day.config'
import { buildSnapshot } from '@/domain/systems/day-snapshot'
import { createQueue, enqueue } from '@/domain/systems/queue'
import { createSimulation } from '@/domain/systems/simulation'
import { recordKpiArrival } from '@/domain/score/kpis'

const SEED = 20261220
const LATE_DOCTOR = EVENTS_CONFIG.definitions.retard_medecin
const LATE_DOCTOR_ID = LATE_DOCTOR.staffId ?? 'dr-1'

function started(seed = SEED, day = 1): DayState {
  return applyDayAction(createDay(seed, { day }), { type: 'startDay' })
}

function autoAssign(state: DayState): DayState {
  let current = state
  let progressed = true
  while (progressed) {
    progressed = false
    for (const entry of current.queue.entries) {
      const patient = entry.patient
      const roles = DAY_CONFIG.allowedRoles[patient.motive]
      const candidates = current.staff.filter(
        (member) =>
          roles.includes(member.role) &&
          member.available &&
          member.currentPatientId === undefined,
      )
      let assigned = false
      for (const member of candidates) {
        try {
          current = applyDayAction(current, {
            type: 'assignPatient',
            patientId: patient.id,
            staffId: member.id,
          })
          assigned = true
          progressed = true
          break
        } catch (error) {
          if (!(error instanceof InvariantError)) throw error
        }
      }
      if (assigned) break
    }
  }
  return current
}

function playDay(seed = SEED, day = 1, auto = true): DayState {
  let state = started(seed, day)
  while (state.status === 'running') {
    state = advanceDay(state, 1)
    if (auto && state.status === 'running') state = autoAssign(state)
  }
  return state
}

function untilWaiting(state: DayState, minCount = 1): DayState {
  let current = state
  for (let guard = 0; guard < 240 && current.queue.entries.length < minCount; guard += 1) {
    current = advanceDay(current, 1)
  }
  expect(current.queue.entries.length).toBeGreaterThanOrEqual(minCount)
  return current
}

function waitingPatient(id: string, motive: Patient['motive']): Patient {
  const created = createPatient({
    id,
    age: 42,
    motive,
    priority: 2,
    ...(motive === 'examen' ? { requiresEquipment: 'ecg' as const } : {}),
  })
  return transitionPatient(transitionPatient(created, 'reception'), 'waiting')
}

function withInjectedPatient(state: DayState, patient: Patient): DayState {
  const waitingRoom = state.rooms.find((room) => room.kind === 'salle_attente')
  if (waitingRoom === undefined) throw new Error("Salle d'attente absente")
  return {
    ...state,
    patients: [...state.patients, patient],
    queue: enqueue(createQueue(), patient, state.tick),
    rooms: state.rooms.map((room) =>
      room.id === waitingRoom.id ? admitPatient(waitingRoom, patient.id) : room,
    ),
    kpiTotals: recordKpiArrival(state.kpiTotals),
  }
}

describe('journée simulée — démarrage et événement médecin en retard (M7)', () => {
  it('crée une journée en briefing, prête à démarrer', () => {
    const state = createDay(SEED)
    const snapshot = buildSnapshot(state)

    expect(state.status).toBe('briefing')
    expect(snapshot.tick).toBe(0)
    expect(snapshot.minutesOfDay).toBe(0)
    expect(snapshot.speed).toBe(0)
    expect(snapshot.staff).toHaveLength(DAY_CONFIG.staff.length)
    expect(snapshot.rooms).toHaveLength(DAY_CONFIG.rooms.length)
    expect(snapshot.patients).toEqual([])
    expect(snapshot.queue).toEqual([])
    expect(snapshot.kpis.patientsSeen).toBe(0)
    expect(snapshot.score.total).toBeGreaterThanOrEqual(0)
    expect(snapshot.score.total).toBeLessThanOrEqual(100)
  })

  it('démarre la journée et déclenche le médecin en retard au jour 1 seulement', () => {
    const day1 = started(SEED, 1)
    const snapshot1 = buildSnapshot(day1)
    const late = snapshot1.activeEvents[0]

    expect(day1.status).toBe('running')
    expect(snapshot1.speed).toBe(1)
    expect(late?.kind).toBe('retard_medecin')
    expect(late?.label).toBe('Médecin en retard')
    expect(late?.endsAtTick).toBe(LATE_DOCTOR.durationMinutes)
    expect(
      snapshot1.staff.find((member) => member.id === LATE_DOCTOR_ID)?.available,
    ).toBe(false)

    const day2 = started(SEED, 2)
    expect(buildSnapshot(day2).activeEvents).toEqual([])
    expect(
      buildSnapshot(day2).staff.find((member) => member.id === LATE_DOCTOR_ID)
        ?.available,
    ).toBe(true)
  })

  it('rend le médecin disponible à la fin des 90 minutes', () => {
    const lateId = LATE_DOCTOR_ID
    let state = advanceDay(started(SEED), LATE_DOCTOR.durationMinutes - 1)

    expect(state.tick).toBe(89)
    expect(state.activeEvents).toHaveLength(1)
    expect(state.staff.find((member) => member.id === lateId)?.available).toBe(false)

    state = advanceDay(state, 1)

    expect(state.tick).toBe(90)
    expect(state.activeEvents).toEqual([])
    expect(state.staff.find((member) => member.id === lateId)?.available).toBe(true)
  })

  it('refuse une action avant le démarrage ou après la fermeture', () => {
    const briefing = createDay(SEED)

    expect(() => applyDayAction(briefing, { type: 'endDay' })).toThrow(InvariantError)
    expect(() =>
      applyDayAction(createDay(SEED), { type: 'assignPatient', patientId: 'absent', staffId: 'dr-2' }),
    ).toThrow(InvariantError)
  })
})

describe('journée simulée — arrivées, file et affectations (M7)', () => {
  it('fait arriver des patients, les place dans la file et respecte la capacité de la salle', () => {
    let state = started(SEED)
    state = advanceDay(state, 120)
    const snapshot = buildSnapshot(state)

    expect(snapshot.kpis.patientsSeen).toBe(0)
    expect(snapshot.patients.some((patient) => patient.phase === 'waiting')).toBe(true)
    expect(snapshot.queue.length).toBe(snapshot.kpis.patientsWaiting)
    expect(snapshot.kpis.occupancy).toBeLessThanOrEqual(1)
    expect(snapshot.kpis.occupancy).toBeGreaterThan(0)

    const waitingRoom = snapshot.rooms.find((room) => room.kind === 'salle_attente')
    expect(waitingRoom?.occupantIds.length).toBeLessThanOrEqual(12)
  })

  it('refuse d’affecter pendant le retard, avec le mauvais rôle, ou un patient non en attente', () => {
    let state = started(SEED)
    for (let guard = 0; guard < 120; guard += 1) {
      state = advanceDay(state, 1)
      const entry = state.queue.entries.find((item) =>
        ['consultation', 'suivi_chronique', 'urgence_legere'].includes(
          item.patient.motive,
        ),
      )
      if (entry !== undefined) break
    }
    const forDoctor = state.queue.entries.find((item) =>
      ['consultation', 'suivi_chronique', 'urgence_legere'].includes(item.patient.motive),
    )
    expect(forDoctor).toBeDefined()
    if (forDoctor === undefined) return

    expect(() =>
      applyDayAction(state, {
        type: 'assignPatient',
        patientId: forDoctor.patient.id,
        staffId: LATE_DOCTOR_ID,
      }),
    ).toThrow(InvariantError)

    expect(() =>
      applyDayAction(state, {
        type: 'assignPatient',
        patientId: forDoctor.patient.id,
        staffId: 'inf-1',
      }),
    ).toThrow(InvariantError)

    expect(() =>
      applyDayAction(state, {
        type: 'assignPatient',
        patientId: 'absent',
        staffId: 'dr-2',
      }),
    ).toThrow(InvariantError)
  })

  it('affecte manuellement un patient, le traite puis libère les ressources', () => {
    let state = started(SEED)
    for (let guard = 0; guard < 120; guard += 1) {
      state = advanceDay(state, 1)
      if (
        state.queue.entries.some((item) =>
          ['consultation', 'suivi_chronique', 'urgence_legere'].includes(
            item.patient.motive,
          ),
        )
      ) {
        break
      }
    }
    const entry = state.queue.entries.find((item) =>
      ['consultation', 'suivi_chronique', 'urgence_legere'].includes(item.patient.motive),
    )
    expect(entry).toBeDefined()
    if (entry === undefined) return

    const cashBefore = state.kpiTotals.cash
    const assigned = applyDayAction(state, {
      type: 'assignPatient',
      patientId: entry.patient.id,
      staffId: 'dr-2',
    })
    const assignedSnapshot = buildSnapshot(assigned)
    const consulting = assignedSnapshot.patients.find(
      (patient) => patient.id === entry.patient.id,
    )

    expect(consulting?.phase).toBe('consulting')
    expect(consulting?.assignedStaffId).toBe('dr-2')
    expect(assignedSnapshot.queue).not.toContain(entry.patient.id)
    expect(
      assignedSnapshot.staff.find((member) => member.id === 'dr-2')?.currentPatientId,
    ).toBe(entry.patient.id)
    expect(assigned.consultations).toHaveLength(1)
    const roomId = consulting?.roomId
    expect(roomId).toBeDefined()
    if (roomId !== undefined) {
      expect(() =>
        applyDayAction(assigned, { type: 'closeRoom', roomId }),
      ).toThrow(InvariantError)
    }

    const duration = assigned.consultations[0]?.durationMinutes ?? 20
    let finished = assigned
    for (let guard = 0; guard < duration + 10; guard += 1) {
      finished = advanceDay(finished, 1)
      const patient = buildSnapshot(finished).patients.find(
        (item) => item.id === entry.patient.id,
      )
      if (patient?.phase === 'left') break
    }
    const finalSnapshot = buildSnapshot(finished)

    expect(
      finalSnapshot.patients.find((patient) => patient.id === entry.patient.id)?.phase,
    ).toBe('left')
    expect(finalSnapshot.kpis.patientsSeen).toBeGreaterThanOrEqual(1)
    expect(finalSnapshot.kpis.cash).toBeGreaterThan(cashBefore)
    expect(
      finalSnapshot.staff.find((member) => member.id === 'dr-2')?.currentPatientId,
    ).toBeUndefined()
    expect(finalSnapshot.kpis.dayResult).toBeGreaterThan(0)
  })

  it('reprioritize puis reporte un patient en file', () => {
    let state = started(SEED)
    for (let guard = 0; guard < 240; guard += 1) {
      state = advanceDay(state, 1)
      const entries = state.queue.entries
      if (
        entries.length >= 2 &&
        entries.every((entry) => entry.patient.priority > 1)
      ) {
        break
      }
    }
    const last = state.queue.entries[state.queue.entries.length - 1]
    expect(last).toBeDefined()
    if (last === undefined) return
    expect(state.queue.entries.every((entry) => entry.patient.priority > 1)).toBe(true)

    const prioritized = applyDayAction(state, {
      type: 'reprioritize',
      patientId: last.patient.id,
      position: 1 as Priority,
    })
    expect(buildSnapshot(prioritized).queue[0]).toBe(last.patient.id)
    expect(
      buildSnapshot(prioritized).patients.find(
        (patient) => patient.id === last.patient.id,
      )?.priority,
    ).toBe(1)

    expect(() =>
      applyDayAction(state, {
        type: 'reprioritize',
        patientId: last.patient.id,
        position: 6,
      }),
    ).toThrow(InvariantError)

    const before = buildSnapshot(state)
    const rescheduled = applyDayAction(state, {
      type: 'reschedulePatient',
      patientId: last.patient.id,
    })
    const after = buildSnapshot(rescheduled)

    expect(after.queue).not.toContain(last.patient.id)
    expect(after.patients.find((patient) => patient.id === last.patient.id)?.phase).toBe(
      'left',
    )
    expect(after.kpis.patientsAbandoned).toBe(before.kpis.patientsAbandoned + 1)
    expect(rescheduled.reputation).toBe(
      DAY_CONFIG.reputation - DAY_CONFIG.reschedule.reputationLoss,
    )
    expect(() =>
      applyDayAction(rescheduled, {
        type: 'reschedulePatient',
        patientId: last.patient.id,
      }),
    ).toThrow(InvariantError)
  })
})

describe('journée simulée — examen, fermeture et équilibre (M7)', () => {
  it('achemine un examen vers la salle d’examen et l’équipement requis', () => {
    const exam = waitingPatient('p-exam', 'examen')
    let state = withInjectedPatient(started(SEED), exam)
    state = applyDayAction(state, {
      type: 'assignPatient',
      patientId: exam.id,
      staffId: 'tech-1',
    })

    expect(buildSnapshot(state).patients[0]?.roomId).toBe('salle-examen')

    let sawExamPhase = false
    let steps = 0
    while (state.status === 'running' && steps < 120) {
      state = advanceDay(state, 1)
      steps += 1
      const snapshot = buildSnapshot(state)
      const patient = snapshot.patients.find((item) => item.id === exam.id)
      if (patient?.phase === 'exam') {
        sawExamPhase = true
        expect(patient.roomId).toBe('salle-examen')
      }
      if (patient?.phase === 'left') break
    }

    const snapshot = buildSnapshot(state)
    expect(sawExamPhase).toBe(true)
    expect(snapshot.patients.find((patient) => patient.id === exam.id)?.phase).toBe('left')
    expect(snapshot.kpis.patientsSeen).toBe(1)
    expect(snapshot.kpis.dayResult).toBe(DAY_CONFIG.revenue.examen)
  })

  it('bloque un examen si l’équipement requis est indisponible', () => {
    const exam = waitingPatient('p-exam', 'examen')
    const base = withInjectedPatient(started(SEED), exam)
    const broken = {
      ...base,
      equipment: base.equipment.map((item) =>
        item.kind === 'ecg' ? breakEquipment(item, 30, base.tick) : item,
      ),
    }

    expect(() =>
      applyDayAction(broken, {
        type: 'assignPatient',
        patientId: exam.id,
        staffId: 'tech-1',
      }),
    ).toThrow(InvariantError)
  })

  it('gère pause, reprise et vitesse sans faire avancer le temps en pause', () => {
    let state = started(SEED)
    state = applyDayAction(state, { type: 'pause' })
    expect(state.status).toBe('paused')
    expect(state.speed).toBe(0)
    expect(advanceDay(state, 10).tick).toBe(state.tick)

    state = applyDayAction(state, { type: 'resume' })
    expect(state.status).toBe('running')
    expect(state.speed).toBe(1)

    state = applyDayAction(state, { type: 'setSpeed', speed: 4 })
    expect(state.speed).toBe(4)
    state = applyDayAction(state, { type: 'setSpeed', speed: 0 })
    expect(state.status).toBe('paused')
    expect(() =>
      applyDayAction(state, { type: 'setSpeed', speed: 3 as never }),
    ).toThrow(InvariantError)
  })

  it('ferme la journée : les patients restants partent sans consultation', () => {
    const state = untilWaiting(started(SEED), 1)
    const before = buildSnapshot(state)
    const ended = applyDayAction(state, { type: 'endDay' })
    const snapshot = buildSnapshot(ended)

    expect(snapshot.status).toBe('ended')
    expect(snapshot.speed).toBe(0)
    expect(snapshot.queue).toEqual([])
    expect(snapshot.patients.every((patient) => patient.phase === 'left')).toBe(true)
    expect(snapshot.rooms.every((room) => room.occupantIds.length === 0)).toBe(true)
    expect(snapshot.staff.every((member) => member.currentPatientId === undefined)).toBe(true)
    expect(snapshot.kpis.patientsAbandoned).toBeGreaterThan(before.kpis.patientsAbandoned)
    expect(
      snapshot.kpis.patientsSeen + snapshot.kpis.patientsAbandoned,
    ).toBe(before.patients.length)
    expect(applyDayAction(ended, { type: 'endDay' })).toBe(ended)
  })

  it('planifie une réparation payante puis appelle un renfort avec leur coût immédiat', () => {
    const base = started(SEED)
    const broken = {
      ...base,
      equipment: base.equipment.map((item) =>
        item.kind === 'ecg' ? breakEquipment(item, 120, base.tick) : item,
      ),
    }
    const repairing = applyDayAction(broken, {
      type: 'repairEquipment',
      equipmentId: 'ecg-1',
    })
    const item = repairing.equipment.find((equipmentItem) => equipmentItem.id === 'ecg-1')

    expect(item?.operational).toBe(false)
    expect(item?.repairEndsAtTick).toBe(DAY_CONFIG.repairDelayMinutes)
    expect(repairing.kpiTotals.cash).toBe(base.kpiTotals.cash - DAY_CONFIG.repairCost)
    expect(repairing.kpiTotals.dayResult).toBe(-DAY_CONFIG.repairCost)
    expect(repairing.emergencySpend).toBe(DAY_CONFIG.repairCost)
    expect(() =>
      applyDayAction(repairing, { type: 'repairEquipment', equipmentId: 'ecg-1' }),
    ).toThrow(InvariantError)

    const repaired = advanceDay(repairing, DAY_CONFIG.repairDelayMinutes)
    expect(
      repaired.equipment.find((equipmentItem) => equipmentItem.id === 'ecg-1')?.operational,
    ).toBe(true)

    const backup = applyDayAction(base, {
      type: 'callBackup',
      role: 'medecin_generaliste',
    })
    expect(backup.staff).toHaveLength(base.staff.length + 1)
    expect(backup.staff.at(-1)?.name).toContain('Renfort')
    expect(backup.kpiTotals.cash).toBe(base.kpiTotals.cash - DAY_CONFIG.backupCost)
    expect(backup.emergencySpend).toBe(DAY_CONFIG.backupCost)
  })

  it('ouvre et ferme une salle vide', () => {
    const base = started(SEED)
    const closed = applyDayAction(base, { type: 'closeRoom', roomId: 'cabinet-1' })
    expect(closed.rooms.find((room) => room.id === 'cabinet-1')?.open).toBe(false)

    const reopened = applyDayAction(closed, { type: 'openRoom', roomId: 'cabinet-1' })
    expect(reopened.rooms.find((room) => room.id === 'cabinet-1')?.open).toBe(true)
    expect(() =>
      applyDayAction(reopened, { type: 'closeRoom', roomId: 'absente' }),
    ).toThrow(InvariantError)
  })
})

describe('journée jouable de bout en bout — critères MVP (M7)', () => {
  it('déroule une journée complète quand le joueur affecte les patients', () => {
    const state = playDay(SEED, 1, true)
    const snapshot = buildSnapshot(state)

    expect(snapshot.status).toBe('ended')
    expect(snapshot.tick).toBe(DAY_LENGTH_TICKS)
    expect(snapshot.minutesOfDay).toBe(DAY_LENGTH_TICKS)
    expect(snapshot.patients.length).toBeGreaterThan(0)
    expect(snapshot.kpis.patientsSeen).toBeGreaterThan(0)
    expect(
      snapshot.kpis.patientsSeen + snapshot.kpis.patientsAbandoned,
    ).toBe(snapshot.patients.length)
    expect(snapshot.patients.every((patient) => patient.phase === 'left')).toBe(true)
    expect(snapshot.rooms.every((room) => room.occupantIds.length === 0)).toBe(true)
    expect(snapshot.staff.every((member) => member.currentPatientId === undefined)).toBe(true)
    expect(snapshot.queue).toEqual([])
    expect(snapshot.activeEvents).toEqual([])
    expect(snapshot.kpis.patientsWaiting).toBe(0)
    expect(snapshot.kpis.occupancy).toBe(0)
    expect(snapshot.score.total).toBeGreaterThanOrEqual(0)
    expect(snapshot.score.total).toBeLessThanOrEqual(100)
    expect(snapshot.score.pillars.acces.value).toBeGreaterThanOrEqual(0)
    expect(snapshot.score.pillars.acces.value).toBeLessThanOrEqual(100)
  })

  it('les décisions du joueur modifient la simulation', () => {
    const active = playDay(SEED, 1, true)
    const passive = playDay(SEED, 1, false)

    expect(buildSnapshot(passive).kpis.patientsSeen).toBe(0)
    expect(buildSnapshot(active).kpis.patientsSeen).toBeGreaterThan(0)
    expect(buildSnapshot(active).kpis.dayResult).toBeGreaterThan(
      buildSnapshot(passive).kpis.dayResult,
    )
  })

  it('est strictement reproductible à graine et actions égales', () => {
    const first: Snapshot = buildSnapshot(playDay(SEED, 1, true))
    const second: Snapshot = buildSnapshot(playDay(SEED, 1, true))

    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
    expect(JSON.stringify(buildSnapshot(playDay(SEED + 1, 1, true)))).not.toBe(
      JSON.stringify(first),
    )
  })

  it('expose le contrat Simulation : getSnapshot, dispatch et advance', () => {
    const simulation = createSimulation(SEED)
    expect(simulation.getSnapshot().status).toBe('briefing')

    const running = simulation.dispatch({ type: 'startDay' })
    expect(running.status).toBe('running')
    expect(running.activeEvents[0]?.kind).toBe('retard_medecin')

    const advanced = simulation.advance(10)
    expect(advanced.tick).toBe(10)
    expect(() => simulation.dispatch({ type: 'startDay' })).toThrow(InvariantError)

    const twin = createSimulation(SEED)
    twin.dispatch({ type: 'startDay' })
    expect(JSON.stringify(twin.advance(10))).toBe(JSON.stringify(advanced))
  })
})
