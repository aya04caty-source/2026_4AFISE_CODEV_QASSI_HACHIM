import { describe, expect, it } from 'vitest'
import type { PatientMotive } from '@/domain/contracts'
import { IllegalTransitionError, InvariantError } from '@/domain/core/errors'
import { createRandom } from '@/domain/core/random'
import { createPatient, transitionPatient, type Patient } from '@/domain/entities/patient'
import { admitPatient, createRoom, type Room } from '@/domain/entities/room'
import {
  assignStaff,
  createStaff,
  setStaffAvailability,
  type NewStaff,
  type Staff,
} from '@/domain/entities/staff'
import {
  consultationDuration,
  consultationErrorProbability,
  fatigueDurationFactor,
  finishConsultation,
  isConsultationDue,
  speedDurationFactor,
  startConsultation,
  type Consultation,
} from '@/domain/systems/consultation'
import {
  CONSULTATION_CONFIG,
  type ConsultationConfig,
} from '@/domain/systems/consultation.config'

function newStaff(overrides: Partial<NewStaff> = {}): Staff {
  return createStaff({
    id: 'staff-1',
    name: 'Dr Martin',
    role: 'medecin_generaliste',
    competence: 60,
    speed: 60,
    shiftEndsAt: 480,
    ...overrides,
  })
}

function waitingPatient(motive: PatientMotive = 'consultation', id = 'patient-1'): Patient {
  const created = createPatient({
    id,
    age: 42,
    motive,
    priority: 3,
    ...(motive === 'examen' ? { requiresEquipment: 'ecg' as const } : {}),
  })
  return transitionPatient(transitionPatient(created, 'reception'), 'waiting')
}

function cabinet(): Room {
  return createRoom({ id: 'cabinet-1', kind: 'cabinet' })
}

interface TrialInput {
  readonly staff?: Staff
  readonly shortened?: boolean
  readonly ticks?: number
}

function runConsultations(input: TrialInput, tick = 0): ReturnType<typeof finishConsultation> {
  const started = startConsultation({
    patient: waitingPatient(),
    staff: input.staff ?? newStaff(),
    room: cabinet(),
    tick,
    shortened: input.shortened,
  })
  return finishConsultation({
    consultation: started.consultation,
    patient: started.patient,
    staff: started.staff,
    room: started.room,
    tick: tick + started.consultation.durationMinutes,
    quality: createRandom(42).fork('quality'),
  })
}

function countErrors(input: TrialInput, qualitySeed = 20261220, trials = 1_500): number {
  const quality = createRandom(qualitySeed).fork('quality')
  let errors = 0

  for (let index = 0; index < trials; index += 1) {
    const started = startConsultation({
      patient: waitingPatient('consultation', `patient-${index + 1}`),
      staff: input.staff ?? newStaff(),
      room: cabinet(),
      tick: 0,
      shortened: input.shortened,
    })
    const outcome = finishConsultation({
      consultation: started.consultation,
      patient: started.patient,
      staff: started.staff,
      room: started.room,
      tick: started.consultation.endsAtTick,
      quality,
    })
    if (outcome.error) errors += 1
  }

  return errors
}

