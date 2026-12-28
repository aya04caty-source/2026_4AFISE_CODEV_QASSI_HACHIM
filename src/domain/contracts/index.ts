/**
 * Contrat partagé entre le moteur de domaine et l'interface.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CE FICHIER EST LE SEUL POINT DE CONTACT ENTRE LES DEUX MOITIÉS DU PROJET.
 *
 *   src/domain/ + src/engine/   →  produit un `Snapshot`, consomme des `Action`
 *   src/ui/ + src/app/          →  lit un `Snapshot`, émet des `Action`
 *
 * Règles (voir AGENTS.md §3 et ADR-0003) :
 *   1. Le contrat décrit ce qui TRAVERSE la frontière, jamais le modèle interne.
 *   2. Après M0 : ajouts uniquement. Aucun renommage, aucune suppression.
 *   3. Toute modification est relue par les deux membres (cf. CODEOWNERS).
 *   4. Aucun type de ce fichier ne doit importer React, Next ou le DOM.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Version : 0.1 (M0)
 */

/* ========================================================================== */
/* Unités et identifiants                                                     */
/* ========================================================================== */

/** Numéro de tick courant. 1 tick = 1 minute simulée. Source unique du temps. */
export type Tick = number;

/** Durée exprimée en minutes simulées. */
export type Minutes = number;

/** Montant exprimé en centimes, toujours entier (jamais de flottant monétaire). */
export type Centimes = number;

/** Graine du générateur pseudo-aléatoire. Même graine => même partie. */
export type Seed = number;

export type PatientId = string;
export type StaffId = string;
export type RoomId = string;
export type EquipmentId = string;
export type EventId = string;

/* ========================================================================== */
/* Vocabulaire métier                                                         */
/* ========================================================================== */

/**
 * Motif de venue — catégorie ORGANISATIONNELLE, jamais une pathologie.
 * Détermine une durée, une ressource et un circuit. Voir docs/domain-model.md §1.
 */
export type PatientMotive =
  | 'consultation'
  | 'suivi_chronique'
  | 'vaccination'
  | 'examen'
  | 'urgence_legere';

/**
 * Position du patient dans son parcours.
 *
 *   arriving → reception → waiting → consulting → [exam] → billing → leaving → left
 *                    └──────────────────────────────► left  (abandon ou départ)
 */
export type PatientPhase =
  | 'arriving'
  | 'reception'
  | 'waiting'
  | 'consulting'
  | 'exam'
  | 'billing'
  | 'leaving'
  | 'left';

/** 1 = le plus urgent, 5 = le moins urgent. Révisable par le joueur. */
export type Priority = 1 | 2 | 3 | 4 | 5;

export type StaffRole =
  | 'medecin_generaliste'
  | 'specialiste'
  | 'infirmier'
  | 'secretaire'
  | 'technicien';

export type RoomKind =
  | 'accueil'
  | 'salle_attente'
  | 'cabinet'
  | 'salle_examen'
  | 'laboratoire'
  | 'caisse';

export type EquipmentKind = 'ecg' | 'echo' | 'analyseur_biologie';

/** Types d'événements du catalogue. Voir PRD §7. */
export type EventKind =
  | 'vague_grippe'
  | 'panne_equipement'
  | 'retard_medecin'
  | 'controle_ars'
  | 'patient_mystere';

/** État temporel de la journée. */
export type DayStatus = 'briefing' | 'running' | 'paused' | 'ended';

/** Vitesse de simulation. 0 = pause. */
export type Speed = 0 | 1 | 2 | 4;

/* ========================================================================== */
/* Vues de lecture (Snapshot)                                                 */
/* ========================================================================== */

export interface PatientView {
  readonly id: PatientId;
  readonly age: number;
  readonly motive: PatientMotive;
  readonly priority: Priority;
  readonly phase: PatientPhase;
  /** 0–100. Décroît pendant l'attente ; à 0, le patient quitte le cabinet. */
  readonly patience: number;
  /** 0–100. Alimentée par l'attente, la durée de consultation et l'accueil. */
  readonly satisfaction: number;
  /** Tick d'entrée en file, `undefined` tant que le patient n'attend pas. */
  readonly waitingSince?: Tick;
  readonly assignedStaffId?: StaffId;
  readonly roomId?: RoomId;
  /** Équipement nécessaire au parcours, le cas échéant (motif `examen`). */
  readonly requiresEquipment?: EquipmentKind;
  /** Patient en suivi chronique : le suivi est attendu et pèse sur le pilier Qualité. */
  readonly chronic: boolean;
}

