import { describe, expect, it } from 'vitest'
import { breakEquipment, createEquipment } from '@/domain/entities/equipment'
import { createPatient, type Patient } from '@/domain/entities/patient'
import { closeRoom, createRoom } from '@/domain/entities/room'
import { createStaff, setStaffAvailability, type Staff } from '@/domain/entities/staff'
import {
  EMPTY_COORDINATION_COUNTERS,
  EMPTY_RESILIENCE_STATE,
  averageRecoveryMinutes,
  coordinationRatio,
  finalizeResilience,
  recordCoordinationSample,
  recordResilienceSample,
  waitingPressure,
  type ResilienceConfig,
} from '@/domain/systems/day-metrics'
import { DAY_CONFIG } from '@/domain/systems/day.config'

function patient(id: string, satisfaction = 100, motive: Patient['motive'] = 'consultation'): Patient {
  return {
    ...createPatient({ id, age: 40, motive, priority: 3 }),
    phase: 'waiting',
    satisfaction,
  }
}

function doctor(id: string, overrides: Partial<Staff> = {}): Staff {
  return {
    ...createStaff({
      id,
      name: id,
      role: 'medecin_generaliste',
      competence: 60,
      speed: 60,
      shiftEndsAt: 480,
    }),
    ...overrides,
  }
}

describe('mesures de coordination — PRD §8.1', () => {
  it('compte temps morts, conflits de salle et exclut les indisponibles', () => {
    const freeDoctor = doctor('dr-free')
    const busyDoctor = doctor('dr-busy', { currentPatientId: 'p-busy', roomId: 'cabinet-3' })
    const nurse = createStaff({
      id: 'inf-1',
      name: 'IDE',
      role: 'infirmier',
      competence: 60,
      speed: 60,
      shiftEndsAt: 480,
    })
    const absent = setStaffAvailability(doctor('dr-absent'), false)
    const waiting = [patient('p-1')]
    const cabinet = createRoom({ id: 'cabinet-1', kind: 'cabinet' })
    const equipment = [createEquipment({ id: 'ecg-1', kind: 'ecg' })]

    const idle = recordCoordinationSample(EMPTY_COORDINATION_COUNTERS, {
      staff: [freeDoctor, busyDoctor, nurse, absent],
      waiting,
      rooms: [cabinet],
      equipment,
      config: DAY_CONFIG,
    })
    expect(idle).toEqual({ staffMinutes: 3, idleMinutes: 1, roomBlockedMinutes: 0 })
    expect(coordinationRatio(idle)).toBeCloseTo(1 - 1 / 3)

    const blocked = recordCoordinationSample(idle, {
      staff: [freeDoctor, busyDoctor, nurse, absent],
      waiting,
      rooms: [closeRoom(cabinet)],
      equipment,
      config: DAY_CONFIG,
    })
    expect(blocked).toEqual({ staffMinutes: 6, idleMinutes: 1, roomBlockedMinutes: 1 })
    expect(coordinationRatio(blocked)).toBeCloseTo(1 - 2 / 6)
  })

  it('ne compte pas un patient dont l’équipement requis est en panne', () => {
    const exam = createPatient({
      id: 'p-exam',
      age: 50,
      motive: 'examen',
      priority: 2,
      requiresEquipment: 'ecg',
    })
    const technician = createStaff({
      id: 'tech-1',
      name: 'Technicien',
      role: 'technicien',
      competence: 60,
      speed: 60,
      shiftEndsAt: 480,
    })
    const ecg = breakEquipment(
      createEquipment({ id: 'ecg-1', kind: 'ecg' }),
      30,
      0,
    )

    const counters = recordCoordinationSample(EMPTY_COORDINATION_COUNTERS, {
      staff: [technician],
      waiting: [{ ...exam, phase: 'waiting' }],
      rooms: [createRoom({ id: 'salle-examen', kind: 'salle_examen' })],
      equipment: [ecg],
      config: DAY_CONFIG,
    })

    expect(counters).toEqual({ staffMinutes: 1, idleMinutes: 0, roomBlockedMinutes: 0 })
  })

  it('borne le ratio et retourne 100 % sans temps de personnel', () => {
    expect(coordinationRatio(EMPTY_COORDINATION_COUNTERS)).toBe(1)
    expect(
      coordinationRatio({ staffMinutes: 2, idleMinutes: 2, roomBlockedMinutes: 1 }),
    ).toBe(0)
  })
})

describe('mesures de résilience — PRD §8.1', () => {
  const config: ResilienceConfig = { normalMaxQueue: 1, normalMinSatisfaction: 70 }
  const event = { id: 'e-1', kind: 'vague_grippe' as const, endsAtTick: 5 }

  it('calcule la pression d’attente depuis la file et la satisfaction', () => {
    expect(waitingPressure([])).toEqual({ queueLength: 0, waitingSatisfaction: 100 })
    expect(waitingPressure([patient('p-1', 80), patient('p-2', 60)])).toEqual({
      queueLength: 2,
      waitingSatisfaction: 70,
    })
  })

  it('mesure le délai entre le pic d’un événement et le retour à la normale', () => {
    let state = EMPTY_RESILIENCE_STATE
    state = recordResilienceSample(
      state,
      { queueLength: 3, waitingSatisfaction: 50 },
      [event],
      0,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 5, waitingSatisfaction: 40 },
      [event],
      1,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 2, waitingSatisfaction: 80 },
      [event],
      2,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 1, waitingSatisfaction: 75 },
      [event],
      3,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 1, waitingSatisfaction: 75 },
      [],
      5,
      config,
    )

    expect(state.pending).toEqual([])
    expect(state.episodes).toBe(1)
    expect(state.recoveryMinutes).toBe(2)
    expect(averageRecoveryMinutes(state)).toBe(2)
  })

  it('donne 0 minute à un événement absorbé sans dégradation', () => {
    let state = recordResilienceSample(
      EMPTY_RESILIENCE_STATE,
      { queueLength: 0, waitingSatisfaction: 100 },
      [{ id: 'e-2', kind: 'controle_ars', endsAtTick: 2 }],
      0,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 0, waitingSatisfaction: 100 },
      [],
      2,
      config,
    )

    expect(state.episodes).toBe(1)
    expect(state.recoveryMinutes).toBe(0)
  })

  it('retient un rétablissement inachevé jusqu’à la fermeture', () => {
    let state = recordResilienceSample(
      EMPTY_RESILIENCE_STATE,
      { queueLength: 4, waitingSatisfaction: 30 },
      [event],
      0,
      config,
    )
    state = recordResilienceSample(
      state,
      { queueLength: 3, waitingSatisfaction: 40 },
      [],
      10,
      config,
    )
    state = finalizeResilience(state, 30)

    expect(state.pending).toEqual([])
    expect(state.episodes).toBe(1)
    expect(state.recoveryMinutes).toBe(30)
    expect(averageRecoveryMinutes(EMPTY_RESILIENCE_STATE)).toBe(0)
  })
})
