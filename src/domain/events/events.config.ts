import type {
  EquipmentId,
  EquipmentKind,
  EventKind,
  Minutes,
  PatientMotive,
  Priority,
  StaffId,
  Tick,
} from '@/domain/contracts'

/**
 * Catalogue et calendrier des cinq événements (M8, PRD §7, domain-model §9).
 *
 * Un événement est un modificateur d'état horodaté : il ne retire jamais de
 * points directement. Tous les délais, multiplicateurs et seuils sont des
 * données de configuration ; `events.ts` et `day.ts` ne contiennent aucun seuil
 * métier en dur.
 *
 * Le contrat nomme l'événement `controle_ars` ; le libellé joueur reste
 * « Contrôle surprise » (PRD §7.1).
 */

export interface EventDefinition {
  readonly kind: EventKind
  readonly label: string
  readonly description: string
  readonly severity: 'info' | 'warning' | 'critical'
  /** Minute de la journée à laquelle l'événement se déclenche. */
  readonly startTick: Tick
  readonly durationMinutes: Minutes
  /** Professionnel neutralisé, le cas échéant. */
  readonly staffId?: StaffId
  /** Équipement ciblé, le cas échéant. */
  readonly equipmentId?: EquipmentId
}

export interface EventsConfig {
  readonly definitions: Readonly<Record<EventKind, EventDefinition>>
  /** Journées scriptées de la campagne (J1 à J3). */
  readonly fixedDays: Readonly<Record<number, readonly EventKind[]>>
  /** Combinaisons explicitement handicapantes (PRD §7.2). */
  readonly combinations: readonly (readonly EventKind[])[]
  readonly day4DrawCount: number
  readonly day5DrawCount: number
  readonly freeDayDrawCount: number
  readonly vagueGrippe: {
    readonly arrivalRateMultiplier: number
    readonly consultationExtraMinutes: Minutes
    /** Multiplicateur de la pénalité de satisfaction par minute d'attente. */
    readonly satisfactionPenaltyMultiplier: number
    /** Occupation de la salle d'attente à partir de laquelle le risque de contagion s'applique. */
    readonly contagionSaturationThreshold: number
    /** Perte de réputation par minute passée au-dessus du seuil de contagion. */
    readonly contagionReputationLossPerMinute: number
  }
  readonly panneEcg: {
    readonly equipmentId: EquipmentId
    readonly equipmentKind: EquipmentKind
    readonly repairMinutes: Minutes
  }
  readonly controleSurprise: {
    /** Fenêtre rétrospective inspectée, en minutes simulées (4 heures). */
    readonly lookbackMinutes: Minutes
    readonly maxWaitThreshold: Minutes
    readonly goodThreshold: number
    readonly reputationGoodDelta: number
    readonly reputationBadDelta: number
    readonly maxWaitPenaltyPerMinute: number
    readonly saturationThreshold: number
    readonly saturationPenalty: number
    readonly abandonPenaltyPerRate: number
    readonly logWarningPenalty: number
    readonly logCriticalPenalty: number
  }
  readonly patientMystere: {
    readonly age: number
    readonly motive: PatientMotive
    readonly priority: Priority
    readonly chronic: boolean
    readonly requiresEquipment: EquipmentKind
  }
}

export const EVENT_KINDS: readonly EventKind[] = [
  'vague_grippe',
  'panne_equipement',
  'retard_medecin',
  'controle_ars',
  'patient_mystere',
]

export const EVENTS_CONFIG: EventsConfig = {
  definitions: {
    vague_grippe: {
      kind: 'vague_grippe',
      label: 'Vague de grippe',
      description:
        'Afflux de patients ×2,5 pendant 3 h ; consultations allongées de 5 min et attente plus pesante.',
      severity: 'warning',
      startTick: 60,
      durationMinutes: 180,
    },
    panne_equipement: {
      kind: 'panne_equipement',
      label: "Panne de l'ECG",
      description:
        "L'ECG est indisponible : les examens qui en dépendent sont bloqués jusqu'à réparation.",
      severity: 'critical',
      startTick: 30,
      durationMinutes: 240,
      equipmentId: 'ecg-1',
    },
    retard_medecin: {
      kind: 'retard_medecin',
      label: 'Médecin en retard',
      description: 'Un médecin est indisponible 90 minutes : redistribuez les patients.',
      severity: 'warning',
      startTick: 0,
      durationMinutes: 90,
      staffId: 'dr-1',
    },
    controle_ars: {
      kind: 'controle_ars',
      label: 'Contrôle surprise',
      description:
        "L'inspecteur évalue les 4 heures précédentes (attente, abandons, occupation, journal).",
      severity: 'info',
      startTick: 240,
      durationMinutes: 15,
    },
    patient_mystere: {
      kind: 'patient_mystere',
      label: 'Patient mystère',
      description:
        'Un parcours inhabituel (examen avec analyseur biologique, suivi chronique) est à router correctement.',
      severity: 'info',
      startTick: 90,
      durationMinutes: 60,
    },
  },
  fixedDays: {
    1: ['retard_medecin'],
    2: ['vague_grippe'],
    3: ['panne_equipement', 'controle_ars'],
  },
  combinations: [
    ['vague_grippe', 'retard_medecin'],
    ['panne_equipement', 'controle_ars'],
    ['patient_mystere', 'vague_grippe'],
  ],
  day4DrawCount: 2,
  day5DrawCount: 3,
  freeDayDrawCount: 2,
  vagueGrippe: {
    arrivalRateMultiplier: 2.5,
    consultationExtraMinutes: 5,
    satisfactionPenaltyMultiplier: 1.5,
    contagionSaturationThreshold: 1,
    contagionReputationLossPerMinute: 0.05,
  },
  panneEcg: {
    equipmentId: 'ecg-1',
    equipmentKind: 'ecg',
    repairMinutes: 240,
  },
  controleSurprise: {
    lookbackMinutes: 240,
    maxWaitThreshold: 20,
    goodThreshold: 70,
    reputationGoodDelta: 2,
    reputationBadDelta: -3,
    maxWaitPenaltyPerMinute: 1.5,
    saturationThreshold: 0.8,
    saturationPenalty: 20,
    abandonPenaltyPerRate: 50,
    logWarningPenalty: 10,
    logCriticalPenalty: 20,
  },
  patientMystere: {
    age: 78,
    motive: 'examen',
    priority: 1,
    chronic: true,
    requiresEquipment: 'analyseur_biologie',
  },
}
