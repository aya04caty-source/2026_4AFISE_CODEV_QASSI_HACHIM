import type { PatientId, Priority, Tick } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { recordAbandon, type DayCounters } from '@/domain/entities/day-counters'
import {
  assertPatientInvariants,
  waitPatient,
  type Patient,
} from '@/domain/entities/patient'

/**
 * Processus P4 — file d'attente priorisée (docs/domain-model.md §5).
 *
 * L'ordre de passage est déterminé par trois critères, dans cet ordre :
 *
 * 1. la priorité croissante (1 = le plus urgent) ;
 * 2. l'ancienneté dans la file (le premier arrivé passe d'abord) ;
 * 3. l'ordre d'insertion, pour garantir un tri stable à priorité et ancienneté égales.
 *
 * La file ne connaît ni l'interface ni le moteur : elle manipule uniquement des
 * `Patient` en phase `waiting` et retourne de nouveaux objets, sans mutation.
 */

/** Patient en file, avec sa date d'entrée et son rang d'insertion. */
export interface QueuedPatient {
  readonly patient: Patient
  readonly waitingSince: Tick
  /** Rang d'insertion, utilisé uniquement pour départager les ex æquo. */
  readonly sequence: number
}

export interface PatientQueue {
  readonly entries: readonly QueuedPatient[]
  readonly nextSequence: number
}

export interface DequeueResult {
  readonly queue: PatientQueue
  readonly entry: QueuedPatient | undefined
}

export interface QueueAdvanceResult {
  readonly queue: PatientQueue
  readonly counters: DayCounters
  readonly abandonedPatientIds: readonly PatientId[]
}

/** Crée une file vide. */
export function createQueue(): PatientQueue {
  return { entries: [], nextSequence: 0 }
}

/** Vrai si la valeur est une priorité métier valide (1 à 5). */
function isPriority(value: number): value is Priority {
  return Number.isInteger(value) && value >= 1 && value <= 5
}

function assertTick(tick: Tick): void {
  if (!Number.isInteger(tick) || tick < 0) {
    throw new RangeError(`Tick de mise en file invalide : ${tick}`)
  }
}

function compareEntries(left: QueuedPatient, right: QueuedPatient): number {
  if (left.patient.priority !== right.patient.priority) {
    return left.patient.priority - right.patient.priority
  }
  if (left.waitingSince !== right.waitingSince) {
    return left.waitingSince - right.waitingSince
  }
  return left.sequence - right.sequence
}

function sortEntries(entries: readonly QueuedPatient[]): readonly QueuedPatient[] {
  return [...entries].sort(compareEntries)
}

/**
 * Ajoute un patient en attente à la file.
 *
 * Refuse un patient qui n'est pas en phase `waiting`, un patient déjà présent,
 * une patience déjà nulle ou un tick invalide.
 */
export function enqueue(queue: PatientQueue, patient: Patient, waitingSince: Tick): PatientQueue {
  assertTick(waitingSince)
  assertPatientInvariants(patient)

  if (patient.phase !== 'waiting') {
    throw new InvariantError(
      `Seul un patient en attente peut entrer en file (état courant : ${patient.phase}).`,
    )
  }
  if (patient.patience <= 0) {
    throw new InvariantError(`Le patient ${patient.id} n'a plus de patience.`)
  }
  if (queue.entries.some((entry) => entry.patient.id === patient.id)) {
    throw new InvariantError(`Le patient ${patient.id} est déjà dans la file.`)
  }

  const entry: QueuedPatient = {
    patient,
    waitingSince,
    sequence: queue.nextSequence,
  }

  return {
    entries: sortEntries([...queue.entries, entry]),
    nextSequence: queue.nextSequence + 1,
  }
}

/** Retire et retourne le prochain patient, ou `undefined` si la file est vide. */
export function dequeue(queue: PatientQueue): DequeueResult {
  const [entry, ...rest] = queue.entries

  if (entry === undefined) {
    return { queue, entry: undefined }
  }

  return {
    queue: { ...queue, entries: rest },
    entry,
  }
}

/** Retourne le prochain patient sans le retirer. */
export function peek(queue: PatientQueue): QueuedPatient | undefined {
  return queue.entries[0]
}

/**
 * Retire un patient de la file par identifiant, sans le faire patienter.
 *
 * Utilisé quand le joueur affecte explicitement un patient à un professionnel :
 * le patient quitte la file sans perdre de patience. Refuse un patient absent.
 */
export function removeFromQueue(queue: PatientQueue, patientId: PatientId): PatientQueue {
  if (!queue.entries.some((entry) => entry.patient.id === patientId)) {
    throw new InvariantError(`Le patient ${patientId} n'est pas dans la file.`)
  }
  return {
    ...queue,
    entries: queue.entries.filter((entry) => entry.patient.id !== patientId),
  }
}

/**
 * Change la priorité d'un patient déjà en file, puis réordonne.
 *
 * Le rang d'insertion et la date d'entrée sont conservés : à priorité égale,
 * un patient ne perd pas son ancienneté relative.
 */
export function reprioritize(
  queue: PatientQueue,
  patientId: PatientId,
  priority: Priority,
): PatientQueue {
  if (!isPriority(priority)) {
    throw new InvariantError(`Priorité invalide : ${priority}`)
  }

  const index = queue.entries.findIndex((entry) => entry.patient.id === patientId)
  if (index === -1) {
    throw new InvariantError(`Le patient ${patientId} n'est pas dans la file.`)
  }

  const entries = queue.entries.map((entry, entryIndex) => {
    if (entryIndex !== index) return entry
    return {
      ...entry,
      patient: assertPatientInvariants({ ...entry.patient, priority }),
    }
  })

  return { ...queue, entries: sortEntries(entries) }
}

/**
 * Fait patienter toute la file pendant `minutes` minutes simulées.
 *
 * Les patients dont la patience atteint zéro passent en `left`, sont retirés de
 * la file et incrémentent le compteur d'abandons avec leur attente cumulée.
 */
export function advanceQueue(
  queue: PatientQueue,
  minutes: number,
  counters: DayCounters,
): QueueAdvanceResult {
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError(`Durée d'attente invalide : ${minutes}`)
  }

  if (minutes === 0) {
    return { queue, counters, abandonedPatientIds: [] }
  }

  let nextCounters = counters
  const abandonedPatientIds: PatientId[] = []
  const entries: QueuedPatient[] = []

  for (const entry of queue.entries) {
    const result = waitPatient(entry.patient, minutes)

    if (result.abandoned) {
      nextCounters = recordAbandon(nextCounters, result.patient.waitedMinutes)
      abandonedPatientIds.push(entry.patient.id)
      continue
    }

    entries.push({ ...entry, patient: result.patient })
  }

  return {
    queue: { ...queue, entries },
    counters: nextCounters,
    abandonedPatientIds,
  }
}
