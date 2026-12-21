import type { EquipmentId, EquipmentKind, RoomId, Tick } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'

/**
 * Entité Équipement interne au domaine (docs/domain-model.md §3.4).
 *
 * Un équipement non opérationnel reste indisponible jusqu'à la fin de sa
 * réparation ; un patient qui en a besoin reste alors bloqué en attente
 * (sa patience continue de décroître, il ne disparaît pas).
 */
export interface Equipment {
  readonly id: EquipmentId
  readonly kind: EquipmentKind
  readonly operational: boolean
  readonly roomId?: RoomId
  /** Tick de remise en service attendue, `undefined` si opérationnel ou non planifié. */
  readonly repairEndsAtTick?: Tick
}

export interface NewEquipment {
  readonly id: EquipmentId
  readonly kind: EquipmentKind
  readonly roomId?: RoomId
}

export function createEquipment(input: NewEquipment): Equipment {
  if (input.id.trim().length === 0) {
    throw new InvariantError('Un équipement doit avoir un identifiant non vide.')
  }
  return assertEquipmentInvariants({
    id: input.id,
    kind: input.kind,
    operational: true,
    roomId: input.roomId,
  })
}

export function assertEquipmentInvariants(equipment: Equipment): Equipment {
  if (equipment.operational && equipment.repairEndsAtTick !== undefined) {
    throw new InvariantError(
      `L'équipement ${equipment.id} est opérationnel et ne peut avoir de fin de réparation.`,
    )
  }
  if (
    equipment.repairEndsAtTick !== undefined &&
    (!Number.isInteger(equipment.repairEndsAtTick) || equipment.repairEndsAtTick < 0)
  ) {
    throw new InvariantError(`Fin de réparation invalide : ${equipment.repairEndsAtTick}`)
  }
  return equipment
}

/**
 * Déclare une panne : l'équipement devient indisponible jusqu'au tick
 * `currentTick + repairTicks`. Refusé s'il est déjà en panne.
 */
export function breakEquipment(equipment: Equipment, repairTicks: Tick, currentTick: Tick): Equipment {
  if (!equipment.operational) {
    throw new InvariantError(`L'équipement ${equipment.id} est déjà en panne.`)
  }
  if (!Number.isInteger(repairTicks) || repairTicks <= 0) {
    throw new RangeError(`Durée de réparation invalide : ${repairTicks}`)
  }
  if (!Number.isInteger(currentTick) || currentTick < 0) {
    throw new RangeError(`Tick courant invalide : ${currentTick}`)
  }
  return assertEquipmentInvariants({
    ...equipment,
    operational: false,
    repairEndsAtTick: currentTick + repairTicks,
  })
}

/**
 * Planifie ou accélère une réparation payante : l'équipement reste indisponible
 * jusqu'au tick `endsAtTick`. Refuse un équipement déjà opérationnel.
 */
export function scheduleEquipmentRepair(equipment: Equipment, endsAtTick: Tick): Equipment {
  if (equipment.operational) {
    throw new InvariantError(`L'équipement ${equipment.id} est déjà opérationnel.`)
  }
  if (!Number.isInteger(endsAtTick) || endsAtTick < 0) {
    throw new RangeError(`Fin de réparation invalide : ${endsAtTick}`)
  }
  return assertEquipmentInvariants({
    ...equipment,
    operational: false,
    repairEndsAtTick: endsAtTick,
  })
}

/** Remet l'équipement en service immédiatement (réparation manuelle ou fin planifiée). */
export function restoreEquipment(equipment: Equipment): Equipment {
  return assertEquipmentInvariants({
    ...equipment,
    operational: true,
    repairEndsAtTick: undefined,
  })
}

/**
 * Applique l'écoulement du temps : remet en service l'équipement dont la
 * réparation est due au tick courant. Sinon retourne l'équipement inchangé.
 */
export function tickEquipmentRepair(equipment: Equipment, currentTick: Tick): Equipment {
  if (
    !equipment.operational &&
    equipment.repairEndsAtTick !== undefined &&
    currentTick >= equipment.repairEndsAtTick
  ) {
    return restoreEquipment(equipment)
  }
  return equipment
}

/**
 * Vrai si au moins un équipement du type demandé est opérationnel dans le
 * parc des équipements (un examen ne peut pas démarrer sinon : patient bloqué).
 */
export function hasOperationalEquipment(
  equipment: readonly Equipment[],
  kind: EquipmentKind,
): boolean {
  return equipment.some((item) => item.kind === kind && item.operational)
}
