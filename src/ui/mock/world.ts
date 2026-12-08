import type {
  Centimes,
  EquipmentView,
  Grade,
  KpiView,
  PatientMotive,
  Priority,
  RoomView,
  ScoreBreakdown,
  ScorePillar,
  Snapshot,
  StaffView,
  TitleId,
} from '@/domain/contracts'

/**
 * MODE MOCK — `src/ui/mock/`
 *
 * Permet à l'interface (QASSI) de se développer sans attendre le moteur (HACHIM).
 * Conforme au contrat `src/domain/contracts/`.
 * À supprimer au branchement du vrai moteur (M2, issue #13).
 */

export const DAY_LENGTH_MINUTES = 480
export const OPENING_HOUR = 8
export const WAITING_CAPACITY = 12

export interface MockTotals {
  seen: number
  abandoned: number
  waitSum: number
  consultCount: number
  errorCount: number
  revenue: Centimes
}

export interface MockWorld {
  snapshot: Snapshot
  /** Tick de fin de la phase courante, par identifiant de patient. */
  phaseEndsAt: Record<string, number>
  totals: MockTotals
}

export const ROOMS: readonly RoomView[] = [
  { id: 'accueil', kind: 'accueil', capacity: 1, open: true, occupantIds: [] },
  { id: 'salle-attente', kind: 'salle_attente', capacity: WAITING_CAPACITY, open: true, occupantIds: [] },
  { id: 'cabinet-1', kind: 'cabinet', capacity: 1, open: true, occupantIds: [] },
  { id: 'cabinet-2', kind: 'cabinet', capacity: 1, open: true, occupantIds: [] },
  { id: 'salle-examen', kind: 'salle_examen', capacity: 1, open: true, occupantIds: [] },
  { id: 'labo', kind: 'laboratoire', capacity: 1, open: true, occupantIds: [] },
  { id: 'caisse', kind: 'caisse', capacity: 1, open: true, occupantIds: [] },
]

export const STAFF: readonly StaffView[] = [
  {
    id: 'dr-1',
    name: 'Dr Martin',
    role: 'medecin_generaliste',
    available: true,
    fatigue: 0,
    speed: 70,
    shiftEndsAt: 480,
    roomId: 'cabinet-1',
  },
  {
    id: 'dr-2',
    name: 'Dr Benali',
    role: 'medecin_generaliste',
    available: true,
    fatigue: 0,
    speed: 55,
    shiftEndsAt: 480,
    roomId: 'cabinet-2',
  },
  {
    id: 'inf-1',
    name: 'Léa (IDE)',
    role: 'infirmier',
    available: true,
    fatigue: 0,
    speed: 80,
    shiftEndsAt: 480,
  },
  {
    id: 'sec-1',
    name: 'Sonia (accueil)',
    role: 'secretaire',
    available: true,
    fatigue: 0,
    speed: 90,
    shiftEndsAt: 480,
    roomId: 'accueil',
  },
  {
    id: 'tech-1',
    name: 'Yanis (technicien)',
    role: 'technicien',
    available: true,
    fatigue: 0,
    speed: 60,
    shiftEndsAt: 480,
    roomId: 'salle-examen',
  },
]

export const EQUIPMENT: readonly EquipmentView[] = [
  { id: 'ecg-1', kind: 'ecg', operational: true, roomId: 'salle-examen' },
  { id: 'echo-1', kind: 'echo', operational: true, roomId: 'salle-examen' },
]

export function durationOf(motive: PatientMotive): number {
  switch (motive) {
    case 'consultation':
      return 15
    case 'suivi_chronique':
      return 20
    case 'vaccination':
      return 10
    case 'examen':
      return 15
    case 'urgence_legere':
      return 20
  }
}

export function priorityOf(motive: PatientMotive): Priority {
  switch (motive) {
    case 'urgence_legere':
      return 2
    case 'consultation':
      return 3
    case 'suivi_chronique':
      return 3
    case 'examen':
      return 3
    case 'vaccination':
      return 4
  }
}

export function revenueOf(motive: PatientMotive): Centimes {
  switch (motive) {
    case 'consultation':
      return 2500
    case 'suivi_chronique':
      return 3000
    case 'vaccination':
      return 1500
    case 'examen':
      return 4000
    case 'urgence_legere':
      return 3500
  }
}

/** Taux d'arrivée par minute simulée : pic en début de matinée. */
export function arrivalProbability(minuteOfDay: number): number {
  if (minuteOfDay < 120) return 0.18
  if (minuteOfDay < 300) return 0.11
  if (minuteOfDay < 420) return 0.06
  return 0.03
}

