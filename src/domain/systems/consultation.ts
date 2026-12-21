import type { Minutes, PatientId, PatientMotive, RoomId, StaffId, Tick } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import type { Random } from '@/domain/core/random'
import { transitionPatient, type Patient } from '@/domain/entities/patient'
import { admitPatient, dischargePatient, type Room } from '@/domain/entities/room'
import {
  assertStaffInvariants,
  assignStaff,
  releaseStaff,
  type Staff,
} from '@/domain/entities/staff'
import {
  CONSULTATION_CONFIG,
  type ConsultationConfig,
  type FactorRange,
} from '@/domain/systems/consultation.config'

/**
 * Processus P5 — cycle de consultation (docs/domain-model.md §5).
 *
 * Durée = base(motif) × facteur(vitesse) × facteur(fatigue), éventuellement
 * réduite par `shortened`. La probabilité d'erreur dépend de la compétence, de
 * la fatigue et du caractère écourté de la consultation ; elle est figée au
 * démarrage, puis tirée dans le flux PRNG `quality` à la fin (ADR-0004).
 *
 * Le module gère l'occupation et la libération de la salle et du professionnel.
 * La facturation et le départ (P7/P8) restent hors de son périmètre : à la fin,
 * le patient passe en phase `billing`.
 */

function assertPercent(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new InvariantError(`${field} hors de [0, 100] : ${value}`)
  }
}

function interpolate(range: FactorRange, percent: number): number {
  return range.atZero + (range.atHundred - range.atZero) * (percent / 100)
}

function clampProbability(value: number, max: number): number {
  return Math.min(Math.min(1, max), Math.max(0, value))
}

/** Facteur de durée lié à la vitesse : 0 → `atZero`, 100 → `atHundred`. */
export function speedDurationFactor(
  speed: number,
  config: ConsultationConfig = CONSULTATION_CONFIG,
): number {
  assertPercent(speed, 'Vitesse')
  return interpolate(config.speedFactor, speed)
}

/** Facteur de durée lié à la fatigue : 0 → `atZero`, 100 → `atHundred`. */
export function fatigueDurationFactor(
  fatigue: number,
  config: ConsultationConfig = CONSULTATION_CONFIG,
): number {
  assertPercent(fatigue, 'Fatigue')
  return interpolate(config.fatigueFactor, fatigue)
}

export interface ConsultationOptions {
  readonly shortened?: boolean
  /** Allongement d'événement (ex. vague de grippe : +5 min), en minutes entières. */
  readonly extraDurationMinutes?: number
  readonly config?: ConsultationConfig
}

/** Durée d'une consultation, en minutes entières, bornée par le minimum configuré. */
export function consultationDuration(
  staff: Staff,
  motive: PatientMotive,
  options: ConsultationOptions = {},
): Minutes {
  const config = options.config ?? CONSULTATION_CONFIG
  assertStaffInvariants(staff)

  const base = config.baseDurationMinutes[motive]
  if (!Number.isInteger(base) || base <= 0) {
    throw new InvariantError(`Durée de base invalide pour le motif ${motive} : ${base}`)
  }

  const extra = options.extraDurationMinutes ?? 0
  if (!Number.isInteger(extra) || extra < 0) {
    throw new RangeError(`Allongement de consultation invalide : ${extra}`)
  }

  const shortenedFactor = options.shortened === true ? config.shortenedDurationFactor : 1
  const raw =
    base *
    speedDurationFactor(staff.speed, config) *
    fatigueDurationFactor(staff.fatigue, config) *
    shortenedFactor

  return Math.max(config.minimumDurationMinutes, Math.round(raw) + extra)
}

/**
 * Probabilité d'erreur d'une consultation.
 *
 * `base × (1 − réduction × compétence) × (1 + pente × fatigue) × risque élevé × écourtée`.
 * Le franchissement du seuil de fatigue (80 par défaut) applique un multiplicateur
 * fort : c'est la traduction du principe « fatigue ≥ 80 ⇒ erreurs nettement plus probables ».
 */
export function consultationErrorProbability(
  staff: Staff,
  options: ConsultationOptions = {},
): number {
  const config = options.config ?? CONSULTATION_CONFIG
  assertStaffInvariants(staff)
  const error = config.error

  const competenceFactor = 1 - error.competenceReduction * (staff.competence / 100)
  const fatigueFactor = 1 + error.fatigueSlope * (staff.fatigue / 100)
  const highRisk = staff.fatigue >= error.highFatigueThreshold ? error.highFatigueMultiplier : 1
  const shortened = options.shortened === true ? error.shortenedMultiplier : 1

  return clampProbability(
    error.baseProbability * competenceFactor * fatigueFactor * highRisk * shortened,
    error.maxProbability,
  )
}

/** Consultation en cours : le patient occupe le professionnel et la salle jusqu'à `endsAtTick`. */
export interface Consultation {
  readonly patientId: PatientId
  readonly staffId: StaffId
  readonly roomId: RoomId
  readonly startedAtTick: Tick
  readonly durationMinutes: Minutes
  readonly endsAtTick: Tick
  readonly shortened: boolean
  /** Probabilité d'erreur figée au démarrage, d'après l'état du professionnel. */
  readonly errorProbability: number
}

