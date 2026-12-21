import { describe, expect, it } from 'vitest'
import type { Priority } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { EMPTY_DAY_COUNTERS } from '@/domain/entities/day-counters'
import {
  createPatient,
  transitionPatient,
  type Patient,
} from '@/domain/entities/patient'
import {
  advanceQueue,
  createQueue,
  dequeue,
  enqueue,
  peek,
  removeFromQueue,
  reprioritize,
} from '@/domain/systems/queue'

function waitingPatient(id: string, priority: Priority): Patient {
  return transitionPatient(
    transitionPatient(
      createPatient({ id, age: 40, motive: 'consultation', priority }),
      'reception',
    ),
    'waiting',
  )
}

describe('file d’attente priorisée — M5', () => {
  it('crée une file vide', () => {
    expect(createQueue()).toEqual({ entries: [], nextSequence: 0 })
  })

  it('met en file un patient en attente', () => {
    const patient = waitingPatient('patient-1', 3)
    const queue = enqueue(createQueue(), patient, 12)

    expect(queue.entries).toHaveLength(1)
    expect(queue.entries[0]?.patient).toBe(patient)
    expect(queue.entries[0]?.waitingSince).toBe(12)
    expect(queue.nextSequence).toBe(1)
  })

  it('refuse un patient qui n’est pas en attente', () => {
    const arriving = createPatient({
      id: 'patient-1',
      age: 40,
      motive: 'consultation',
      priority: 3,
    })

    expect(() => enqueue(createQueue(), arriving, 0)).toThrow(InvariantError)
  })

  it('refuse un patient déjà présent', () => {
    const patient = waitingPatient('patient-1', 3)
    const queue = enqueue(createQueue(), patient, 0)

    expect(() => enqueue(queue, patient, 1)).toThrow(InvariantError)
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuse un tick de mise en file invalide : %s',
    (tick) => {
      expect(() => enqueue(createQueue(), waitingPatient('patient-1', 3), tick)).toThrow(
        RangeError,
      )
    },
  )

  it('sert la priorité la plus urgente avant l’ancienneté', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('ancien', 4), 0)
    queue = enqueue(queue, waitingPatient('urgent', 1), 10)

    expect(peek(queue)?.patient.id).toBe('urgent')

    const first = dequeue(queue)
    expect(first.entry?.patient.id).toBe('urgent')
    expect(first.queue.entries.map((entry) => entry.patient.id)).toEqual(['ancien'])
  })

  it('à priorité égale, sert le patient le plus ancien', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('recent', 3), 5)
    queue = enqueue(queue, waitingPatient('ancien', 3), 2)

    expect(peek(queue)?.patient.id).toBe('ancien')
  })

  it('à priorité et ancienneté égales, conserve l’ordre d’insertion', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('premier', 3), 0)
    queue = enqueue(queue, waitingPatient('second', 3), 0)

    expect(peek(queue)?.patient.id).toBe('premier')

    const first = dequeue(queue)
    expect(first.entry?.patient.id).toBe('premier')
    expect(first.queue.entries.map((entry) => entry.patient.id)).toEqual(['second'])
  })

  it('retourne une file vide sans erreur au retrait', () => {
    const queue = createQueue()
    const result = dequeue(queue)

    expect(result.entry).toBeUndefined()
    expect(result.queue).toBe(queue)
  })

  it('reprioritize replace le patient dans l’ordre', () => {
    const ancien = waitingPatient('ancien', 4)
    let queue = createQueue()
    queue = enqueue(queue, ancien, 0)
    queue = enqueue(queue, waitingPatient('urgent', 2), 1)

    expect(peek(queue)?.patient.id).toBe('urgent')

    queue = reprioritize(queue, 'ancien', 1)
    expect(peek(queue)?.patient.id).toBe('ancien')
    expect(ancien.priority).toBe(4)

    queue = reprioritize(queue, 'ancien', 5)
    expect(peek(queue)?.patient.id).toBe('urgent')
  })

  it('reprioritize refuse un patient absent', () => {
    expect(() => reprioritize(createQueue(), 'absent', 1)).toThrow(InvariantError)
  })

  it.each([0, 6, 2.5, Number.NaN])(
    'reprioritize refuse une priorité invalide : %s',
    (priority) => {
      const queue = enqueue(createQueue(), waitingPatient('patient-1', 3), 0)

      expect(() => reprioritize(queue, 'patient-1', priority as Priority)).toThrow(
        InvariantError,
      )
    },
  )

  it('retire un patient par identifiant sans muter la file d’origine', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('patient-1', 3), 0)
    queue = enqueue(queue, waitingPatient('patient-2', 2), 1)

    const next = removeFromQueue(queue, 'patient-1')

    expect(next.entries.map((entry) => entry.patient.id)).toEqual(['patient-2'])
    expect(next.nextSequence).toBe(queue.nextSequence)
    expect(queue.entries).toHaveLength(2)
  })

  it('refuse de retirer un patient absent', () => {
    expect(() => removeFromQueue(createQueue(), 'absent')).toThrow(InvariantError)
  })

  it('fait décroître la patience et cumule l’attente', () => {
    const patient = waitingPatient('patient-1', 3)
    const queue = enqueue(createQueue(), patient, 0)

    const result = advanceQueue(queue, 30, EMPTY_DAY_COUNTERS)

    expect(result.queue.entries[0]?.patient.patience).toBe(70)
    expect(result.queue.entries[0]?.patient.waitedMinutes).toBe(30)
    expect(result.counters).toEqual(EMPTY_DAY_COUNTERS)
    expect(result.abandonedPatientIds).toEqual([])
    expect(patient.patience).toBe(100)
  })

  it('retire et compte un patient qui abandonne', () => {
    const queue = enqueue(createQueue(), waitingPatient('patient-1', 3), 0)

    const result = advanceQueue(queue, 100, EMPTY_DAY_COUNTERS)

    expect(result.queue.entries).toEqual([])
    expect(result.counters.abandoned).toBe(1)
    expect(result.counters.waitMinutes).toBe(100)
    expect(result.abandonedPatientIds).toEqual(['patient-1'])
  })

  it('compte plusieurs abandons dans l’ordre de la file', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('urgent', 2), 0)
    queue = enqueue(queue, waitingPatient('moins-urgent', 3), 1)

    const result = advanceQueue(queue, 100, EMPTY_DAY_COUNTERS)

    expect(result.queue.entries).toEqual([])
    expect(result.counters.abandoned).toBe(2)
    expect(result.counters.waitMinutes).toBe(200)
    expect(result.abandonedPatientIds).toEqual(['urgent', 'moins-urgent'])
  })

  it('conserve l’ordre des patients qui restent en attente', () => {
    let queue = createQueue()
    queue = enqueue(queue, waitingPatient('urgent', 1), 0)
    queue = enqueue(queue, waitingPatient('moins-urgent', 3), 1)

    const result = advanceQueue(queue, 10, EMPTY_DAY_COUNTERS)

    expect(result.queue.entries.map((entry) => entry.patient.id)).toEqual([
      'urgent',
      'moins-urgent',
    ])
  })

  it('ne mute ni la file ni les patients', () => {
    const patient = waitingPatient('patient-1', 3)
    const queue = enqueue(createQueue(), patient, 0)

    advanceQueue(queue, 10, EMPTY_DAY_COUNTERS)

    expect(queue.entries).toHaveLength(1)
    expect(queue.entries[0]?.patient.patience).toBe(100)
    expect(EMPTY_DAY_COUNTERS.abandoned).toBe(0)
  })

  it('ne fait rien avec zéro minute', () => {
    const patient = waitingPatient('patient-1', 3)
    const queue = enqueue(createQueue(), patient, 0)

    const result = advanceQueue(queue, 0, EMPTY_DAY_COUNTERS)

    expect(result.queue).toBe(queue)
    expect(result.counters).toBe(EMPTY_DAY_COUNTERS)
    expect(result.abandonedPatientIds).toEqual([])
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuse une durée d’attente invalide : %s',
    (minutes) => {
      const queue = enqueue(createQueue(), waitingPatient('patient-1', 3), 0)

      expect(() => advanceQueue(queue, minutes, EMPTY_DAY_COUNTERS)).toThrow(RangeError)
    },
  )
})
