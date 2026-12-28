import type {
  EquipmentKind,
  Minutes,
  PatientId,
  PatientMotive,
  PatientPhase,
  Priority,
  RoomId,
  StaffId,
} from '@/domain/contracts'
import { IllegalTransitionError, InvariantError } from '@/domain/core/errors'

/**
 * Entité Patient interne au domaine (non exposée dans `contracts/`).
 *
 * Le parcours est une machine à états explicite : toute transition non prévue
 * lève `IllegalTransitionError`, et chaque état vérifie ses invariants avant
 * d'être retourné. L'interface ne voit que le `PatientView` du Snapshot.
 */
export interface Patient {
  readonly id: PatientId
  readonly age: number
  readonly motive: PatientMotive
  readonly priority: Priority
  readonly phase: PatientPhase
  /** 0–100. Décroît pendant l'attente ; à 0, le patient quitte le cabinet. */
  readonly patience: number
  /** 0–100. Alimentée par l'attente, la durée et l'accueil (KPI M6). */
  readonly satisfaction: number
  /** Minutes cumulées passées en attente, source du KPI Accès. */
  readonly waitedMinutes: Minutes
  readonly assignedStaffId?: StaffId
  readonly roomId?: RoomId
  readonly requiresEquipment?: EquipmentKind
  readonly chronic: boolean
}

export interface NewPatient {
  readonly id: PatientId
  readonly age: number
  readonly motive: PatientMotive
  readonly priority: Priority
  readonly chronic?: boolean
  readonly requiresEquipment?: EquipmentKind
}

/** Transitions autorisées par la machine à états (docs/domain-model.md §3.1). */
export const PATIENT_TRANSITIONS: Readonly<Record<PatientPhase, readonly PatientPhase[]>> = {
  arriving: ['reception', 'left'],
  reception: ['waiting', 'left'],
  waiting: ['consulting', 'left'],
  consulting: ['exam', 'billing'],
  exam: ['billing'],
  billing: ['leaving'],
  leaving: ['left'],
  left: [],
}

export interface TransitionOptions {
  readonly staffId?: StaffId
  readonly roomId?: RoomId
}

/** Crée un patient qui entre dans le cabinet, encore en phase `arriving`. */
export function createPatient(input: NewPatient): Patient {
  if (input.id.trim().length === 0) {
    throw new InvariantError('Un patient doit avoir un identifiant non vide.')
  }
  if (!Number.isInteger(input.age) || input.age < 0 || input.age > 120) {
    throw new InvariantError(`Âge de patient invalide : ${input.age}`)
  }
  if (!Number.isInteger(input.priority) || input.priority < 1 || input.priority > 5) {
    throw new InvariantError(`Priorité de patient invalide : ${input.priority}`)
  }

  const chronic = input.chronic ?? input.motive === 'suivi_chronique'

  if (input.motive === 'examen' && input.requiresEquipment === undefined) {
    throw new InvariantError("Un examen doit préciser l'équipement requis.")
  }
  if (input.motive !== 'examen' && input.requiresEquipment !== undefined) {
    throw new InvariantError("Seul un examen peut requérir un équipement.")
  }
  if (input.motive === 'suivi_chronique' && !chronic) {
    throw new InvariantError('Un suivi chronique doit être marqué comme chronique.')
  }

  return assertPatientInvariants({
    id: input.id,
    age: input.age,
    motive: input.motive,
    priority: input.priority,
    phase: 'arriving',
    patience: 100,
    satisfaction: 100,
    waitedMinutes: 0,
    requiresEquipment: input.requiresEquipment,
    chronic,
  })
}

export function canTransition(patient: Patient, to: PatientPhase): boolean {
  return PATIENT_TRANSITIONS[patient.phase].includes(to)
}

/**
 * Applique une transition validée.
 *
 * - `waiting` : aucun professionnel ni salle (le patient attend).
 * - `consulting` : exactement un professionnel et une salle.
 * - `exam` : équipement requis et salle d'examen.
 * - `billing`, `leaving`, `left` : les ressources sont libérées.
 */