const EMPTY_KPIS: KpiView = {
  patientsSeen: 0,
  patientsWaiting: 0,
  patientsAbandoned: 0,
  avgWaitMinutes: 0,
  avgConsultMinutes: 0,
  satisfaction: 100,
  errorRate: 0,
  cash: 0,
  dayResult: 0,
  staffFatigue: 0,
  occupancy: 0,
}

const weights: Record<ScorePillar, number> = {
  acces: 0.2,
  qualite: 0.25,
  satisfaction: 0.2,
  viabilite: 0.2,
  bien_etre: 0.15,
}

export function gradeOf(total: number): Grade {
  if (total >= 85) return 'A'
  if (total >= 70) return 'B'
  if (total >= 55) return 'C'
  if (total >= 40) return 'D'
  return 'E'
}

/**
 * Score simplifié du mock. La vraie implémentation (paliers configurables,
 * pénalités, titres) vit dans `src/domain/score/` (issue #8).
 */
export function computeMockScore(kpis: KpiView, totals: MockTotals): ScoreBreakdown {
  const abandonRate = totals.abandoned / Math.max(1, totals.seen + totals.abandoned)

  const acces = clamp(100 - kpis.avgWaitMinutes * 1.4 - abandonRate * 60)
  const qualite = clamp(100 - kpis.errorRate * 200)
  const satisfaction = clamp(kpis.satisfaction)
  const viabilite = clamp((kpis.cash / 30000) * 100)
  const bienEtre = clamp(100 - kpis.staffFatigue)

  const values: Record<ScorePillar, number> = {
    acces,
    qualite,
    satisfaction,
    viabilite,
    bien_etre: bienEtre,
  }

  const weighted =
    acces * weights.acces +
    qualite * weights.qualite +
    satisfaction * weights.satisfaction +
    viabilite * weights.viabilite +
    bienEtre * weights.bien_etre

  let penalty = 1
  for (const value of Object.values(values)) {
    if (value < 15) penalty = Math.min(penalty, 0.6)
    else if (value < 30) penalty = Math.min(penalty, 0.8)
  }

  const total = round1(weighted * penalty)

  const coordination = clamp(100 - kpis.occupancy * 40)
  const resilience = clamp(100 - kpis.avgWaitMinutes * 1.2)
  const prudence = viabilite

  const candidates: Array<[TitleId, number]> = [
    ['chef_orchestre', coordination],
    ['as_imprevu', resilience],
    ['champion_patients', (acces + satisfaction) / 2],
    ['gardien_equipe', bienEtre],
    ['gestionnaire_prudent', (viabilite + prudence) / 2],
  ]

  let title: TitleId = 'chef_orchestre'
  let best = -1
  for (const [candidate, value] of candidates) {
    if (value > best) {
      best = value
      title = candidate
    }
  }
  if (total < 40) {
    title = 'journee_noire'
  }

  return {
    pillars: {
      acces: { value: round1(acces), weight: weights.acces, kpis: { attenteMoyenne: kpis.avgWaitMinutes } },
      qualite: { value: round1(qualite), weight: weights.qualite, kpis: { tauxErreur: kpis.errorRate } },
      satisfaction: {
        value: round1(satisfaction),
        weight: weights.satisfaction,
        kpis: { satisfaction: kpis.satisfaction },
      },
      viabilite: { value: round1(viabilite), weight: weights.viabilite, kpis: { tresorerie: kpis.cash } },
      bien_etre: { value: round1(bienEtre), weight: weights.bien_etre, kpis: { fatigue: kpis.staffFatigue } },
    },
    weighted: round1(weighted),
    penalty,
    total,
    grade: gradeOf(total),
    title,
    metrics: {
      coordination: round1(coordination),
      resilience: round1(resilience),
      prudence: round1(prudence),
    },
  }
}

export function createMockWorld(seed: number): MockWorld {
  const snapshot: Snapshot = {
    tick: 0,
    day: 1,
    minutesOfDay: 0,
    status: 'running',
    speed: 1,
    seed,
    patients: [],
    staff: STAFF,
    rooms: ROOMS,
    equipment: EQUIPMENT,
    queue: [],
    activeEvents: [],
    kpis: EMPTY_KPIS,
    score: computeMockScore(EMPTY_KPIS, {
      seen: 0,
      abandoned: 0,
      waitSum: 0,
      consultCount: 0,
      errorCount: 0,
      revenue: 0,
    }),
    log: [],
  }

  return {
    snapshot,
    phaseEndsAt: {},
    totals: { seen: 0, abandoned: 0, waitSum: 0, consultCount: 0, errorCount: 0, revenue: 0 },
  }
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value))
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10
}
