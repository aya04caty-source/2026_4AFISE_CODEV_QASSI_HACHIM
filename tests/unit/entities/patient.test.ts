import { describe, expect, it } from 'vitest'
import {
  canTransition,
  createPatient,
  transitionPatient,
  waitPatient,
  assertPatientInvariants,
  type Patient,
} from '@/domain/entities/patient'
import { IllegalTransitionError, InvariantError } from '@/domain/core/errors'

function newPatient(overrides: Partial<Parameters<typeof createPatient>[0]> = {}): Patient {
  return createPatient({
    id: 'patient-1',
    age: 42,
    motive: 'consultation',
    priority: 3,
    ...overrides,
  })
}

function toWaiting(patient: Patient): Patient {
  return transitionPatient(transitionPatient(patient, 'reception'), 'waiting')
}

function toConsulting(patient: Patient): Patient {
  return transitionPatient(toWaiting(patient), 'consulting', {
    staffId: 'staff-1',
    roomId: 'cabinet-1',
  })
}

describe('patient — création et invariants', () => {
  it('démarre en arrivée, avec une patience et une satisfaction pleines', () => {
    const patient = newPatient()

    expect(patient.phase).toBe('arriving')
    expect(patient.patience).toBe(100)
    expect(patient.satisfaction).toBe(100)
    expect(patient.waitedMinutes).toBe(0)
  })

  it('refuse un identifiant vide, un âge ou une priorité hors bornes', () => {
    expect(() => newPatient({ id: '  ' })).toThrow(InvariantError)
    expect(() => newPatient({ age: -1 })).toThrow(InvariantError)
    expect(() => newPatient({ age: 121 })).toThrow(InvariantError)
    expect(() => newPatient({ age: 42.5 })).toThrow(InvariantError)
    expect(() => newPatient({ priority: 0 as never })).toThrow(InvariantError)
    expect(() => newPatient({ priority: 6 as never })).toThrow(InvariantError)
  })

  it('exige un équipement pour un examen et l’interdit pour les autres motifs', () => {
    expect(() => newPatient({ motive: 'examen' })).toThrow(InvariantError)

    const exam = newPatient({ motive: 'examen', requiresEquipment: 'ecg' })
    expect(exam.requiresEquipment).toBe('ecg')

    expect(() => newPatient({ requiresEquipment: 'ecg' })).toThrow(InvariantError)
  })

  it('marque un suivi chronique comme chronique', () => {
    expect(() => newPatient({ motive: 'suivi_chronique', chronic: false })).toThrow(InvariantError)

    const chronic = newPatient({ motive: 'suivi_chronique' })
    expect(chronic.chronic).toBe(true)
  })

  it('refuse un état incohérent même construit à la main', () => {
    const patient = toWaiting(newPatient())

    expect(() =>
      assertPatientInvariants({ ...patient, assignedStaffId: 'staff-1' }),
    ).toThrow(InvariantError)
  })
})

describe('patient — machine à états', () => {
  it('parcourt le circuit complet d’une consultation', () => {
    const reception = transitionPatient(newPatient(), 'reception')
    const waiting = transitionPatient(reception, 'waiting')
    const consulting = transitionPatient(waiting, 'consulting', {
      staffId: 'staff-1',
      roomId: 'cabinet-1',
    })
    const billing = transitionPatient(consulting, 'billing')
    const leaving = transitionPatient(billing, 'leaving')
    const left = transitionPatient(leaving, 'left')

    expect(waiting.assignedStaffId).toBeUndefined()
    expect(waiting.roomId).toBeUndefined()
    expect(consulting.assignedStaffId).toBe('staff-1')
    expect(consulting.roomId).toBe('cabinet-1')
    expect(billing.assignedStaffId).toBeUndefined()
    expect(billing.roomId).toBeUndefined()
    expect(left.phase).toBe('left')
  })

  it('parcourt le circuit d’un examen avec son équipement', () => {
    const examPatient = newPatient({ motive: 'examen', requiresEquipment: 'ecg' })
    const consulting = toConsulting(examPatient)
    const exam = transitionPatient(consulting, 'exam', { roomId: 'salle-examen' })
    const billing = transitionPatient(exam, 'billing')

    expect(exam.phase).toBe('exam')
    expect(exam.roomId).toBe('salle-examen')
    expect(exam.requiresEquipment).toBe('ecg')
    expect(exam.assignedStaffId).toBeUndefined()
    expect(billing.phase).toBe('billing')
  })

  it('rejette les transitions non prévues', () => {
    const arriving = newPatient()
    const waiting = toWaiting(arriving)
    const consulting = toConsulting(arriving)
    const billing = transitionPatient(consulting, 'billing')
    const left = transitionPatient(transitionPatient(billing, 'leaving'), 'left')

    expect(() => transitionPatient(arriving, 'consulting')).toThrow(IllegalTransitionError)
    expect(() => transitionPatient(waiting, 'billing')).toThrow(IllegalTransitionError)
    expect(() => transitionPatient(consulting, 'waiting')).toThrow(IllegalTransitionError)
    expect(() => transitionPatient(left, 'reception')).toThrow(IllegalTransitionError)
  })

  it('expose les transitions autorisées', () => {
    expect(canTransition(newPatient(), 'reception')).toBe(true)
    expect(canTransition(newPatient(), 'consulting')).toBe(false)
  })

  it('exige un professionnel et une salle pour consulter', () => {
    const waiting = toWaiting(newPatient())

    expect(() => transitionPatient(waiting, 'consulting')).toThrow(InvariantError)
    expect(() => transitionPatient(waiting, 'consulting', { staffId: 'staff-1' })).toThrow(
      InvariantError,
    )
    expect(() => transitionPatient(waiting, 'consulting', { roomId: 'cabinet-1' })).toThrow(
      InvariantError,
    )
  })

  it('refuse un examen à un patient sans équipement requis', () => {
    const consulting = toConsulting(newPatient())

    expect(() => transitionPatient(consulting, 'exam', { roomId: 'salle-examen' })).toThrow(
      InvariantError,
    )
  })

  it('ne mute jamais le patient d’origine', () => {
    const waiting = toWaiting(newPatient())

    transitionPatient(waiting, 'consulting', { staffId: 'staff-1', roomId: 'cabinet-1' })

    expect(waiting.phase).toBe('waiting')
    expect(waiting.assignedStaffId).toBeUndefined()
  })
})

describe('patient — patience et abandon', () => {
  it('décroît la patience et cumule le temps d’attente', () => {
    const waiting = toWaiting(newPatient())
    const result = waitPatient(waiting, 30)

    expect(result.abandoned).toBe(false)
    expect(result.patient.patience).toBe(70)
    expect(result.patient.waitedMinutes).toBe(30)
    expect(waiting.patience).toBe(100)
  })

  it('fait partir le patient quand la patience atteint zéro', () => {
    const waiting = toWaiting(newPatient())

    const result = waitPatient(waiting, 100)

    expect(result.abandoned).toBe(true)
    expect(result.patient.phase).toBe('left')
    expect(result.patient.patience).toBe(0)
    expect(result.patient.waitedMinutes).toBe(100)
    expect(result.patient.assignedStaffId).toBeUndefined()
  })

  it('refuse de faire patienter un patient qui n’est pas en attente', () => {
    expect(() => waitPatient(newPatient(), 10)).toThrow(InvariantError)
  })

  it('refuse une durée négative ou fractionnaire', () => {
    const waiting = toWaiting(newPatient())

    expect(() => waitPatient(waiting, -1)).toThrow(RangeError)
    expect(() => waitPatient(waiting, 1.5)).toThrow(RangeError)
  })
})