export function transitionPatient(
  patient: Patient,
  to: PatientPhase,
  options: TransitionOptions = {},
): Patient {
  if (!canTransition(patient, to)) {
    throw new IllegalTransitionError(`patient ${patient.id}`, patient.phase, to)
  }

  switch (to) {
    case 'reception':
    case 'arriving':
      return assertPatientInvariants({
        ...patient,
        phase: to,
        assignedStaffId: undefined,
        roomId: undefined,
      })

    case 'waiting':
      return assertPatientInvariants({
        ...patient,
        phase: to,
        assignedStaffId: undefined,
        roomId: undefined,
      })

    case 'consulting':
      if (options.staffId === undefined) {
        throw new InvariantError('Une consultation exige un professionnel.')
      }
      if (options.roomId === undefined) {
        throw new InvariantError('Une consultation exige une salle.')
      }
      return assertPatientInvariants({
        ...patient,
        phase: to,
        assignedStaffId: options.staffId,
        roomId: options.roomId,
      })

    case 'exam':
      if (patient.requiresEquipment === undefined) {
        throw new InvariantError('Un patient sans équipement requis ne peut pas passer en examen.')
      }
      if (options.roomId === undefined) {
        throw new InvariantError("Un examen exige une salle d'examen.")
      }
      return assertPatientInvariants({
        ...patient,
        phase: to,
        assignedStaffId: undefined,
        roomId: options.roomId,
      })

    case 'billing':
    case 'leaving':
    case 'left':
      return assertPatientInvariants({
        ...patient,
        phase: to,
        assignedStaffId: undefined,
        roomId: undefined,
      })
  }
}

export interface WaitingResult {
  readonly patient: Patient
  /** Vrai si la patience a atteint zéro : le patient est parti sans consultation. */
  readonly abandoned: boolean
}

/**
 * Fait patienter un patient pendant `minutes` minutes simulées.
 *
 * La patience décroît d'une unité par minute. À zéro, le patient passe en `left`
 * et `abandoned` vaut vrai : le moteur incrémente alors son compteur d'abandons.
 */
export function waitPatient(patient: Patient, minutes: Minutes): WaitingResult {
  if (patient.phase !== 'waiting') {
    throw new InvariantError(
      `Seul un patient en attente peut patienter (état courant : ${patient.phase}).`,
    )
  }
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new RangeError(`La durée d'attente doit être un entier positif ou nul, reçu ${minutes}`)
  }

  const waitedMinutes = patient.waitedMinutes + minutes
  const patience = Math.max(0, patient.patience - minutes)

  if (patience === 0) {
    return {
      patient: transitionPatient({ ...patient, patience, waitedMinutes }, 'left'),
      abandoned: true,
    }
  }

  return {
    patient: assertPatientInvariants({ ...patient, patience, waitedMinutes }),
    abandoned: false,
  }
}

/** Vérifie et retourne le patient ; lève `InvariantError` si son état est incohérent. */
export function assertPatientInvariants(patient: Patient): Patient {
  if (patient.patience < 0 || patient.patience > 100) {
    throw new InvariantError(`Patience hors de [0, 100] : ${patient.patience}`)
  }
  if (patient.satisfaction < 0 || patient.satisfaction > 100) {
    throw new InvariantError(`Satisfaction hors de [0, 100] : ${patient.satisfaction}`)
  }
  if (!Number.isInteger(patient.waitedMinutes) || patient.waitedMinutes < 0) {
    throw new InvariantError(`Temps d'attente invalide : ${patient.waitedMinutes}`)
  }

  if (patient.phase === 'waiting' && (patient.assignedStaffId || patient.roomId)) {
    throw new InvariantError('Un patient en attente ne peut avoir ni professionnel ni salle.')
  }
  if (patient.phase === 'consulting' && (!patient.assignedStaffId || !patient.roomId)) {
    throw new InvariantError('Une consultation exige exactement un professionnel et une salle.')
  }
  if (patient.phase === 'exam' && (!patient.roomId || !patient.requiresEquipment)) {
    throw new InvariantError("Un examen exige une salle et l'équipement requis.")
  }
  if (patient.phase === 'left' && (patient.assignedStaffId || patient.roomId)) {
    throw new InvariantError('Un patient parti ne peut plus occuper de ressource.')
  }

  return patient
}
