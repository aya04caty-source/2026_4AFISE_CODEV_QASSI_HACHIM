import type {
  Centimes,
  EquipmentKind,
  Minutes,
  PatientMotive,
  RoomKind,
  StaffId,
  StaffRole,
} from '@/domain/contracts'
import { EVENTS_CONFIG, type EventsConfig } from '@/domain/events/events.config'

/**
 * Configuration de la journée simulée (M7).
 *
 * Toutes les durées, rémunérations, coûts et dotations d'équipe vivent ici :
 * la boucle `day.ts` ne contient aucun seuil métier en dur. Les montants sont
 * exprimés en centimes, comme le contrat `Snapshot`.
 */

export interface StaffSeedConfig {
  readonly id: StaffId
  readonly name: string
  readonly role: StaffRole
  readonly competence: number
  readonly speed: number
  readonly shiftEndsAt: Minutes
}

export interface RoomSeedConfig {
  readonly id: string
  readonly kind: RoomKind
  readonly capacity?: number
}

export interface EquipmentSeedConfig {
  readonly id: string
  readonly kind: EquipmentKind
  readonly roomId?: string
}

export interface LateDoctorConfig {
  /** Journée de campagne concernée (J1 = tutoriel). */
  readonly day: number
  readonly staffId: StaffId
  readonly durationMinutes: Minutes
  readonly label: string
  readonly description: string
}

export interface DayConfig {
  readonly initialCash: Centimes
  readonly reputation: number
  /** Délai d'accueil en minutes avant l'entrée en salle d'attente. */
  readonly receptionMinutes: Minutes
  readonly billingMinutes: Minutes
  readonly leavingMinutes: Minutes
  readonly examMinutes: Minutes
  /** Perte de satisfaction par minute d'attente. */
  readonly waitSatisfactionPenaltyPerMinute: number
  readonly staff: readonly StaffSeedConfig[]
  readonly rooms: readonly RoomSeedConfig[]
  readonly equipment: readonly EquipmentSeedConfig[]
  readonly allowedRoles: Readonly<Record<PatientMotive, readonly StaffRole[]>>
  readonly roomKindsByRole: Readonly<Partial<Record<StaffRole, readonly RoomKind[]>>>
  readonly revenue: Readonly<Record<PatientMotive, Centimes>>
  readonly lateDoctor: LateDoctorConfig
  readonly fatigue: {
    readonly idlePerMinute: number
    readonly busyPerMinute: number
  }
  readonly reschedule: {
    readonly reputationLoss: number
  }
  readonly repairCost: Centimes
  /** Délai d'indisponibilité après une réparation payante (PRD §5). */
  readonly repairDelayMinutes: Minutes
  readonly backupCost: Centimes
  readonly backup: {
    readonly competence: number
    readonly speed: number
  }
  readonly events: EventsConfig
}

export const DAY_CONFIG: DayConfig = {
  initialCash: 1_000_000,
  reputation: 50,
  receptionMinutes: 2,
  billingMinutes: 2,
  leavingMinutes: 1,
  examMinutes: 10,
  waitSatisfactionPenaltyPerMinute: 0.75,
  staff: [
    {
      id: 'dr-1',
      name: 'Dr Martin',
      role: 'medecin_generaliste',
      competence: 70,
      speed: 60,
      shiftEndsAt: 480,
    },
    {
      id: 'dr-2',
      name: 'Dr Benali',
      role: 'medecin_generaliste',
      competence: 65,
      speed: 55,
      shiftEndsAt: 480,
    },
    {
      id: 'inf-1',
      name: 'Léa (IDE)',
      role: 'infirmier',
      competence: 65,
      speed: 75,
      shiftEndsAt: 480,
    },
    {
      id: 'sec-1',
      name: 'Sonia (accueil)',
      role: 'secretaire',
      competence: 50,
      speed: 80,
      shiftEndsAt: 480,
    },
    {
      id: 'tech-1',
      name: 'Yanis (technicien)',
      role: 'technicien',
      competence: 60,
      speed: 60,
      shiftEndsAt: 480,
    },
  ],
  rooms: [
    { id: 'accueil', kind: 'accueil' },
    { id: 'salle-attente', kind: 'salle_attente', capacity: 12 },
    { id: 'cabinet-1', kind: 'cabinet' },
    { id: 'cabinet-2', kind: 'cabinet' },
    { id: 'salle-examen', kind: 'salle_examen' },
    { id: 'labo', kind: 'laboratoire' },
    { id: 'caisse', kind: 'caisse' },
  ],
  equipment: [
    { id: 'ecg-1', kind: 'ecg', roomId: 'salle-examen' },
    { id: 'echo-1', kind: 'echo', roomId: 'salle-examen' },
    { id: 'analyseur-1', kind: 'analyseur_biologie', roomId: 'labo' },
  ],
  allowedRoles: {
    consultation: ['medecin_generaliste'],
    suivi_chronique: ['medecin_generaliste'],
    vaccination: ['infirmier', 'medecin_generaliste'],
    examen: ['technicien'],
    urgence_legere: ['medecin_generaliste'],
  },
  roomKindsByRole: {
    medecin_generaliste: ['cabinet'],
    infirmier: ['cabinet', 'salle_examen', 'laboratoire'],
    technicien: ['salle_examen', 'laboratoire'],
    secretaire: ['accueil', 'caisse'],
  },
  revenue: {
    consultation: 2500,
    suivi_chronique: 3000,
    vaccination: 1500,
    examen: 4000,
    urgence_legere: 3500,
  },
  lateDoctor: {
    day: 1,
    staffId: EVENTS_CONFIG.definitions.retard_medecin.staffId ?? 'dr-1',
    durationMinutes: EVENTS_CONFIG.definitions.retard_medecin.durationMinutes,
    label: EVENTS_CONFIG.definitions.retard_medecin.label,
    description: EVENTS_CONFIG.definitions.retard_medecin.description,
  },
  fatigue: {
    idlePerMinute: 0.005,
    busyPerMinute: 0.06,
  },
  reschedule: {
    reputationLoss: 2,
  },
  repairCost: 5000,
  repairDelayMinutes: 30,
  backupCost: 15000,
  backup: {
    competence: 60,
    speed: 60,
  },
  events: EVENTS_CONFIG,
}
