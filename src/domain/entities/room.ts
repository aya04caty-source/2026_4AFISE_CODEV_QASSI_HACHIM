import type { PatientId, RoomId, RoomKind } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'

/**
 * Entité Salle interne au domaine (docs/domain-model.md §3.3).
 *
 * Un cabinet (et toute salle autre que la salle d'attente) ne reçoit qu'un
 * patient à la fois ; la salle d'attente peut en accueillir plusieurs et sa
 * saturation (occupants > capacité) est un signal du domaine.
 */
export interface Room {
  readonly id: RoomId
  readonly kind: RoomKind
  readonly capacity: number
  readonly open: boolean
  readonly occupantIds: readonly PatientId[]
}

export interface NewRoom {
  readonly id: RoomId
  readonly kind: RoomKind
  /** Par défaut 1, sauf salle d'attente où la capacité doit être explicite. */
  readonly capacity?: number
}

/** Une salle autre que la salle d'attente ne reçoit qu'un patient à la fois. */
export function maxCapacity(kind: RoomKind): number {
  return kind === 'salle_attente' ? Number.POSITIVE_INFINITY : 1
}

export function createRoom(input: NewRoom): Room {
  if (input.id.trim().length === 0) {
    throw new InvariantError('Une salle doit avoir un identifiant non vide.')
  }
  const capacity = input.capacity ?? (input.kind === 'salle_attente' ? undefined : 1)
  if (capacity === undefined) {
    throw new InvariantError("La capacité d'une salle d'attente doit être précisée.")
  }
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new InvariantError(`Capacité de salle invalide : ${capacity}`)
  }
  if (capacity > maxCapacity(input.kind)) {
    throw new InvariantError(
      `Une salle de type ${input.kind} ne peut accueillir qu'un patient à la fois (capacité demandée : ${capacity}).`,
    )
  }

  return assertRoomInvariants({
    id: input.id,
    kind: input.kind,
    capacity,
    open: true,
    occupantIds: [],
  })
}

export function assertRoomInvariants(room: Room): Room {
  if (!Number.isInteger(room.capacity) || room.capacity < 1 || room.capacity > maxCapacity(room.kind)) {
    throw new InvariantError(`Capacité invalide pour la salle ${room.id} : ${room.capacity}`)
  }
  if (new Set(room.occupantIds).size !== room.occupantIds.length) {
    throw new InvariantError(`Occupants en double dans la salle ${room.id}.`)
  }
  if (room.occupantIds.length > room.capacity) {
    throw new InvariantError(`Capacité dépassée dans la salle ${room.id}.`)
  }
  return room
}

/** Vrai si la salle peut recevoir un patient supplémentaire (ouverte et non pleine). */
export function canAdmit(room: Room): boolean {
  return room.open && room.occupantIds.length < room.capacity
}

/** Vrai si la salle d'attente dépasse sa capacité (signal de saturation). */
export function isSaturated(room: Room): boolean {
  return room.occupantIds.length >= room.capacity
}

/**
 * Fait entrer un patient dans la salle.
 *
 * Refuse une salle fermée, une salle pleine (un cabinet = un patient), ou un
 * patient déjà présent.
 */
export function admitPatient(room: Room, patientId: PatientId): Room {
  if (!room.open) {
    throw new InvariantError(`La salle ${room.id} est fermée : elle ne reçoit personne.`)
  }
  if (room.occupantIds.includes(patientId)) {
    throw new InvariantError(`Le patient ${patientId} est déjà dans la salle ${room.id}.`)
  }
  if (room.occupantIds.length >= room.capacity) {
    throw new InvariantError(
      `La salle ${room.id} est pleine (capacité ${room.capacity}) : un cabinet = un patient.`,
    )
  }
  return assertRoomInvariants({
    ...room,
    occupantIds: [...room.occupantIds, patientId],
  })
}

/** Fait sortir un patient de la salle ; refuse un patient absent. */
export function dischargePatient(room: Room, patientId: PatientId): Room {
  if (!room.occupantIds.includes(patientId)) {
    throw new InvariantError(`Le patient ${patientId} n'est pas dans la salle ${room.id}.`)
  }
  return assertRoomInvariants({
    ...room,
    occupantIds: room.occupantIds.filter((id) => id !== patientId),
  })
}

export function openRoom(room: Room): Room {
  return assertRoomInvariants({ ...room, open: true })
}

/** Refuse de fermer une salle encore occupée : les patients doivent sortir d'abord. */
export function closeRoom(room: Room): Room {
  if (room.occupantIds.length > 0) {
    throw new InvariantError(`La salle ${room.id} est encore occupée : impossible de la fermer.`)
  }
  return assertRoomInvariants({ ...room, open: false })
}
