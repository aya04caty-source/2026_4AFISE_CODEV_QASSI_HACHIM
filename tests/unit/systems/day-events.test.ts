import { describe, expect, it } from 'vitest'
import type { EquipmentKind, PatientId } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { createPatient, transitionPatient, type Patient } from '@/domain/entities/patient'
import { admitPatient } from '@/domain/entities/room'
import { EVENTS_CONFIG, type EventsConfig } from '@/domain/events/events.config'
import {
  advanceDay,
  applyDayAction,
  createDay,
  type DayState,
} from '@/domain/systems/day'
import { DAY_CONFIG, type DayConfig } from '@/domain/systems/day.config'
import { buildSnapshot } from '@/domain/systems/day-snapshot'
import { createQueue, enqueue } from '@/domain/systems/queue'
import { recordKpiArrival } from '@/domain/score/kpis'

const SEED = 20261221
const PANNE_ECG = EVENTS_CONFIG.definitions.panne_equipement

function configWithEvents(overrides: Partial<EventsConfig>): DayConfig {
  return { ...DAY_CONFIG, events: { ...EVENTS_CONFIG, ...overrides } }
}

function startedDay(
  day = 1,
  config: DayConfig = DAY_CONFIG,
  seed = SEED,
): DayState {
  return applyDayAction(createDay(seed, { day, config }), { type: 'startDay' }, config)
}

