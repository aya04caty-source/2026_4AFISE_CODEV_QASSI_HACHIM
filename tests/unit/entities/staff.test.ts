import { describe, expect, it } from 'vitest'
import {
  addFatigue,
  assignStaff,
  assertStaffInvariants,
  canTakePatient,
  createStaff,
  FATIGUE_RISK_THRESHOLD,
  isFatigueRisk,
  releaseStaff,
  setStaffAvailability,
  type NewStaff,
  type Staff,
} from '@/domain/entities/staff'
import { InvariantError } from '@/domain/core/errors'

function newStaff(overrides: Partial<NewStaff> = {}): Staff {
  return createStaff({
    id: 'staff-1',
    name: 'Dr Martin',
    role: 'medecin_generaliste',
    competence: 70,
    speed: 60,
    shiftEndsAt: 480,
    ...overrides,
  })
}

describe('professionnel — création et invariants', () => {
  it('démarre disponible, sans fatigue et sans patient', () => {
    const staff = newStaff()

    expect(staff.available).toBe(true)
    expect(staff.fatigue).toBe(0)
    expect(staff.currentPatientId).toBeUndefined()
    expect(staff.roomId).toBeUndefined()
    expect(canTakePatient(staff)).toBe(true)
  })

  it('refuse un identifiant ou un nom vide', () => {
    expect(() => newStaff({ id: '  ' })).toThrow(InvariantError)
    expect(() => newStaff({ name: '' })).toThrow(InvariantError)
  })

  it('refuse des pourcentages hors de [0, 100]', () => {
    expect(() => newStaff({ competence: -1 })).toThrow(InvariantError)
    expect(() => newStaff({ competence: 101 })).toThrow(InvariantError)
    expect(() => newStaff({ speed: 150 })).toThrow(InvariantError)
    expect(() => newStaff({ speed: Number.NaN })).toThrow(InvariantError)
    expect(() => newStaff({ fatigue: 120 })).toThrow(InvariantError)
  })

  it('refuse une fin de vacation négative ou fractionnaire', () => {
    expect(() => newStaff({ shiftEndsAt: -1 })).toThrow(InvariantError)
    expect(() => newStaff({ shiftEndsAt: 480.5 })).toThrow(InvariantError)
  })

  it('refuse une salle occupée sans patient en cours', () => {
    const staff = newStaff()

    expect(() => assertStaffInvariants({ ...staff, roomId: 'cabinet-1' })).toThrow(InvariantError)
  })
})

describe('professionnel — exclusivité un professionnel = un patient', () => {
  it('affecte un patient et une salle', () => {
    const staff = assignStaff(newStaff(), 'patient-1', 'cabinet-1')

    expect(staff.currentPatientId).toBe('patient-1')
    expect(staff.roomId).toBe('cabinet-1')
    expect(canTakePatient(staff)).toBe(false)
  })

  it('refuse un second patient au même professionnel', () => {
    const busy = assignStaff(newStaff(), 'patient-1', 'cabinet-1')

    expect(() => assignStaff(busy, 'patient-2', 'cabinet-1')).toThrow(InvariantError)
  })

  it('refuse un professionnel indisponible', () => {
    const away = setStaffAvailability(newStaff(), false)

    expect(canTakePatient(away)).toBe(false)
    expect(() => assignStaff(away, 'patient-1')).toThrow(InvariantError)
  })

  it('libère patient et salle', () => {
    const free = releaseStaff(assignStaff(newStaff(), 'patient-1', 'cabinet-1'))

    expect(free.currentPatientId).toBeUndefined()
    expect(free.roomId).toBeUndefined()
    expect(canTakePatient(free)).toBe(true)
  })

  it('ne mute jamais le professionnel d’origine', () => {
    const original = newStaff()

    assignStaff(original, 'patient-1', 'cabinet-1')

    expect(original.currentPatientId).toBeUndefined()
    expect(original.roomId).toBeUndefined()
  })

  it('interdit de se rendre indisponible avec un patient en cours', () => {
    const busy = assignStaff(newStaff(), 'patient-1')

    expect(() => setStaffAvailability(busy, false)).toThrow(InvariantError)
    expect(setStaffAvailability(newStaff(), false).available).toBe(false)
  })
})

describe('professionnel — fatigue', () => {
  it('accumule la fatigue et la plafonne à 100', () => {
    const tired = addFatigue(addFatigue(newStaff(), 30), 90)

    expect(addFatigue(newStaff(), 30).fatigue).toBe(30)
    expect(tired.fatigue).toBe(100)
    expect(newStaff().fatigue).toBe(0)
  })

  it('signale le seuil de risque à 80', () => {
    expect(FATIGUE_RISK_THRESHOLD).toBe(80)
    expect(isFatigueRisk(addFatigue(newStaff(), 79))).toBe(false)
    expect(isFatigueRisk(addFatigue(newStaff(), 80))).toBe(true)
    expect(isFatigueRisk(addFatigue(newStaff(), 100))).toBe(true)
  })

  it('refuse des points négatifs ou non finis', () => {
    expect(() => addFatigue(newStaff(), -1)).toThrow(RangeError)
    expect(() => addFatigue(newStaff(), Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })
})
