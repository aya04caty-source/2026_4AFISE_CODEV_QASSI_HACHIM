import { describe, expect, it } from 'vitest'
import {
  assertEquipmentInvariants,
  breakEquipment,
  createEquipment,
  hasOperationalEquipment,
  restoreEquipment,
  scheduleEquipmentRepair,
  tickEquipmentRepair,
  type Equipment,
} from '@/domain/entities/equipment'
import { createPatient, transitionPatient, waitPatient } from '@/domain/entities/patient'
import { EMPTY_DAY_COUNTERS, recordAbandon } from '@/domain/entities/day-counters'
import { InvariantError } from '@/domain/core/errors'

function ecg(): Equipment {
  return createEquipment({ id: 'ecg-1', kind: 'ecg', roomId: 'salle-examen' })
}

describe('équipement — création et invariants', () => {
  it('démarre opérationnel et sans réparation planifiée', () => {
    const equipment = ecg()

    expect(equipment.operational).toBe(true)
    expect(equipment.repairEndsAtTick).toBeUndefined()
    expect(equipment.roomId).toBe('salle-examen')
    expect(hasOperationalEquipment([equipment], 'ecg')).toBe(true)
  })

  it('refuse un identifiant vide', () => {
    expect(() => createEquipment({ id: ' ', kind: 'ecg' })).toThrow(InvariantError)
  })

  it('refuse un état incohérent : opérationnel avec une fin de réparation', () => {
    expect(() => assertEquipmentInvariants({ ...ecg(), repairEndsAtTick: 100 })).toThrow(
      InvariantError,
    )
  })

  it('refuse une fin de réparation invalide', () => {
    expect(() =>
      assertEquipmentInvariants({ ...ecg(), operational: false, repairEndsAtTick: -5 }),
    ).toThrow(InvariantError)
    expect(() =>
      assertEquipmentInvariants({ ...ecg(), operational: false, repairEndsAtTick: 12.5 }),
    ).toThrow(InvariantError)
  })
})

describe('équipement — panne et remise en service', () => {
  it('déclare une panne et planifie la fin de réparation', () => {
    const broken = breakEquipment(ecg(), 30, 100)

    expect(broken.operational).toBe(false)
    expect(broken.repairEndsAtTick).toBe(130)
    expect(hasOperationalEquipment([broken], 'ecg')).toBe(false)
    expect(ecg().operational).toBe(true)
  })

  it('refuse de casser un équipement déjà en panne', () => {
    const broken = breakEquipment(ecg(), 30, 100)

    expect(() => breakEquipment(broken, 10, 100)).toThrow(InvariantError)
  })

  it('refuse une durée de réparation nulle, négative ou fractionnaire', () => {
    expect(() => breakEquipment(ecg(), 0, 0)).toThrow(RangeError)
    expect(() => breakEquipment(ecg(), -10, 0)).toThrow(RangeError)
    expect(() => breakEquipment(ecg(), 2.5, 0)).toThrow(RangeError)
  })

  it('laisse l’équipement en panne avant la fin, puis le remet en service', () => {
    const broken = breakEquipment(ecg(), 30, 100)

    expect(tickEquipmentRepair(broken, 129).operational).toBe(false)
    expect(tickEquipmentRepair(broken, 129).repairEndsAtTick).toBe(130)

    const repaired = tickEquipmentRepair(broken, 130)
    expect(repaired.operational).toBe(true)
    expect(repaired.repairEndsAtTick).toBeUndefined()

    expect(tickEquipmentRepair(broken, 200).operational).toBe(true)
    expect(tickEquipmentRepair(ecg(), 50)).toEqual(ecg())
  })

  it('remet en service immédiatement sur réparation manuelle', () => {
    const restored = restoreEquipment(breakEquipment(ecg(), 30, 100))

    expect(restored.operational).toBe(true)
    expect(restored.repairEndsAtTick).toBeUndefined()
  })

  it('planifie une réparation plus rapide sans remettre l’équipement en service', () => {
    const broken = breakEquipment(ecg(), 240, 30)
    const scheduled = scheduleEquipmentRepair(broken, 60)

    expect(scheduled.operational).toBe(false)
    expect(scheduled.repairEndsAtTick).toBe(60)
    expect(tickEquipmentRepair(scheduled, 59).operational).toBe(false)
    expect(tickEquipmentRepair(scheduled, 60).operational).toBe(true)
    expect(() => scheduleEquipmentRepair(ecg(), 60)).toThrow(InvariantError)
    expect(() => scheduleEquipmentRepair(broken, -1)).toThrow(RangeError)
  })
})

describe('équipement — patient bloqué tant que l’équipement est indisponible', () => {
  it('reste en attente et sa patience décroît jusqu’à l’abandon compté', () => {
    const examPatient = createPatient({
      id: 'patient-1',
      age: 55,
      motive: 'examen',
      priority: 2,
      requiresEquipment: 'ecg',
    })
    const waiting = transitionPatient(
      transitionPatient(examPatient, 'reception'),
      'waiting',
    )
    const broken = breakEquipment(ecg(), 120, 10)

    expect(waiting.requiresEquipment).toBe('ecg')
    expect(hasOperationalEquipment([broken], waiting.requiresEquipment!)).toBe(false)

    const stillWaiting = waitPatient(waiting, 60)
    expect(stillWaiting.abandoned).toBe(false)
    expect(stillWaiting.patient.phase).toBe('waiting')
    expect(stillWaiting.patient.patience).toBe(40)

    const result = waitPatient(stillWaiting.patient, 40)
    const counters = result.abandoned
      ? recordAbandon(EMPTY_DAY_COUNTERS, result.patient.waitedMinutes)
      : EMPTY_DAY_COUNTERS

    expect(result.abandoned).toBe(true)
    expect(result.patient.phase).toBe('left')
    expect(counters.abandoned).toBe(1)
    expect(counters.waitMinutes).toBe(100)
  })
})
