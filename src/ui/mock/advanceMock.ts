import type {
  Action,
  KpiView,
  PatientMotive,
  PatientView,
  Snapshot,
  StaffView,
} from '@/domain/contracts'
import { hashInt, hashUnit } from './random'
import {
  arrivalProbability,
  clamp,
  computeMockScore,
  DAY_LENGTH_MINUTES,
  durationOf,
  priorityOf,
  revenueOf,
  WAITING_CAPACITY,
  type MockWorld,
} from './world'

type MutableStaff = { -readonly [K in keyof StaffView]: StaffView[K] }

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** Avance le mock de `ticks` minutes simulées. Déterministe pour une graine donnée. */
export function advanceMock(world: MockWorld, ticks: number): MockWorld {
  let current = world
  for (let i = 0; i < ticks; i += 1) {
    if (current.snapshot.status === 'ended') break
    current = step(current)
  }
  return current
}

function spawn(seed: number, tick: number): PatientView {
  const roll = hashUnit(seed, tick * 13 + 2)
  let motive: PatientMotive
  if (roll < 0.46) motive = 'consultation'
  else if (roll < 0.66) motive = 'suivi_chronique'
  else if (roll < 0.78) motive = 'vaccination'
  else if (roll < 0.9) motive = 'examen'
  else motive = 'urgence_legere'

  return {
    id: `p-${tick}`,
    age: hashInt(seed, tick * 13 + 3, 18, 88),
    motive,
    priority: priorityOf(motive),
    phase: 'reception',
    patience: 100,
    satisfaction: 100,
    chronic: motive === 'suivi_chronique',
    requiresEquipment: motive === 'examen' ? 'ecg' : undefined,
  }
}

