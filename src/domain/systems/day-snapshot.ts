import type {
  EquipmentView,
  EventView,
  KpiView,
  PatientView,
  RoomView,
  ScoreBreakdown,
  Snapshot,
  StaffView,
} from '@/domain/contracts'
import { computeScore, type ScoreTitleMetrics } from '@/domain/score/computeScore'
import {
  computeKpis,
  setKpiStaffFatigue,
  setKpiWaiting,
  setKpiWaitingRoom,
} from '@/domain/score/kpis'
import type { DayState } from '@/domain/systems/day'
import {
  averageRecoveryMinutes,
  coordinationRatio,
} from '@/domain/systems/day-metrics'

/**
 * Projection d'un état de journée vers le contrat `Snapshot`.
 *
 * Les moyennes, taux et l'IPC sont calculés ici à partir des totaux cumulés :
 * l'interface n'a aucune transformation métier à faire.
 */

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function toPatientView(
  patient: DayState['patients'][number],
  waitingSince: number | undefined,
): PatientView {
  return {
    id: patient.id,
    age: patient.age,
    motive: patient.motive,
    priority: patient.priority,
    phase: patient.phase,
    patience: round1(patient.patience),
    satisfaction: round1(patient.satisfaction),
    waitingSince,
    assignedStaffId: patient.assignedStaffId,
    roomId: patient.roomId,
    requiresEquipment: patient.requiresEquipment,
    chronic: patient.chronic,
  }
}

function toStaffView(member: DayState['staff'][number]): StaffView {
  return {
    id: member.id,
    name: member.name,
    role: member.role,
    available: member.available,
    fatigue: round1(member.fatigue),
    speed: member.speed,
    shiftEndsAt: member.shiftEndsAt,
    currentPatientId: member.currentPatientId,
    roomId: member.roomId,
  }
}

function toRoomView(room: DayState['rooms'][number]): RoomView {
  return {
    id: room.id,
    kind: room.kind,
    capacity: room.capacity,
    open: room.open,
    occupantIds: [...room.occupantIds],
  }
}

function toEquipmentView(item: DayState['equipment'][number]): EquipmentView {
  return {
    id: item.id,
    kind: item.kind,
    operational: item.operational,
    roomId: item.roomId,
    repairEndsAtTick: item.repairEndsAtTick,
  }
}

function toEventView(event: DayState['activeEvents'][number]): EventView {
  return {
    id: event.id,
    kind: event.kind,
    label: event.label,
    description: event.description,
    startedAtTick: event.startedAtTick,
    endsAtTick: event.endsAtTick,
    severity: event.severity,
  }
}

/** Calcule les KPI dérivés de l'état courant, sans modifier l'état. */
export function deriveKpis(state: DayState): KpiView {
  const waitingRoom = state.rooms.find((room) => room.kind === 'salle_attente')
  const waitingRoomPatients = waitingRoom?.occupantIds.length ?? 0
  const waitingRoomCapacity = waitingRoom?.capacity ?? 0
  const fatigueSum = state.staff.reduce((total, member) => total + member.fatigue, 0)

  let totals = setKpiWaiting(state.kpiTotals, state.queue.entries.length)
  totals = setKpiWaitingRoom(totals, waitingRoomPatients, waitingRoomCapacity)
  totals = setKpiStaffFatigue(totals, fatigueSum, state.staff.length)

  return computeKpis(totals)
}

export function buildSnapshot(state: DayState): Snapshot {
  const kpis = deriveKpis(state)
  const titleMetrics: ScoreTitleMetrics = {
    coordination: coordinationRatio(state.coordination),
    recoveryMinutes: averageRecoveryMinutes(state.resilience),
    emergencySpend: state.emergencySpend,
    majorNonConformities: state.majorNonConformities,
  }
  const score: ScoreBreakdown = computeScore(kpis, titleMetrics)
  const waitingSince = new Map(
    state.queue.entries.map((entry) => [entry.patient.id, entry.waitingSince] as const),
  )

  return {
    tick: state.tick,
    day: state.day,
    minutesOfDay: state.minutesOfDay,
    status: state.status,
    speed: state.speed,
    seed: state.seed,
    patients: state.patients.map((patient) => {
      const since = patient.phase === 'waiting' ? waitingSince.get(patient.id) : undefined
      return toPatientView(patient, since)
    }),
    staff: state.staff.map(toStaffView),
    rooms: state.rooms.map(toRoomView),
    equipment: state.equipment.map(toEquipmentView),
    queue: state.queue.entries.map((entry) => entry.patient.id),
    activeEvents: state.activeEvents.map(toEventView),
    kpis,
    score,
    log: [...state.log],
  }
}