export interface StartConsultationInput {
  readonly patient: Patient
  readonly staff: Staff
  readonly room: Room
  readonly tick: Tick
  readonly shortened?: boolean
  readonly extraDurationMinutes?: number
  readonly config?: ConsultationConfig
}

export interface StartedConsultation {
  readonly consultation: Consultation
  readonly patient: Patient
  readonly staff: Staff
  readonly room: Room
}

/**
 * Démarre une consultation : le patient passe en `consulting`, le professionnel
 * et la salle deviennent occupés. Refuse un patient hors d'attente, un
 * professionnel indisponible ou déjà occupé, une salle fermée ou pleine.
 */
export function startConsultation(input: StartConsultationInput): StartedConsultation {
  const { patient, staff, room, tick, shortened = false, config = CONSULTATION_CONFIG } = input

  if (!Number.isInteger(tick) || tick < 0) {
    throw new RangeError(`Tick de démarrage invalide : ${tick}`)
  }

  const durationMinutes = consultationDuration(staff, patient.motive, {
    shortened,
    extraDurationMinutes: input.extraDurationMinutes,
    config,
  })
  const errorProbability = consultationErrorProbability(staff, { shortened, config })

  const consulting = transitionPatient(patient, 'consulting', {
    staffId: staff.id,
    roomId: room.id,
  })
  const assignedStaff = assignStaff(staff, patient.id, room.id)
  const occupiedRoom = admitPatient(room, patient.id)

  return {
    consultation: {
      patientId: patient.id,
      staffId: staff.id,
      roomId: room.id,
      startedAtTick: tick,
      durationMinutes,
      endsAtTick: tick + durationMinutes,
      shortened,
      errorProbability,
    },
    patient: consulting,
    staff: assignedStaff,
    room: occupiedRoom,
  }
}

/** Vrai si la consultation a atteint son terme au tick courant. */
export function isConsultationDue(consultation: Consultation, tick: Tick): boolean {
  return tick >= consultation.endsAtTick
}

export interface FinishConsultationInput {
  readonly consultation: Consultation
  readonly patient: Patient
  readonly staff: Staff
  readonly room: Room
  readonly tick: Tick
  /** Flux PRNG dédié à la qualité (erreurs de consultation, ADR-0004). */
  readonly quality: Random
  /**
   * Phase suivante : `billing` par défaut, ou `exam` pour un motif `examen`.
   * Dans le second cas, la salle reste occupée par le patient pendant l'examen.
   */
  readonly nextPhase?: 'billing' | 'exam'
}

export interface ConsultationOutcome {
  readonly patient: Patient
  readonly staff: Staff
  readonly room: Room
  readonly error: boolean
  readonly errorProbability: number
  readonly durationMinutes: Minutes
  readonly shortened: boolean
}

/**
 * Termine une consultation arrivée à échéance.
 *
 * Tire l'erreur éventuelle dans le flux `quality`, libère la salle et le
 * professionnel, puis place le patient en `billing`. Refuse une consultation
 * encore en cours ou un état incohérent (mauvais patient, salle ou praticien).
 */
export function finishConsultation(input: FinishConsultationInput): ConsultationOutcome {
  const { consultation, patient, staff, room, tick, quality } = input

  if (!Number.isInteger(tick) || tick < 0) {
    throw new RangeError(`Tick de fin invalide : ${tick}`)
  }
  if (!isConsultationDue(consultation, tick)) {
    throw new InvariantError(
      `La consultation de ${patient.id} dure encore ${consultation.endsAtTick - tick} min.`,
    )
  }
  if (
    patient.phase !== 'consulting' ||
    patient.id !== consultation.patientId ||
    patient.assignedStaffId !== consultation.staffId ||
    patient.roomId !== consultation.roomId
  ) {
    throw new InvariantError(
      `Le patient ${patient.id} n'est pas en consultation avec ${consultation.staffId} dans ${consultation.roomId}.`,
    )
  }
  if (staff.id !== consultation.staffId || staff.currentPatientId !== patient.id) {
    throw new InvariantError(
      `Le professionnel ${staff.id} ne suit pas le patient ${patient.id}.`,
    )
  }
  if (room.id !== consultation.roomId || !room.occupantIds.includes(patient.id)) {
    throw new InvariantError(
      `Le patient ${patient.id} n'occupe pas la salle ${consultation.roomId}.`,
    )
  }

  const error = quality.chance(consultation.errorProbability)
  const nextPhase = input.nextPhase ?? 'billing'

  if (nextPhase === 'exam') {
    if (patient.requiresEquipment === undefined || patient.roomId === undefined) {
      throw new InvariantError(
        `Le patient ${patient.id} n'a ni équipement requis ni salle pour passer en examen.`,
      )
    }
    return {
      patient: transitionPatient(patient, 'exam', { roomId: patient.roomId }),
      staff: releaseStaff(staff),
      // Le patient reste dans la salle d'examen jusqu'à la fin de l'examen.
      room,
      error,
      errorProbability: consultation.errorProbability,
      durationMinutes: consultation.durationMinutes,
      shortened: consultation.shortened,
    }
  }

  return {
    patient: transitionPatient(patient, 'billing'),
    staff: releaseStaff(staff),
    room: dischargePatient(room, patient.id),
    error,
    errorProbability: consultation.errorProbability,
    durationMinutes: consultation.durationMinutes,
    shortened: consultation.shortened,
  }
}