function step(world: MockWorld): MockWorld {
  const previous = world.snapshot
  const tick = previous.tick + 1
  const minutesOfDay = Math.min(DAY_LENGTH_MINUTES, previous.minutesOfDay + 1)

  const phaseEndsAt: Record<string, number> = { ...world.phaseEndsAt }
  const totals = { ...world.totals }
  const staff: MutableStaff[] = previous.staff.map((member) => ({ ...member }))
  const patients: PatientView[] = previous.patients.map((patient) => ({ ...patient }))
  const log = [...previous.log]
  let cash = previous.kpis.cash

  // 1. Arrivées
  if (
    minutesOfDay < DAY_LENGTH_MINUTES &&
    hashUnit(previous.seed, tick * 13 + 1) < arrivalProbability(minutesOfDay)
  ) {
    const patient = spawn(previous.seed, tick)
    patients.push(patient)
    phaseEndsAt[patient.id] = tick + 2
  }

  // 2. Transitions de phase
  for (let index = 0; index < patients.length; index += 1) {
    const patient = patients[index]
    if (!patient || patient.phase === 'left') continue
    const endsAt = phaseEndsAt[patient.id] ?? 0

    switch (patient.phase) {
      case 'arriving':
      case 'reception': {
        if (tick >= endsAt) {
          const waitingCount = patients.filter(
            (candidate) => candidate.phase === 'waiting',
          ).length

          if (waitingCount >= WAITING_CAPACITY) {
            // La salle est pleine : le patient ne peut pas entrer.
            patients[index] = {
              ...patient,
              phase: 'leaving',
              patience: 0,
              satisfaction: 0,
            }
            phaseEndsAt[patient.id] = tick + 1
            totals.abandoned += 1

            log.push({
              tick,
              level: 'warn',
              message: "Un patient n'a pas pu entrer : salle d'attente complète.",
            })
          } else {
            patients[index] = {
              ...patient,
              phase: 'waiting',
              waitingSince: tick,
            }
          }
        }
        break
      }

      case 'waiting': {
        const waited = tick - (patient.waitingSince ?? tick)
        const patience = Math.max(0, 100 - waited)

        if (patience <= 0) {
          patients[index] = { ...patient, phase: 'leaving', patience: 0, satisfaction: 0 }
          phaseEndsAt[patient.id] = tick + 1
          totals.abandoned += 1
          log.push({ tick, level: 'warn', message: `Un patient a quitté la salle d'attente.` })
        } else {
          patients[index] = {
            ...patient,
            patience,
            satisfaction: round(clamp(100 - waited * 0.6), 1),
          }
        }
        break
      }

      case 'consulting': {
        if (tick >= endsAt) {
          for (const member of staff) {
            if (member.currentPatientId === patient.id) {
              member.currentPatientId = undefined
            }
          }
          totals.consultCount += 1

          if (patient.motive === 'examen') {
            patients[index] = { ...patient, phase: 'exam' }
            phaseEndsAt[patient.id] = tick + 10
          } else {
            patients[index] = { ...patient, phase: 'billing' }
            phaseEndsAt[patient.id] = tick + 2
          }
        }
        break
      }

      case 'exam': {
        if (tick >= endsAt) {
          patients[index] = { ...patient, phase: 'billing' }
          phaseEndsAt[patient.id] = tick + 2
        }
        break
      }

      case 'billing': {
        if (tick >= endsAt) {
          cash += revenueOf(patient.motive)
          totals.seen += 1
          patients[index] = { ...patient, phase: 'leaving' }
          phaseEndsAt[patient.id] = tick + 1
        }
        break
      }

      case 'leaving': {
        if (tick >= endsAt) {
          patients[index] = { ...patient, phase: 'left' }
        }
        break
      }
    }
  }

  // 3. Libération des professionnels dont le patient ne consulte plus
  for (const member of staff) {
    if (!member.currentPatientId) continue
    const stillConsulting = patients.some(
      (patient) => patient.id === member.currentPatientId && patient.phase === 'consulting',
    )
    if (!stillConsulting) member.currentPatientId = undefined
  }

  // 4. Affectation automatique des médecins libres (le vrai moteur laissera ce choix au joueur)
  const waiting = patients
    .map((patient, index) => ({ patient, index }))
    .filter((entry) => entry.patient.phase === 'waiting')
    .sort(
      (a, b) =>
        a.patient.priority - b.patient.priority ||
        (a.patient.waitingSince ?? 0) - (b.patient.waitingSince ?? 0),
    )

  for (const doctor of staff) {
    if (doctor.role !== 'medecin_generaliste' || !doctor.available || doctor.currentPatientId) continue
    const next = waiting.shift()
    if (!next) break

    patients[next.index] = {
      ...next.patient,
      phase: 'consulting',
      assignedStaffId: doctor.id,
      roomId: doctor.roomId ?? 'cabinet-1',
    }
    phaseEndsAt[next.patient.id] = tick + durationOf(next.patient.motive)
    doctor.currentPatientId = next.patient.id
    totals.waitSum += tick - (next.patient.waitingSince ?? tick)
  }

  // 5. Indicateurs
  const waitingCount = patients.filter((patient) => patient.phase === 'waiting').length
  const avgWaitMinutes = totals.seen > 0 ? round(totals.waitSum / totals.seen, 1) : 0
  const abandonRate = totals.abandoned / Math.max(1, totals.seen + totals.abandoned)
  const fatigue = Math.round((minutesOfDay / DAY_LENGTH_MINUTES) * 70)

  for (const member of staff) {
    member.fatigue = fatigue
  }

  const kpis: KpiView = {
    patientsSeen: totals.seen,
    patientsWaiting: waitingCount,
    patientsAbandoned: totals.abandoned,
    avgWaitMinutes,
    avgConsultMinutes: 15,
    satisfaction: round(clamp(100 - avgWaitMinutes * 1.2 - abandonRate * 50), 1),
    errorRate: totals.consultCount > 0 ? totals.errorCount / totals.consultCount : 0,
    cash,
    dayResult: cash,
    staffFatigue: fatigue,
    occupancy: round(waitingCount / WAITING_CAPACITY, 2),
  }

  const queue = patients
    .filter((patient) => patient.phase === 'waiting')
    .sort(
      (a, b) =>
        a.priority - b.priority || (a.waitingSince ?? 0) - (b.waitingSince ?? 0),
    )
    .map((patient) => patient.id)

  const rooms = previous.rooms.map((room) => ({
    ...room,
    occupantIds: patients.filter((patient) => patient.roomId === room.id).map((patient) => patient.id),
  }))

  const status = minutesOfDay >= DAY_LENGTH_MINUTES ? 'ended' : previous.status

  const snapshot: Snapshot = {
    tick,
    day: previous.day,
    minutesOfDay,
    status,
    speed: previous.speed,
    seed: previous.seed,
    patients,
    staff,
    rooms,
    equipment: previous.equipment,
    queue,
    activeEvents: previous.activeEvents,
    kpis,
    score: computeMockScore(kpis, totals),
    log,
  }

  return { snapshot, phaseEndsAt, totals }
}

/** Applique une action du joueur au mock. Les actions non gérées sont sans effet. */
export function applyMockAction(world: MockWorld, action: Action): MockWorld {
  const snapshot = world.snapshot

  switch (action.type) {
    case 'pause':
      return { ...world, snapshot: { ...snapshot, speed: 0 } }
    case 'resume':
      return { ...world, snapshot: { ...snapshot, speed: 1 } }
    case 'setSpeed':
      return { ...world, snapshot: { ...snapshot, speed: action.speed } }
    case 'endDay':
      return { ...world, snapshot: { ...snapshot, status: 'ended' } }
    case 'startDay':
      return { ...world, snapshot: { ...snapshot, status: 'running', speed: 1 } }
    default:
      return world
  }
}