export interface StaffView {
  readonly id: StaffId;
  readonly name: string;
  readonly role: StaffRole;
  readonly available: boolean;
  /** 0–100. Cumulative sur la campagne ; au-delà de 80, risque d'erreur et de départ. */
  readonly fatigue: number;
  /** 0–100. Réduit la durée de consultation effectuée. */
  readonly speed: number;
  /** Minute de fin de vacation. Au-delà, les heures sont des heures supplémentaires. */
  readonly shiftEndsAt: Minutes;
  readonly currentPatientId?: PatientId;
  readonly roomId?: RoomId;
}

export interface RoomView {
  readonly id: RoomId;
  readonly kind: RoomKind;
  readonly capacity: number;
  readonly open: boolean;
  readonly occupantIds: readonly PatientId[];
}

export interface EquipmentView {
  readonly id: EquipmentId;
  readonly kind: EquipmentKind;
  readonly operational: boolean;
  readonly roomId?: RoomId;
  /** Ticks restants avant remise en service, `undefined` si opérationnel. */
  readonly repairEndsAtTick?: Tick;
}

export interface EventView {
  readonly id: EventId;
  readonly kind: EventKind;
  readonly label: string;
  readonly description: string;
  readonly startedAtTick: Tick;
  readonly endsAtTick?: Tick;
  readonly severity: 'info' | 'warning' | 'critical';
}

export interface LogEntry {
  readonly tick: Tick;
  readonly level: 'info' | 'warn' | 'critical';
  readonly message: string;
}

/* ========================================================================== */
/* Indicateurs et score                                                       */
/* ========================================================================== */

export interface KpiView {
  readonly patientsSeen: number;
  readonly patientsWaiting: number;
  readonly patientsAbandoned: number;
  readonly avgWaitMinutes: number;
  readonly avgConsultMinutes: number;
  /** 0–100. */
  readonly satisfaction: number;
  /** 0–1. Consultations en erreur / consultations effectuées. */
  readonly errorRate: number;
  readonly cash: Centimes;
  readonly dayResult: Centimes;
  /** 0–100. Moyenne de la fatigue de l'équipe. */
  readonly staffFatigue: number;
  /** 0–1. Occupation de la salle d'attente. Au-delà de 1, saturation. */
  readonly occupancy: number;
}

/** Les cinq dimensions du score. Voir PRD §6.1. */
export type ScorePillar =
  | 'acces'
  | 'qualite'
  | 'satisfaction'
  | 'viabilite'
  | 'bien_etre';

export interface PillarScore {
  /** 0–100. */
  readonly value: number;
  /** Poids appliqué (0–1). Somme des poids = 1. */
  readonly weight: number;
  /** Détail des indicateurs ayant produit la note, pour l'affichage du HUD. */
  readonly kpis: Readonly<Record<string, number>>;
}

export type TitleId =
  | 'chef_orchestre'
  | 'as_imprevu'
  | 'champion_patients'
  | 'gardien_equipe'
  | 'gestionnaire_prudent'
  | 'journee_noire';

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ScoreBreakdown {
  readonly pillars: Readonly<Record<ScorePillar, PillarScore>>;
  /** Moyenne pondérée avant pénalité. 0–100. */
  readonly weighted: number;
  /** Multiplicateur de négligence : 1, 0.8 ou 0.6. Voir PRD §6.3. */
  readonly penalty: number;
  /** IPC final = weighted × penalty. 0–100. */
  readonly total: number;
  readonly grade: Grade;
  readonly title: TitleId;
  /** Métriques dédiées à l'attribution des titres. Voir PRD §8.1. */
  readonly metrics: {
    /** 0–100. `1 − (temps morts + conflits de salle) / temps total`. */
    readonly coordination: number;
    /** 0–100. Vitesse de retour à la normale après un pic. */
    readonly resilience: number;
    /** 0–100. Marge, respect du budget d'urgence, conformité. */
    readonly prudence: number;
  };
}

/* ========================================================================== */
/* Campagne (M9)                                                              */
/* ========================================================================== */

export type CampaignStatus = 'in_progress' | 'completed' | 'failed';

export type CampaignFailureKind =
  | 'faillite'
  | 'effondrement_equipe'
  | 'scandale'
  | 'retrait_agrement';

export interface CampaignFailureView {
  readonly kind: CampaignFailureKind;
  /** Explication pédagogique de la décision ayant conduit à l'échec. */
  readonly explanation: string;
}

