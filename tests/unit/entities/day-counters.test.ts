import { describe, expect, it } from 'vitest'
import {
  EMPTY_DAY_COUNTERS,
  recordAbandon,
  recordArrival,
  recordSeen,
} from '@/domain/entities/day-counters'
import { createPatient, transitionPatient, waitPatient } from '@/domain/entities/patient'
import { InvariantError } from '@/domain/core/errors'

describe('compteurs de journée', () => {
  it('partent de zéro', () => {
    expect(EMPTY_DAY_COUNTERS).toEqual({ arrived: 0, seen: 0, abandoned: 0, waitMinutes: 0 })
  })

  it('comptent les arrivées', () => {
    const counters = recordArrival(recordArrival(EMPTY_DAY_COUNTERS))

    expect(counters.arrived).toBe(2)
    expect(EMPTY_DAY_COUNTERS.arrived).toBe(0)
  })

  it('comptent les consultations et cumulent l’attente', () => {
    const counters = recordSeen(recordSeen(EMPTY_DAY_COUNTERS, 12), 8)

    expect(counters.seen).toBe(2)
    expect(counters.waitMinutes).toBe(20)
  })

  it('comptent les abandons et cumulent l’attente', () => {
    const counters = recordAbandon(EMPTY_DAY_COUNTERS, 100)

    expect(counters.abandoned).toBe(1)
    expect(counters.waitMinutes).toBe(100)
  })

  it('relient une patience à zéro à un abandon compté', () => {
    const waiting = transitionPatient(
      transitionPatient(
        createPatient({ id: 'patient-1', age: 40, motive: 'consultation', priority: 3 }),
        'reception',
      ),
      'waiting',
    )

    const result = waitPatient(waiting, 100)
    const counters = result.abandoned
      ? recordAbandon(EMPTY_DAY_COUNTERS, result.patient.waitedMinutes)
      : EMPTY_DAY_COUNTERS

    expect(result.abandoned).toBe(true)
    expect(counters.abandoned).toBe(1)
  })

  it('refusent une durée invalide', () => {
    expect(() => recordSeen(EMPTY_DAY_COUNTERS, -1)).toThrow(InvariantError)
    expect(() => recordAbandon(EMPTY_DAY_COUNTERS, 1.5)).toThrow(InvariantError)
  })
})
