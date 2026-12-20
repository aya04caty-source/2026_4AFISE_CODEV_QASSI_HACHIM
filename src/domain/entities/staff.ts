import type { Minutes, PatientId, RoomId, StaffId, StaffRole } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'

/**
 * Entité Professionnel interne au domaine (docs/domain-model.md §3.2).
 *
 * Exclusivité : un professionnel ne traite qu'un patient à la fois
 * (`currentPatientId`). `available` est faux en pause, en retard ou absent.
 */
export interface Staff {
  readonly id: StaffId
  readonly name: string
  readonly role: StaffRole
  /** 0–100. Réduit la probabilité d'erreur. */
  readonly competence: number
  /** 0–100. Réduit la durée de consultation. */
  readonly speed: number
  /** 0–100. Cumulative sur la campagne ; ≥ 80 expose à l'erreur et au départ. */
  readonly fatigue: number
  readonly available: boolean
  /** Minute de fin de vacation ; au-delà, heures supplémentaires. */
  readonly shiftEndsAt: Minutes
  readonly currentPatientId?: PatientId
  readonly roomId?: RoomId
}

export interface NewStaff {
  readonly id: StaffId
  readonly name: string
  readonly role: StaffRole
  readonly competence: number
  readonly speed: number
  readonly fatigue?: number
  readonly shiftEndsAt: Minutes
}

/** Seuil de fatigue au-delà duquel la probabilité d'erreur augmente fortement. */
export const FATIGUE_RISK_THRESHOLD = 80

/** Au-delà de 4 h continues, la pause légale est obligatoire (non-conformité au contrôle). */
export const LEGAL_BREAK_AFTER_MINUTES: Minutes = 4 * 60

function assertPercent(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new InvariantError(`${field} hors de [0, 100] : ${value}`)
  }
}

export function createStaff(input: NewStaff): Staff {
  if (input.id.trim().length === 0) {
    throw new InvariantError('Un professionnel doit avoir un identifiant non vide.')
  }
  if (input.name.trim().length === 0) {
    throw new InvariantError('Un professionnel doit avoir un nom non vide.')
  }
  if (!Number.isInteger(input.shiftEndsAt) || input.shiftEndsAt < 0) {
    throw new InvariantError(`Fin de vacation invalide : ${input.shiftEndsAt}`)
  }

  return assertStaffInvariants({
    id: input.id,
    name: input.name,
    role: input.role,
    competence: input.competence,
    speed: input.speed,
    fatigue: input.fatigue ?? 0,
    available: true,
    shiftEndsAt: input.shiftEndsAt,
  })
}

export function assertStaffInvariants(staff: Staff): Staff {
  assertPercent(staff.competence, 'Compétence')
  assertPercent(staff.speed, 'Vitesse')
  assertPercent(staff.fatigue, 'Fatigue')
  if (staff.roomId !== undefined && staff.currentPatientId === undefined) {
    throw new InvariantError('Une salle ne peut être occupée sans patient en cours.')
  }
  return staff
}

export function isFatigueRisk(staff: Staff): boolean {
  return staff.fatigue >= FATIGUE_RISK_THRESHOLD
}

/** Vrai si le professionnel peut prendre un patient (disponible et libre). */
export function canTakePatient(staff: Staff): boolean {
  return staff.available && staff.currentPatientId === undefined
}

/**
 * Affecte un patient au professionnel.
 *
 * Refuse un professionnel indisponible, déjà occupé (exclusivité « un
 * professionnel = un patient ») ou une salle manquante si fournie.
 */
export function assignStaff(staff: Staff, patientId: PatientId, roomId?: RoomId): Staff {
  if (!staff.available) {
    throw new InvariantError(`Le professionnel ${staff.id} n'est pas disponible.`)
  }
  if (staff.currentPatientId !== undefined) {
    throw new InvariantError(
      `Le professionnel ${staff.id} traite déjà ${staff.currentPatientId} : un professionnel = un patient.`,
    )
  }
  return assertStaffInvariants({ ...staff, currentPatientId: patientId, roomId })
}

/** Libère le patient en cours et la salle associée. */
export function releaseStaff(staff: Staff): Staff {
  return assertStaffInvariants({
    ...staff,
    currentPatientId: undefined,
    roomId: undefined,
  })
}

/** Change la disponibilité ; refusé si un patient est en cours (il faut d'abord le libérer). */
export function setStaffAvailability(staff: Staff, available: boolean): Staff {
  if (!available && staff.currentPatientId !== undefined) {
    throw new InvariantError('Un professionnel avec un patient en cours ne peut pas se rendre indisponible.')
  }
  return assertStaffInvariants({ ...staff, available })
}

/** Ajoute des points de fatigue, borné à 100. */
export function addFatigue(staff: Staff, points: number): Staff {
  if (!Number.isFinite(points) || points < 0) {
    throw new RangeError(`Points de fatigue invalides : ${points}`)
  }
  return assertStaffInvariants({
    ...staff,
    fatigue: Math.min(100, staff.fatigue + points),
  })
}