export interface CampaignDayView {
  readonly day: number;
  readonly ipc: number;
  readonly grade: Grade;
  readonly title: TitleId;
  readonly cash: Centimes;
  readonly reputation: number;
  readonly errorRate: number;
  readonly patientsSeen: number;
  readonly patientsAbandoned: number;
}

/** État de la campagne de cinq journées exposé à l'interface. */
export interface CampaignView {
  readonly day: number;
  readonly dayCount: number;
  readonly status: CampaignStatus;
  readonly cash: Centimes;
  readonly reputation: number;
  readonly resignations: number;
  readonly majorNonConformities: number;
  readonly errorStreak: number;
  readonly history: readonly CampaignDayView[];
  readonly averageScore: number | null;
  readonly progressionBonus: number;
  readonly finalScore: number | null;
  /** Vrai pendant le rejeu libre d'une journée déjà réussie. */
  readonly replaying: boolean;
  readonly failure?: CampaignFailureView;
}

/* ========================================================================== */
/* Snapshot — tout ce que l'interface a le droit de lire                       */
/* ========================================================================== */

export interface Snapshot {
  readonly tick: Tick;
  /** Journée de la campagne, 1 à 5. */
  readonly day: number;
  /** Minutes écoulées depuis l'ouverture du cabinet. */
  readonly minutesOfDay: Minutes;
  readonly status: DayStatus;
  readonly speed: Speed;
  readonly seed: Seed;

  readonly patients: readonly PatientView[];
  readonly staff: readonly StaffView[];
  readonly rooms: readonly RoomView[];
  readonly equipment: readonly EquipmentView[];

  /** Ordre effectif de passage, du prochain servi au dernier. */
  readonly queue: readonly PatientId[];

  readonly activeEvents: readonly EventView[];
  readonly kpis: KpiView;
  readonly score: ScoreBreakdown;

  /** Journal horodaté des faits marquants (lu aussi par le contrôle surprise). */
  readonly log: readonly LogEntry[];

  /** Vue de campagne, absente d'une simulation de journée isolée. */
  readonly campaign?: CampaignView;
}

/* ========================================================================== */
/* Actions — tout ce que l'interface a le droit de demander                    */
/* ========================================================================== */

export type Action =
  /* Cycle de vie de la journée */
  | { readonly type: 'startDay' }
  | { readonly type: 'endDay' }
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'setSpeed'; readonly speed: Speed }
  /* Cycle de vie de la campagne (M9) */
  | { readonly type: 'nextDay' }
  | { readonly type: 'replayDay' }
  /* Gestion des patients */
  | {
      readonly type: 'assignPatient';
      readonly patientId: PatientId;
      readonly staffId: StaffId;
      readonly roomId?: RoomId;
    }
  | { readonly type: 'reprioritize'; readonly patientId: PatientId; readonly position: number }
  | { readonly type: 'reschedulePatient'; readonly patientId: PatientId }
  /* Gestion des ressources */
  | { readonly type: 'openRoom'; readonly roomId: RoomId }
  | { readonly type: 'closeRoom'; readonly roomId: RoomId }
  | { readonly type: 'repairEquipment'; readonly equipmentId: EquipmentId }
  /* Gestion de l'équipe */
  | { readonly type: 'callBackup'; readonly role: StaffRole };

/* ========================================================================== */
/* Configuration du score (données, pas code)                                 */
/* ========================================================================== */

export interface ScoreWeights {
  readonly acces: number;
  readonly qualite: number;
  readonly satisfaction: number;
  readonly viabilite: number;
  readonly bien_etre: number;
}

/** Seuil à partir duquel une pénalité de négligence s'applique. Voir PRD §6.3. */
export interface ScorePenalties {
  readonly negligence: { readonly threshold: number; readonly factor: number };
  readonly defaillance: { readonly threshold: number; readonly factor: number };
}

export interface ScoreConfig {
  readonly weights: ScoreWeights;
  readonly penalties: ScorePenalties;
  /** Paliers de normalisation par indicateur, ex. attente moyenne : [[min, note], ...]. */
  readonly thresholds: Readonly<Record<string, readonly (readonly [number, number])[]>>;
}

/* ========================================================================== */
/* Aides de typage                                                            */
/* ========================================================================== */

/** Contrat d'un moteur de simulation. L'implémentation vit dans `src/domain/`. */
export interface Simulation {
  /** État courant, immuable, prêt pour le rendu. */
  getSnapshot(): Snapshot;
  /** Applique une action du joueur et retourne le nouvel état. */
  dispatch(action: Action): Snapshot;
  /** Avance la simulation de `ticks` minutes simulées. */
  advance(ticks: number): Snapshot;
}