describe('consultation — durées configurées', () => {
  it('lit les durées de base dans la configuration (docs/domain-model.md §5.1)', () => {
    expect(CONSULTATION_CONFIG.baseDurationMinutes).toEqual({
      consultation: 15,
      suivi_chronique: 20,
      vaccination: 10,
      examen: 15,
      urgence_legere: 20,
    })

    const neutral = newStaff({ speed: 0, fatigue: 0 })
    for (const [motive, base] of Object.entries(CONSULTATION_CONFIG.baseDurationMinutes)) {
      expect(consultationDuration(neutral, motive as PatientMotive)).toBe(base)
    }
  })

  it('applique les facteurs de vitesse et de fatigue', () => {
    expect(speedDurationFactor(0)).toBeCloseTo(1)
    expect(speedDurationFactor(50)).toBeCloseTo(0.75)
    expect(speedDurationFactor(100)).toBeCloseTo(0.5)
    expect(fatigueDurationFactor(0)).toBeCloseTo(1)
    expect(fatigueDurationFactor(50)).toBeCloseTo(1.25)
    expect(fatigueDurationFactor(100)).toBeCloseTo(1.5)

    expect(consultationDuration(newStaff({ speed: 0, fatigue: 0 }), 'consultation')).toBe(15)
    expect(consultationDuration(newStaff({ speed: 100, fatigue: 0 }), 'consultation')).toBe(8)
    expect(consultationDuration(newStaff({ speed: 50, fatigue: 0 }), 'consultation')).toBe(11)
    expect(consultationDuration(newStaff({ speed: 0, fatigue: 100 }), 'consultation')).toBe(23)
  })

  it('combine base × vitesse × fatigue', () => {
    const staff = newStaff({ speed: 60, fatigue: 40 })

    // 20 × (1 − 0,5 × 0,6) × (1 + 0,5 × 0,4) = 16,8 → 17 minutes.
    expect(consultationDuration(staff, 'suivi_chronique')).toBe(17)
  })

  it('écourte la durée selon la configuration, sans descendre sous le minimum', () => {
    const staff = newStaff({ speed: 60, fatigue: 0 })

    expect(consultationDuration(staff, 'consultation')).toBe(11)
    expect(consultationDuration(staff, 'consultation', { shortened: true })).toBe(5)

    const tiny: ConsultationConfig = {
      ...CONSULTATION_CONFIG,
      baseDurationMinutes: { ...CONSULTATION_CONFIG.baseDurationMinutes, vaccination: 1 },
      shortenedDurationFactor: 0.1,
    }
    const fast = newStaff({ speed: 100, fatigue: 0 })
    expect(
      consultationDuration(fast, 'vaccination', { shortened: true, config: tiny }),
    ).toBe(1)
  })

  it('utilise une configuration personnalisée plutôt que des valeurs en dur', () => {
    const custom: ConsultationConfig = {
      ...CONSULTATION_CONFIG,
      baseDurationMinutes: { ...CONSULTATION_CONFIG.baseDurationMinutes, consultation: 30 },
      speedFactor: { atZero: 1, atHundred: 1 },
      fatigueFactor: { atZero: 1, atHundred: 1 },
    }
    const staff = newStaff({ speed: 100, fatigue: 100 })

    expect(consultationDuration(staff, 'consultation', { config: custom })).toBe(30)
  })

  it('refuse un état de professionnel invalide', () => {
    const invalid = { ...newStaff(), speed: 150 }

    expect(() => consultationDuration(invalid, 'consultation')).toThrow(InvariantError)
    expect(() => speedDurationFactor(-1)).toThrow(InvariantError)
    expect(() => fatigueDurationFactor(101)).toThrow(InvariantError)
  })
})

describe('consultation — probabilité d’erreur', () => {
  it('dépend de la compétence, de la fatigue et du caractère écourté', () => {
    const base = newStaff({ competence: 60, fatigue: 40 })

    // 0,08 × (1 − 0,75 × 0,6) × (1 + 0,5 × 0,4) = 0,0528.
    expect(consultationErrorProbability(base)).toBeCloseTo(0.0528)
    expect(consultationErrorProbability(base, { shortened: true })).toBeCloseTo(0.1056)
    expect(consultationErrorProbability(newStaff({ competence: 100, fatigue: 0 }))).toBeCloseTo(0.02)
    expect(consultationErrorProbability(newStaff({ competence: 0, fatigue: 0 }))).toBeCloseTo(0.08)
  })

  it('augmente fortement au seuil de fatigue de 80', () => {
    const almost = consultationErrorProbability(newStaff({ fatigue: 79 }))
    const threshold = consultationErrorProbability(newStaff({ fatigue: 80 }))
    const rested = consultationErrorProbability(newStaff({ fatigue: 20 }))
    const exhausted = consultationErrorProbability(newStaff({ fatigue: 85 }))

    expect(threshold).toBeGreaterThan(almost * 2.9)
    expect(exhausted).toBeGreaterThan(rested * 3)
  })

  it('reste bornée dans [0, 1] même avec des réglages extrêmes', () => {
    const custom: ConsultationConfig = {
      ...CONSULTATION_CONFIG,
      error: { ...CONSULTATION_CONFIG.error, baseProbability: 0.8 },
    }
    const probability = consultationErrorProbability(
      newStaff({ competence: 0, fatigue: 100 }),
      { shortened: true, config: custom },
    )

    expect(probability).toBeLessThanOrEqual(custom.error.maxProbability)
    expect(probability).toBeGreaterThanOrEqual(0)
  })

  it('un professionnel fatigué (≥ 80) produit significativement plus d’erreurs', () => {
    const rested = countErrors({ staff: newStaff({ fatigue: 20 }) })
    const fatigued = countErrors({ staff: newStaff({ fatigue: 85 }) })

    expect(fatigued).toBeGreaterThan(rested * 2.5)
  })

  it('une consultation écourtée produit plus d’erreurs', () => {
    const normal = countErrors({ staff: newStaff({ fatigue: 20 }) })
    const shortened = countErrors({ staff: newStaff({ fatigue: 20 }), shortened: true })

    expect(shortened).toBeGreaterThan(normal * 1.5)
  })

  it('refuse un professionnel incohérent', () => {
    const invalid = { ...newStaff(), fatigue: -1 }

    expect(() => consultationErrorProbability(invalid)).toThrow(InvariantError)
  })
})

