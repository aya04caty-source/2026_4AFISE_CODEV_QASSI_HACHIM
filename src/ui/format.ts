import type {
  CampaignFailureKind,
  EquipmentKind,
  PatientMotive,
  ScorePillar,
  Speed,
  StaffRole,
  TitleId,
} from '@/domain/contracts'

export function formatClock(minutesOfDay: number): string {
  const total = 8 * 60 + minutesOfDay
  const hours = Math.floor(total / 60) % 24
  const minutes = total % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

export function formatEuros(centimes: number): string {
  const euros = Math.round(centimes / 100)
  return `${euros.toLocaleString('fr-FR')} €`
}

export function formatMinutes(minutes: number): string {
  return `${Math.round(minutes)} min`
}

/** 1 tick = 1 minute simulée ; la vitesse multiplie le nombre de ticks par seconde. */
export function ticksPerSecond(speed: Speed): number {
  return speed
}

export const PILLAR_LABELS: Readonly<Record<ScorePillar, string>> = {
  acces: 'Accès',
  qualite: 'Qualité',
  satisfaction: 'Satisfaction',
  viabilite: 'Viabilité',
  bien_etre: 'Bien-être',
}

export const PILLAR_ORDER: readonly ScorePillar[] = [
  'acces',
  'qualite',
  'satisfaction',
  'viabilite',
  'bien_etre',
]

export const TITLE_LABELS: Readonly<Record<TitleId, string>> = {
  chef_orchestre: "Chef d'orchestre",
  as_imprevu: "As de l'imprévu",
  champion_patients: 'Champion des patients',
  gardien_equipe: "Gardien de l'équipe",
  gestionnaire_prudent: 'Gestionnaire prudent',
  journee_noire: 'Journée noire',
}

/**
 * Titres nominaux collectionnables (PRD §8.2), dans l'ordre d'affichage de la campagne.
 * `journee_noire` est un titre d'échec : il n'entre pas dans les badges à collectionner.
 */
export const NOMINAL_TITLE_IDS: readonly Exclude<TitleId, 'journee_noire'>[] = [
  'chef_orchestre',
  'as_imprevu',
  'champion_patients',
  'gardien_equipe',
  'gestionnaire_prudent',
]

export const PHASE_LABELS: Readonly<Record<string, string>> = {
  arriving: 'arrive',
  reception: 'à l’accueil',
  waiting: 'en attente',
  consulting: 'en consultation',
  exam: 'en examen',
  billing: 'à la caisse',
  leaving: 'part',
  left: 'parti',
}

const MOTIVE_LABELS: Readonly<Record<string, string>> = {
  consultation: 'Consultation',
  suivi_chronique: 'Suivi chronique',
  vaccination: 'Vaccination',
  examen: 'Examen',
  urgence_legere: 'Urgence légère',
}

export function motiveLabel(motive: string): string {
  return MOTIVE_LABELS[motive] ?? motive
}

export const EQUIPMENT_LABELS: Readonly<Record<EquipmentKind, string>> = {
  ecg: 'ECG',
  echo: 'Échographe',
  analyseur_biologie: 'Analyseur biologique',
}

export const FAILURE_LABELS: Readonly<Record<CampaignFailureKind, string>> = {
  faillite: 'Faillite',
  effondrement_equipe: "Effondrement de l'équipe",
  scandale: 'Scandale',
  retrait_agrement: "Retrait d'agrément",
}

export const ROLE_LABELS: Readonly<Record<StaffRole, string>> = {
  medecin_generaliste: 'Médecin généraliste',
  specialiste: 'Spécialiste',
  infirmier: 'Infirmier',
  secretaire: 'Secrétaire',
  technicien: 'Technicien',
}

/**
 * Rôles autorisés par motif pour l'affectation manuelle.
 * Doit rester aligné sur `DAY_CONFIG.allowedRoles` (src/domain/systems/day.config.ts).
 */
export const ELIGIBLE_ROLES: Readonly<Record<PatientMotive, readonly StaffRole[]>> = {
  consultation: ['medecin_generaliste'],
  suivi_chronique: ['medecin_generaliste'],
  vaccination: ['infirmier', 'medecin_generaliste'],
  examen: ['technicien'],
  urgence_legere: ['medecin_generaliste'],
}