function waitingPatient(
  id: PatientId,
  motive: Patient['motive'],
  equipment?: EquipmentKind,
): Patient {
  const created = createPatient({
    id,
    age: 42,
    motive,
    priority: 2,
    ...(motive === 'examen' ? { requiresEquipment: equipment ?? 'ecg' } : {}),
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

describe('vague de grippe (M8)', () => {
  it('se déclenche au jour 2 pendant 180 minutes', () => {
    let state = advanceDay(startedDay(2), 59)
    expect(state.activeEvents).toEqual([])

    state = advanceDay(state, 1)
    const event = state.activeEvents.find((item) => item.kind === 'vague_grippe')
    expect(state.tick).toBe(60)
    expect(event?.label).toBe('Vague de grippe')
    expect(event?.endsAtTick).toBe(
      60 + EVENTS_CONFIG.definitions.vague_grippe.durationMinutes,
    )

    state = advanceDay(state, 180)
    expect(state.tick).toBe(240)
    expect(state.activeEvents.some((item) => item.kind === 'vague_grippe')).toBe(false)
    expect(state.log.some((entry) => entry.message.includes('Vague de grippe terminé'))).toBe(
      true,
    )
  })

  it('multiplie les arrivées et allonge les consultations pendant la vague', () => {
    const baselineConfig = configWithEvents({ fixedDays: { 2: [] } })
    const baseline = advanceDay(startedDay(2, baselineConfig), 240)
    const vague = advanceDay(startedDay(2), 240)

    expect(vague.kpiTotals.counters.arrived).toBeGreaterThan(
      baseline.kpiTotals.counters.arrived,
    )
    expect(vague.log.some((entry) => entry.message.includes('Vague de grippe'))).toBe(true)

    const patient = waitingPatient('p-grippe', 'consultation')
    const baseAt60 = withInjectedPatient(advanceDay(startedDay(2, baselineConfig), 60), patient)
    const vagueAt60 = withInjectedPatient(advanceDay(startedDay(2), 60), patient)
    const baseAssigned = applyDayAction(
      baseAt60,
      { type: 'assignPatient', patientId: patient.id, staffId: 'dr-2' },
      baselineConfig,
    )
    const vagueAssigned = applyDayAction(
      vagueAt60,
      { type: 'assignPatient', patientId: patient.id, staffId: 'dr-2' },
      DAY_CONFIG,
    )
    const baseDuration = baseAssigned.consultations.find(
      (item) => item.patientId === patient.id,
    )?.durationMinutes
    const vagueDuration = vagueAssigned.consultations.find(
      (item) => item.patientId === patient.id,
    )?.durationMinutes
    expect(baseDuration).toBeDefined()
    expect(vagueDuration).toBe((baseDuration ?? 0) + 5)
  })

  it('accentue la perte de satisfaction en attente', () => {
    const baselineConfig = configWithEvents({ fixedDays: { 2: [] } })
    const patient = waitingPatient('p-wait', 'consultation')
    const baseline = advanceDay(
      withInjectedPatient(advanceDay(startedDay(2, baselineConfig), 60), patient),
      1,
      baselineConfig,
    )
    const vague = advanceDay(
      withInjectedPatient(advanceDay(startedDay(2), 60), patient),
      1,
      DAY_CONFIG,
    )
    const basePatient = baseline.queue.entries.find(
      (entry) => entry.patient.id === patient.id,
    )?.patient
    const vaguePatient = vague.queue.entries.find(
      (entry) => entry.patient.id === patient.id,
    )?.patient

    expect(basePatient?.satisfaction).toBe(99.3)
    expect(vaguePatient?.satisfaction).toBe(98.9)
  })

  it('dégrade la réputation quand la salle d’attente est saturée', () => {
    const at60 = advanceDay(startedDay(2), 60)
    const waitingRoom = at60.rooms.find((room) => room.kind === 'salle_attente')
    if (waitingRoom === undefined) throw new Error("Salle d'attente absente")

    const cleared: DayState = {
      ...at60,
      reputation: 50,
      patients: [],
      queue: createQueue(),
      rooms: at60.rooms.map((room) =>
        room.id === waitingRoom.id ? { ...room, occupantIds: [] } : room,
      ),
    }
    const saturated: DayState = {
      ...cleared,
      rooms: cleared.rooms.map((room) =>
        room.id === waitingRoom.id
          ? {
              ...room,
              occupantIds: Array.from(
                { length: waitingRoom.capacity },
                (_, index) => `occupant-${index}`,
              ),
            }
          : room,
      ),
    }

    const clearAfter = advanceDay(cleared, 1)
    const saturatedAfter = advanceDay(saturated, 1)

    expect(clearAfter.reputation).toBe(50)
    expect(saturatedAfter.reputation).toBeCloseTo(
      50 - EVENTS_CONFIG.vagueGrippe.contagionReputationLossPerMinute,
      4,
    )
  })
})

describe('panne de l’ECG et réparations (M8)', () => {
  it('déclenche la panne au jour 3 et bloque les examens qui dépendent de l’ECG', () => {
    let state = advanceDay(startedDay(3), 29)
    expect(state.tick).toBe(29)
    expect(state.equipment.find((item) => item.id === 'ecg-1')?.operational).toBe(true)

    state = advanceDay(state, 1)
    const event = state.activeEvents.find((item) => item.kind === 'panne_equipement')
    const ecg = state.equipment.find((item) => item.id === 'ecg-1')

    expect(state.tick).toBe(30)
    expect(event?.label).toBe("Panne de l'ECG")
    expect(ecg?.operational).toBe(false)
    expect(ecg?.repairEndsAtTick).toBe(30 + PANNE_ECG.durationMinutes)

    const exam = waitingPatient('p-ecg', 'examen', 'ecg')
    state = withInjectedPatient(state, exam)
    expect(() =>
      applyDayAction(
        state,
        { type: 'assignPatient', patientId: exam.id, staffId: 'tech-1' },
        DAY_CONFIG,
      ),
    ).toThrow(InvariantError)

    const echoExam = waitingPatient('p-echo', 'examen', 'echo')
    state = withInjectedPatient(state, echoExam)
    const assigned = applyDayAction(
      state,
      { type: 'assignPatient', patientId: echoExam.id, staffId: 'tech-1' },
      DAY_CONFIG,
    )
    expect(
      buildSnapshot(assigned).patients.find((patient) => patient.id === echoExam.id)
        ?.phase,
    ).toBe('consulting')
  })

  it('répare sur action : coût immédiat, délai d’indisponibilité, puis remise en service', () => {
    let state = advanceDay(startedDay(3), 30)
    const cashBefore = state.kpiTotals.cash
    const tick = state.tick

    const repairing = applyDayAction(
      state,
      { type: 'repairEquipment', equipmentId: 'ecg-1' },
      DAY_CONFIG,
    )
    const ecg = repairing.equipment.find((item) => item.id === 'ecg-1')
    const event = repairing.activeEvents.find((item) => item.kind === 'panne_equipement')

    expect(ecg?.operational).toBe(false)
    expect(ecg?.repairEndsAtTick).toBe(tick + DAY_CONFIG.repairDelayMinutes)
    expect(event?.endsAtTick).toBe(tick + DAY_CONFIG.repairDelayMinutes)
    expect(repairing.kpiTotals.cash).toBe(cashBefore - DAY_CONFIG.repairCost)
    expect(repairing.kpiTotals.dayResult).toBe(-DAY_CONFIG.repairCost)

    expect(() =>
      applyDayAction(
        repairing,
        { type: 'repairEquipment', equipmentId: 'ecg-1' },
        DAY_CONFIG,
      ),
    ).toThrow(InvariantError)

    state = advanceDay(repairing, DAY_CONFIG.repairDelayMinutes, DAY_CONFIG)
    expect(state.equipment.find((item) => item.id === 'ecg-1')?.operational).toBe(true)
    expect(state.activeEvents.some((item) => item.kind === 'panne_equipement')).toBe(false)
  })

  it('remet l’ECG en service automatiquement à la fin de la panne', () => {
    let state = advanceDay(startedDay(3), 30)
    state = advanceDay(state, PANNE_ECG.durationMinutes + 1, DAY_CONFIG)

    expect(state.tick).toBe(30 + PANNE_ECG.durationMinutes + 1)
    expect(state.equipment.find((item) => item.id === 'ecg-1')?.operational).toBe(true)
    expect(state.activeEvents.some((item) => item.kind === 'panne_equipement')).toBe(false)
  })
})

describe('contrôle surprise (M8)', () => {
  function controlDay(seed = SEED): { config: DayConfig; state: DayState } {
    const config = configWithEvents({ fixedDays: { 3: ['controle_ars'] } })
    const state = advanceDay(startedDay(3, config, seed), 239, config)
    return { config, state }
  }

  it('récompense une journée disciplinée par un gain de réputation', () => {
    const { config, state } = controlDay()
    const disciplined: DayState = {
      ...state,
      rooms: state.rooms.map((room) => ({ ...room, occupantIds: [] })),
      patients: [],
      queue: createQueue(),
      peakWaitMinutes: 5,
      reputation: 50,
      kpiTotals: {
        ...state.kpiTotals,
        counters: { arrived: 10, seen: 10, abandoned: 0, waitMinutes: 30 },
      },
      log: [{ tick: 0, level: 'info', message: 'Journée démarrée.' }],
    }
    const controlled = advanceDay(disciplined, 1, config)
    const event = controlled.activeEvents.find((item) => item.kind === 'controle_ars')

    expect(controlled.tick).toBe(240)
    expect(event?.label).toBe('Contrôle surprise')
    expect(event?.description).toContain('Conformité : 100/100')
    expect(controlled.reputation).toBe(
      50 + EVENTS_CONFIG.controleSurprise.reputationGoodDelta,
    )
    expect(
      controlled.log.some((entry) => entry.message.includes('Contrôle surprise')),
    ).toBe(true)
  })

  it('sanctionne une journée saturée, longue et peu conforme', () => {
    const { config, state } = controlDay()
    const waitingRoom = state.rooms.find((room) => room.kind === 'salle_attente')
    if (waitingRoom === undefined) throw new Error("Salle d'attente absente")
    const saturated: DayState = {
      ...state,
      rooms: state.rooms.map((room) =>
        room.id === waitingRoom.id
          ? {
              ...room,
              occupantIds: Array.from({ length: 10 }, (_, index) => `occupant-${index}`),
            }
          : room,
      ),
      peakWaitMinutes: 50,
      reputation: 50,
      kpiTotals: {
        ...state.kpiTotals,
        counters: { ...state.kpiTotals.counters, arrived: 10, abandoned: 2 },
      },
      log: [
        { tick: 0, level: 'info', message: 'Journée démarrée.' },
        { tick: 100, level: 'warn', message: 'Incident de conformité.' },
      ],
    }
    const controlled = advanceDay(saturated, 1, config)
    const event = controlled.activeEvents.find((item) => item.kind === 'controle_ars')

    expect(controlled.reputation).toBe(
      50 + EVENTS_CONFIG.controleSurprise.reputationBadDelta,
    )
    expect(event?.description).toContain('réputation -3')
    expect(
      controlled.log.some(
        (entry) => entry.level === 'critical' && entry.message.includes('Contrôle surprise'),
      ),
    ).toBe(true)
  })
})

describe('patient mystère (M8)', () => {
  it('injecte un parcours atypique routé vers le technicien et le laboratoire', () => {
    const config = configWithEvents({ fixedDays: { 1: ['patient_mystere'] } })
    let state = startedDay(1, config)
    expect(state.patients).toHaveLength(0)

    state = advanceDay(state, 90, config)
    const event = state.activeEvents.find((item) => item.kind === 'patient_mystere')
    expect(event?.label).toBe('Patient mystère')

    const injected = state.patients.find(
      (patient) =>
        patient.age === EVENTS_CONFIG.patientMystere.age &&
        patient.motive === 'examen' &&
        patient.priority === EVENTS_CONFIG.patientMystere.priority &&
        patient.chronic &&
        patient.requiresEquipment === 'analyseur_biologie',
    )
    if (injected === undefined) throw new Error('Patient mystère absent')
    expect(injected.phase).toBe('reception')

    // L'accueil dure 2 min avant l'entrée en file.
    if (injected.phase === 'reception') {
      state = advanceDay(state, DAY_CONFIG.receptionMinutes, config)
    }
    const waiting = state.patients.find((patient) => patient.id === injected.id)
    expect(waiting?.phase).toBe('waiting')
    expect(state.queue.entries.some((entry) => entry.patient.id === injected.id)).toBe(true)

    state = applyDayAction(
      state,
      { type: 'assignPatient', patientId: injected.id, staffId: 'tech-1' },
      config,
    )
    const consulting = buildSnapshot(state).patients.find(
      (patient) => patient.id === injected.id,
    )
    expect(consulting?.phase).toBe('consulting')
    expect(consulting?.roomId).toBe('labo')

    for (let step = 0; step < 120 && state.status === 'running'; step += 1) {
      state = advanceDay(state, 1, config)
      const phase = buildSnapshot(state).patients.find(
        (patient) => patient.id === injected.id,
      )?.phase
      if (phase === 'left') break
    }
    const snapshot = buildSnapshot(state)
    expect(snapshot.patients.find((patient) => patient.id === injected.id)?.phase).toBe(
      'left',
    )
    expect(snapshot.kpis.patientsSeen).toBeGreaterThanOrEqual(1)
  })
})

describe('combinaisons et déterminisme (M8)', () => {
  interface PlayedDay {
    readonly snapshot: string
    readonly kinds: readonly string[]
  }

  function playEventDay(day: number, listen: boolean): PlayedDay {
    let state = startedDay(day)
    const seen = new Set<string>()
    while (state.status === 'running') {
      state = advanceDay(state, 1)
      for (const event of state.activeEvents) seen.add(event.kind)
      if (listen && state.queue.entries.length > 0) {
        const patient = state.queue.entries[0]?.patient
        if (patient !== undefined) {
          const staff = state.staff.find(
            (member) =>
              member.available &&
              member.currentPatientId === undefined &&
              DAY_CONFIG.allowedRoles[patient.motive].includes(member.role),
          )
          if (staff !== undefined) {
            try {
              state = applyDayAction(state, {
                type: 'assignPatient',
                patientId: patient.id,
                staffId: staff.id,
              })
            } catch (error) {
              if (!(error instanceof InvariantError)) throw error
            }
          }
        }
      }
    }
    return {
      snapshot: JSON.stringify(buildSnapshot(state)),
      kinds: [...seen].sort(),
    }
  }

  it('joue le jour 4 avec deux événements combinés, de façon déterministe', () => {
    const first = playEventDay(4, true)
    const second = playEventDay(4, true)

    expect(second).toEqual(first)
    expect(first.kinds).toHaveLength(EVENTS_CONFIG.day4DrawCount)
    expect(new Set(first.kinds).size).toBe(first.kinds.length)
  })

  it('joue le jour 5 avec trois événements distincts, de façon déterministe', () => {
    const first = playEventDay(5, false)
    const second = playEventDay(5, false)

    expect(second).toEqual(first)
    expect(first.snapshot).not.toBe('')
    expect(first.kinds).toHaveLength(EVENTS_CONFIG.day5DrawCount)
    expect(new Set(first.kinds).size).toBe(first.kinds.length)
  })
})