describe('consultation — cycle de vie et libération des ressources', () => {
  it('démarre une consultation : patient, professionnel et salle occupés', () => {
    const patient = waitingPatient()
    const staff = newStaff()
    const room = cabinet()

    const started = startConsultation({ patient, staff, room, tick: 10 })
    const { consultation } = started

    expect(started.patient.phase).toBe('consulting')
    expect(started.patient.assignedStaffId).toBe('staff-1')
    expect(started.patient.roomId).toBe('cabinet-1')
    expect(started.staff.currentPatientId).toBe('patient-1')
    expect(started.staff.roomId).toBe('cabinet-1')
    expect(started.room.occupantIds).toEqual(['patient-1'])
    expect(consultation).toMatchObject({
      patientId: 'patient-1',
      staffId: 'staff-1',
      roomId: 'cabinet-1',
      startedAtTick: 10,
      durationMinutes: 11,
      endsAtTick: 21,
      shortened: false,
    })
    expect(consultation.errorProbability).toBeCloseTo(
      consultationErrorProbability(staff, { shortened: false }),
    )

    // Aucune mutation partagée des entités d'entrée.
    expect(patient.phase).toBe('waiting')
    expect(staff.currentPatientId).toBeUndefined()
    expect(room.occupantIds).toEqual([])
  })

  it('refuse de terminer avant l’échéance, puis libère salle et professionnel', () => {
    const started = startConsultation({
      patient: waitingPatient(),
      staff: newStaff(),
      room: cabinet(),
      tick: 10,
    })
    const { consultation } = started

    expect(isConsultationDue(consultation, 20)).toBe(false)
    expect(isConsultationDue(consultation, 21)).toBe(true)
    expect(() =>
      finishConsultation({
        consultation,
        patient: started.patient,
        staff: started.staff,
        room: started.room,
        tick: 20,
        quality: createRandom(1).fork('quality'),
      }),
    ).toThrow(InvariantError)

    const outcome = finishConsultation({
      consultation,
      patient: started.patient,
      staff: started.staff,
      room: started.room,
      tick: 21,
      quality: createRandom(1).fork('quality'),
    })

    expect(outcome.patient.phase).toBe('billing')
    expect(outcome.patient.assignedStaffId).toBeUndefined()
    expect(outcome.patient.roomId).toBeUndefined()
    expect(outcome.staff.currentPatientId).toBeUndefined()
    expect(outcome.staff.roomId).toBeUndefined()
    expect(outcome.staff.available).toBe(true)
    expect(outcome.room.occupantIds).toEqual([])
    expect(outcome.room.open).toBe(true)
    expect(outcome.durationMinutes).toBe(11)
    expect(outcome.shortened).toBe(false)
    expect(outcome.errorProbability).toBe(consultation.errorProbability)
    expect(typeof outcome.error).toBe('boolean')

    // Le patient poursuit son parcours jusqu'au départ.
    const leaving = transitionPatient(outcome.patient, 'leaving')
    const left = transitionPatient(leaving, 'left')
    expect(left.phase).toBe('left')
  })

  it('tire l’erreur dans le flux qualité, de façon reproductible', () => {
    const always: ConsultationConfig = {
      ...CONSULTATION_CONFIG,
      error: {
        ...CONSULTATION_CONFIG.error,
        baseProbability: 1,
        competenceReduction: 0,
        fatigueSlope: 0,
        maxProbability: 1,
      },
    }
    const never: ConsultationConfig = {
      ...CONSULTATION_CONFIG,
      error: { ...CONSULTATION_CONFIG.error, baseProbability: 0 },
    }
    const run = (config: ConsultationConfig) => {
      const started = startConsultation({
        patient: waitingPatient(),
        staff: newStaff(),
        room: cabinet(),
        tick: 0,
        config,
      })
      return finishConsultation({
        consultation: started.consultation,
        patient: started.patient,
        staff: started.staff,
        room: started.room,
        tick: started.consultation.endsAtTick,
        quality: createRandom(20261220).fork('quality'),
      }).error
    }

    expect(run(always)).toBe(true)
    expect(run(never)).toBe(false)

    const first = runConsultations({})
    const second = runConsultations({})
    expect(second).toEqual(first)
  })

  it('enregistre le caractère écourté dans la consultation et le résultat', () => {
    const shortened = startConsultation({
      patient: waitingPatient(),
      staff: newStaff({ speed: 60, fatigue: 0 }),
      room: cabinet(),
      tick: 10,
      shortened: true,
    })
    const outcome = finishConsultation({
      consultation: shortened.consultation,
      patient: shortened.patient,
      staff: shortened.staff,
      room: shortened.room,
      tick: shortened.consultation.endsAtTick,
      quality: createRandom(3).fork('quality'),
    })

    expect(shortened.consultation.shortened).toBe(true)
    expect(shortened.consultation.durationMinutes).toBe(5)
    expect(shortened.consultation.endsAtTick).toBe(15)
    expect(outcome.shortened).toBe(true)
    expect(outcome.durationMinutes).toBe(5)
    expect(shortened.consultation.errorProbability).toBeCloseTo(
      consultationErrorProbability(newStaff({ speed: 60, fatigue: 0 }), { shortened: true }),
    )
  })

  it('refuse de démarrer dans un état invalide', () => {
    const waiting = waitingPatient()
    const staff = newStaff()
    const room = cabinet()

    expect(() =>
      startConsultation({
        patient: createPatient({ id: 'patient-2', age: 30, motive: 'consultation', priority: 3 }),
        staff,
        room,
        tick: 0,
      }),
    ).toThrow(IllegalTransitionError)

    const busyStaff = assignStaff(newStaff(), 'patient-9', 'cabinet-1')
    expect(() => startConsultation({ patient: waiting, staff: busyStaff, room, tick: 0 })).toThrow(
      InvariantError,
    )

    expect(() =>
      startConsultation({ patient: waiting, staff: setStaffAvailability(staff, false), room, tick: 0 }),
    ).toThrow(InvariantError)

    const occupied = admitPatient(cabinet(), 'patient-9')
    expect(() => startConsultation({ patient: waiting, staff, room: occupied, tick: 0 })).toThrow(
      InvariantError,
    )

    expect(() => startConsultation({ patient: waiting, staff, room, tick: -1 })).toThrow(RangeError)
    expect(() => startConsultation({ patient: waiting, staff, room, tick: 1.5 })).toThrow(RangeError)
  })

  it('refuse de terminer une consultation incohérente', () => {
    const started = startConsultation({
      patient: waitingPatient(),
      staff: newStaff(),
      room: cabinet(),
      tick: 0,
    })
    const quality = createRandom(1).fork('quality')
    const otherPatient = transitionPatient(
      transitionPatient(
        createPatient({ id: 'patient-9', age: 30, motive: 'consultation', priority: 3 }),
        'reception',
      ),
      'waiting',
    )
    const base = {
      consultation: started.consultation as Consultation,
      patient: started.patient,
      staff: started.staff,
      room: started.room,
      tick: started.consultation.endsAtTick,
      quality,
    }

    expect(() => finishConsultation({ ...base, patient: otherPatient })).toThrow(InvariantError)
    expect(() =>
      finishConsultation({ ...base, staff: newStaff({ id: 'staff-2' }) }),
    ).toThrow(InvariantError)
    expect(() =>
      finishConsultation({ ...base, room: createRoom({ id: 'cabinet-2', kind: 'cabinet' }) }),
    ).toThrow(InvariantError)
    expect(() => finishConsultation({ ...base, tick: -1 })).toThrow(RangeError)
  })

  it('oriente un examen vers la phase exam en gardant la salle occupée', () => {
    const started = startConsultation({
      patient: waitingPatient('examen'),
      staff: newStaff(),
      room: cabinet(),
      tick: 0,
    })
    const outcome = finishConsultation({
      consultation: started.consultation,
      patient: started.patient,
      staff: started.staff,
      room: started.room,
      tick: started.consultation.endsAtTick,
      quality: createRandom(1).fork('quality'),
      nextPhase: 'exam',
    })

    expect(outcome.patient.phase).toBe('exam')
    expect(outcome.patient.requiresEquipment).toBe('ecg')
    expect(outcome.patient.assignedStaffId).toBeUndefined()
    expect(outcome.patient.roomId).toBe('cabinet-1')
    expect(outcome.staff.currentPatientId).toBeUndefined()
    expect(outcome.room.occupantIds).toEqual(['patient-1'])
  })

  it('refuse la phase exam sans équipement requis', () => {
    const started = startConsultation({
      patient: waitingPatient('consultation'),
      staff: newStaff(),
      room: cabinet(),
      tick: 0,
    })

    expect(() =>
      finishConsultation({
        consultation: started.consultation,
        patient: started.patient,
        staff: started.staff,
        room: started.room,
        tick: started.consultation.endsAtTick,
        quality: createRandom(1).fork('quality'),
        nextPhase: 'exam',
      }),
    ).toThrow(InvariantError)
  })
})
