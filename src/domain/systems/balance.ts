import type {
  Action,
  CampaignFailureKind,
  CampaignStatus,
  Centimes,
  Grade,
  Priority,
  RoomId,
  ScorePillar,
  Seed,
  StaffId,
  StaffRole,
  TitleId,
} from '@/domain/contracts'
import { hasOperationalEquipment } from '@/domain/entities/equipment'
import type { Patient } from '@/domain/entities/patient'
import { canAdmit, type Room } from '@/domain/entities/room'
import { canTakePatient, type Staff } from '@/domain/entities/staff'
import {
  advanceCampaign,
  applyCampaignAction,
  buildCampaignSnapshot,
  createCampaign,
  type CampaignState,
} from '@/domain/systems/campaign'
import { BALANCE_CONFIG, type BalanceConfig } from '@/domain/systems/balance.config'
import { CAMPAIGN_CONFIG, type CampaignConfig } from '@/domain/systems/campaign.config'
import { DAY_CONFIG, type DayConfig } from '@/domain/systems/day.config'

/**
 * Harnais d'équilibrage headless (M10, PRD §11.2–11.3).
 *
 * Trois stratégies déterministes pilotent une campagne complète sans interface :
 * - `passive` : ne fait rien, mesure le coût de l'inaction ;
 * - `active` : affecte les patients et repriorise les plus proches de l'abandon ;
 * - `prudente` : comme `active`, avec rotation de l'équipe, renforts et réparations.
 *
 * Toute la logique reste pure : le script `scripts/balance.ts` se contente de
 * sérialiser les résultats en CSV et d'écrire la synthèse.
 */

export const BALANCE_STRATEGIES = ['passive', 'active', 'prudent'] as const
export type BalanceStrategyId = (typeof BALANCE_STRATEGIES)[number]

export const STRATEGY_LABELS: Readonly<Record<BalanceStrategyId, string>> = {
  passive: 'Passive',
  active: 'Active',
  prudent: 'Prudente',
}

export interface BalanceOptions {
  readonly config?: CampaignConfig
  readonly dayConfig?: DayConfig
  readonly balanceConfig?: BalanceConfig
}

export interface BalanceDayResult {
  readonly day: number
  readonly ipc: number
  readonly grade: Grade
  readonly title: TitleId
  readonly coordination: number
  readonly resilience: number
  readonly prudence: number
  readonly pillars: Readonly<Record<ScorePillar, number>>
  readonly patientsSeen: number
  readonly patientsAbandoned: number
  readonly avgWaitMinutes: number
  readonly errorRate: number
  readonly satisfaction: number
  readonly staffFatigue: number
  readonly cash: Centimes
  readonly dayResult: Centimes
  readonly reputation: number
  readonly majorNonConformities: number
  readonly resignations: number
}

export interface BalanceCampaignResult {
  readonly seed: Seed
  readonly strategy: BalanceStrategyId
  readonly status: CampaignStatus
  readonly failure?: CampaignFailureKind
  readonly completed: boolean
  readonly daysPlayed: number
  readonly days: readonly BalanceDayResult[]
  readonly averageIpc: number | null
  readonly progressionBonus: number
  readonly finalScore: number | null
  readonly titles: readonly TitleId[]
  readonly uniqueTitles: readonly TitleId[]
  readonly actionsApplied: number
}

export interface BalanceStrategySummary {
  readonly strategy: BalanceStrategyId
  readonly campaigns: number
  readonly completed: number
  readonly failed: number
  readonly failureCounts: Readonly<Record<CampaignFailureKind, number>>
  readonly daysPlayed: number
  readonly averageIpc: number | null
  readonly averageFinalScore: number | null
  readonly averagePatientsSeen: number
  readonly averagePatientsAbandoned: number
  readonly averageWaitMinutes: number
  readonly averageErrorRate: number
  readonly averageSatisfaction: number
  readonly averageFatigue: number
  readonly averageCash: number
  readonly averageDayResult: number
  readonly averageMajorNonConformities: number
  readonly averageResignations: number
  readonly pillarAverages: Readonly<Record<ScorePillar, number>>
  readonly averageCoordination: number
  readonly averageResilience: number
  readonly averagePrudence: number
  readonly dailyTitleCounts: Readonly<Record<TitleId, number>>
  readonly averageIpcByDay: Readonly<Record<number, number | null>>
  readonly averageActions: number
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function average(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function roomOccupancy(rooms: readonly Room[]): Map<RoomId, number> {
  return new Map(rooms.map((room) => [room.id, room.occupantIds.length]))
}

function findRoom(
  state: CampaignState,
  member: Staff,
  patient: Patient,
  occupancy: ReadonlyMap<RoomId, number>,
  dayConfig: DayConfig,
): Room | undefined {
  const allowedKinds = dayConfig.roomKindsByRole[member.role] ?? []
  const available = state.dayState.rooms.filter((room) => {
    const planned = occupancy.get(room.id) ?? 0
    return (
      allowedKinds.includes(room.kind) &&
      room.open &&
      planned < room.capacity &&
      canAdmit(room)
    )
  })

  if (patient.requiresEquipment !== undefined) {
    const equipment = dayConfig.equipment.find(
      (item) => item.kind === patient.requiresEquipment && item.roomId !== undefined,
    )
    const preferred = available.find((room) => room.id === equipment?.roomId)
    if (preferred !== undefined) return preferred
  }
  return available[0]
}

function findStaff(
  state: CampaignState,
  patient: Patient,
  strategy: BalanceStrategyId,
  usedStaff: ReadonlySet<StaffId>,
  balanceConfig: BalanceConfig,
  dayConfig: DayConfig,
): Staff | undefined {
  const allowedRoles = dayConfig.allowedRoles[patient.motive]
  const candidates = state.dayState.staff.filter(
    (member) =>
      member.available &&
      canTakePatient(member) &&
      !usedStaff.has(member.id) &&
      allowedRoles.includes(member.role) &&
      (strategy !== 'prudent' ||
        member.fatigue < balanceConfig.prudent.maxStaffFatigue),
  )
  if (candidates.length === 0) return undefined

  const sorted = [...candidates].sort((left, right) => {
    const roleLeft = allowedRoles.indexOf(left.role)
    const roleRight = allowedRoles.indexOf(right.role)
    if (roleLeft !== roleRight) return roleLeft - roleRight
    if (strategy === 'prudent' && left.fatigue !== right.fatigue) {
      return left.fatigue - right.fatigue
    }
    if (left.speed !== right.speed) return right.speed - left.speed
    if (left.competence !== right.competence) return right.competence - left.competence
    return left.id.localeCompare(right.id)
  })
  return sorted[0]
}

function effectivePriority(patient: Patient, threshold: number): Priority {
  return patient.patience <= threshold && patient.priority > 1 ? 1 : patient.priority
}

function compareWaiting(
  left: Patient,
  right: Patient,
  threshold: number,
): number {
  const priorityLeft = effectivePriority(left, threshold)
  const priorityRight = effectivePriority(right, threshold)
  if (priorityLeft !== priorityRight) return priorityLeft - priorityRight
  if (left.waitedMinutes !== right.waitedMinutes) {
    return right.waitedMinutes - left.waitedMinutes
  }
  return left.id.localeCompare(right.id)
}

function planAssignments(
  state: CampaignState,
  strategy: BalanceStrategyId,
  balanceConfig: BalanceConfig,
  dayConfig: DayConfig,
): { readonly actions: readonly Action[]; readonly assignments: number } {
  const threshold =
    strategy === 'prudent'
      ? balanceConfig.prudent.rescuePatienceThreshold
      : balanceConfig.active.rescuePatienceThreshold
  const waiting = state.dayState.queue.entries
    .map((entry) => entry.patient)
    .sort((left, right) => compareWaiting(left, right, threshold))

  const actions: Action[] = []
  const usedStaff = new Set<StaffId>()
  const occupancy = roomOccupancy(state.dayState.rooms)

  for (const patient of waiting) {
    const effective = effectivePriority(patient, threshold)
    if (effective === 1 && patient.priority > 1) {
      actions.push({ type: 'reprioritize', patientId: patient.id, position: 1 })
    }
    if (
      patient.requiresEquipment !== undefined &&
      !hasOperationalEquipment(state.dayState.equipment, patient.requiresEquipment)
    ) {
      continue
    }
    const member = findStaff(
      state,
      patient,
      strategy,
      usedStaff,
      balanceConfig,
      dayConfig,
    )
    if (member === undefined) continue
    const room = findRoom(state, member, patient, occupancy, dayConfig)
    if (room === undefined) continue

    usedStaff.add(member.id)
    occupancy.set(room.id, (occupancy.get(room.id) ?? 0) + 1)
    actions.push({
      type: 'assignPatient',
      patientId: patient.id,
      staffId: member.id,
      roomId: room.id,
    })
  }

  return { actions, assignments: usedStaff.size }
}

function chooseBackupRole(waiting: readonly Patient[]): StaffRole {
  if (waiting.some((patient) => patient.motive === 'examen')) return 'technicien'
  if (
    waiting.some(
      (patient) =>
        patient.motive === 'consultation' ||
        patient.motive === 'suivi_chronique' ||
        patient.motive === 'urgence_legere',
    )
  ) {
    return 'medecin_generaliste'
  }
  return 'infirmier'
}

function hasBackup(state: CampaignState, dayConfig: DayConfig): boolean {
  const baseIds = new Set(dayConfig.staff.map((member) => member.id))
  return state.dayState.staff.some((member) => !baseIds.has(member.id))
}

function planPrudentSupport(
  state: CampaignState,
  balanceConfig: BalanceConfig,
  dayConfig: DayConfig,
): Action[] {
  const actions: Action[] = []
  const stateConfig = state.dayState

  if (stateConfig.kpiTotals.cash >= balanceConfig.prudent.repairMinCash) {
    for (const item of stateConfig.equipment) {
      if (item.operational) continue
      const nextRepair = stateConfig.tick + dayConfig.repairDelayMinutes
      if (
        item.repairEndsAtTick !== undefined &&
        item.repairEndsAtTick <= nextRepair
      ) {
        continue
      }
      actions.push({ type: 'repairEquipment', equipmentId: item.id })
    }
  }

  const waiting = stateConfig.queue.entries.map((entry) => entry.patient)
  if (
    !hasBackup(state, dayConfig) &&
    waiting.length >= balanceConfig.prudent.backupQueueThreshold &&
    stateConfig.kpiTotals.cash >= balanceConfig.prudent.backupMinCash
  ) {
    actions.push({ type: 'callBackup', role: chooseBackupRole(waiting) })
  }

  return actions
}

/** Actions décidées par une stratégie avant le pas de simulation suivant. */
export function planStrategyActions(
  strategy: BalanceStrategyId,
  state: CampaignState,
  balanceConfig: BalanceConfig = BALANCE_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): readonly Action[] {
  if (strategy === 'passive') return []
  const assignments = planAssignments(state, strategy, balanceConfig, dayConfig)
  if (strategy === 'active') return assignments.actions
  return [
    ...planPrudentSupport(state, balanceConfig, dayConfig),
    ...assignments.actions,
  ]
}

function snapshotDay(state: CampaignState): BalanceDayResult {
  const snapshot = buildCampaignSnapshot(state)
  return {
    day: state.dayState.day,
    ipc: snapshot.score.total,
    grade: snapshot.score.grade,
    title: snapshot.score.title,
    coordination: snapshot.score.metrics.coordination,
    resilience: snapshot.score.metrics.resilience,
    prudence: snapshot.score.metrics.prudence,
    pillars: {
      acces: snapshot.score.pillars.acces.value,
      qualite: snapshot.score.pillars.qualite.value,
      satisfaction: snapshot.score.pillars.satisfaction.value,
      viabilite: snapshot.score.pillars.viabilite.value,
      bien_etre: snapshot.score.pillars.bien_etre.value,
    },
    patientsSeen: snapshot.kpis.patientsSeen,
    patientsAbandoned: snapshot.kpis.patientsAbandoned,
    avgWaitMinutes: snapshot.kpis.avgWaitMinutes,
    errorRate: snapshot.kpis.errorRate,
    satisfaction: snapshot.kpis.satisfaction,
    staffFatigue: snapshot.kpis.staffFatigue,
    cash: snapshot.kpis.cash,
    dayResult: snapshot.kpis.dayResult,
    reputation: snapshot.campaign?.reputation ?? state.dayState.reputation,
    majorNonConformities: snapshot.campaign?.majorNonConformities ?? 0,
    resignations: snapshot.campaign?.resignations ?? 0,
  }
}

/** Joue une campagne complète avec une stratégie et une graine données. */
export function runBalanceCampaign(
  seed: Seed,
  strategy: BalanceStrategyId,
  options: BalanceOptions = {},
): BalanceCampaignResult {
  const config = options.config ?? CAMPAIGN_CONFIG
  const dayConfig = options.dayConfig ?? DAY_CONFIG
  const balanceConfig = options.balanceConfig ?? BALANCE_CONFIG
  let state = createCampaign(seed, { config, dayConfig })
  const days: BalanceDayResult[] = []
  let actionsApplied = 0

  while (state.status === 'in_progress') {
    if (state.dayState.status === 'briefing') {
      state = applyCampaignAction(state, { type: 'startDay' }, config, dayConfig)
      continue
    }

    if (state.dayState.status === 'running') {
      const actions = planStrategyActions(
        strategy,
        state,
        balanceConfig,
        dayConfig,
      )
      let failedDuringActions = false
      for (const action of actions) {
        state = applyCampaignAction(state, action, config, dayConfig)
        actionsApplied += 1
        if (state.status === 'failed') {
          failedDuringActions = true
          break
        }
      }
      if (failedDuringActions) {
        days.push(snapshotDay(state))
        break
      }

      if (state.dayState.status === 'running') {
        state = advanceCampaign(state, 1, config, dayConfig)
      }
      if (state.status === 'failed' || state.dayState.status === 'ended') {
        days.push(snapshotDay(state))
        if (state.status !== 'in_progress') break
      }
      continue
    }

    if (state.dayState.status === 'ended') {
      state = applyCampaignAction(state, { type: 'nextDay' }, config, dayConfig)
    }
  }

  const snapshot = buildCampaignSnapshot(state)
  const campaign = snapshot.campaign
  const titles = days.map((item) => item.title)
  return {
    seed,
    strategy,
    status: state.status,
    ...(state.failure === undefined ? {} : { failure: state.failure.kind }),
    completed: state.status === 'completed',
    daysPlayed: days.length,
    days,
    averageIpc: campaign?.averageScore ?? null,
    progressionBonus: campaign?.progressionBonus ?? 0,
    finalScore: campaign?.finalScore ?? null,
    titles,
    uniqueTitles: [...new Set(titles)],
    actionsApplied,
  }
}

export function seedsForBalance(
  count: number = BALANCE_CONFIG.defaultSeedCount,
  baseSeed: number = BALANCE_CONFIG.baseSeed,
  stride: number = BALANCE_CONFIG.seedStride,
): readonly Seed[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`Nombre de graines invalide : ${count}`)
  }
  return Array.from(
    { length: count },
    (_, index) => (baseSeed + index * stride) >>> 0,
  )
}

export function runBalanceCampaigns(
  seeds: readonly Seed[],
  strategies: readonly BalanceStrategyId[] = BALANCE_STRATEGIES,
  options: BalanceOptions = {},
): readonly BalanceCampaignResult[] {
  const results: BalanceCampaignResult[] = []
  for (const strategy of strategies) {
    for (const seed of seeds) {
      results.push(runBalanceCampaign(seed, strategy, options))
    }
  }
  return results
}

function emptyTitleCounts(): Record<TitleId, number> {
  return {
    chef_orchestre: 0,
    as_imprevu: 0,
    champion_patients: 0,
    gardien_equipe: 0,
    gestionnaire_prudent: 0,
    journee_noire: 0,
  }
}

function emptyFailureCounts(): Record<CampaignFailureKind, number> {
  return {
    faillite: 0,
    effondrement_equipe: 0,
    scandale: 0,
    retrait_agrement: 0,
  }
}

function averagePillars(days: readonly BalanceDayResult[]): Record<ScorePillar, number> {
  const keys: readonly ScorePillar[] = [
    'acces',
    'qualite',
    'satisfaction',
    'viabilite',
    'bien_etre',
  ]
  const result = {} as Record<ScorePillar, number>
  for (const key of keys) {
    result[key] = round1(average(days.map((day) => day.pillars[key])))
  }
  return result
}

export function summarizeBalance(
  results: readonly BalanceCampaignResult[],
  dayCount: number = CAMPAIGN_CONFIG.dayCount,
): readonly BalanceStrategySummary[] {
  return BALANCE_STRATEGIES.map((strategy) => {
    const campaigns = results.filter((result) => result.strategy === strategy)
    const days = campaigns.flatMap((campaign) => campaign.days)
    const failureCounts = emptyFailureCounts()
    for (const campaign of campaigns) {
      if (campaign.failure !== undefined) failureCounts[campaign.failure] += 1
    }
    const dailyTitleCounts = emptyTitleCounts()
    for (const day of days) dailyTitleCounts[day.title] += 1
    const completed = campaigns.filter((campaign) => campaign.completed)
    const averageIpcByDay: Record<number, number | null> = {}
    for (let day = 1; day <= dayCount; day += 1) {
      const dayResults = days.filter((item) => item.day === day)
      averageIpcByDay[day] =
        dayResults.length === 0
          ? null
          : round1(average(dayResults.map((item) => item.ipc)))
    }

    return {
      strategy,
      campaigns: campaigns.length,
      completed: completed.length,
      failed: campaigns.length - completed.length,
      failureCounts,
      daysPlayed: days.length,
      averageIpc:
        days.length === 0 ? null : round1(average(days.map((day) => day.ipc))),
      averageFinalScore:
        completed.length === 0
          ? null
          : round1(
              average(
                completed
                  .map((campaign) => campaign.finalScore)
                  .filter((score): score is number => score !== null),
              ),
            ),
      averagePatientsSeen: round1(average(days.map((day) => day.patientsSeen))),
      averagePatientsAbandoned: round1(
        average(days.map((day) => day.patientsAbandoned)),
      ),
      averageWaitMinutes: round1(average(days.map((day) => day.avgWaitMinutes))),
      averageErrorRate: round2(average(days.map((day) => day.errorRate))),
      averageSatisfaction: round1(average(days.map((day) => day.satisfaction))),
      averageFatigue: round1(average(days.map((day) => day.staffFatigue))),
      averageCash: Math.round(average(days.map((day) => day.cash))),
      averageDayResult: Math.round(average(days.map((day) => day.dayResult))),
      averageMajorNonConformities: round1(
        average(days.map((day) => day.majorNonConformities)),
      ),
      averageResignations: round1(average(days.map((day) => day.resignations))),
      pillarAverages: averagePillars(days),
      averageCoordination: round1(average(days.map((day) => day.coordination))),
      averageResilience: round1(average(days.map((day) => day.resilience))),
      averagePrudence: round1(average(days.map((day) => day.prudence))),
      dailyTitleCounts,
      averageIpcByDay,
      averageActions: round1(average(campaigns.map((campaign) => campaign.actionsApplied))),
    }
  })
}

/** Stratégies qui obtiennent la meilleure moyenne sur chaque pilier. */
export function pillarLeaders(
  summaries: readonly BalanceStrategySummary[],
): Readonly<Record<ScorePillar, readonly BalanceStrategyId[]>> {
  const keys: readonly ScorePillar[] = [
    'acces',
    'qualite',
    'satisfaction',
    'viabilite',
    'bien_etre',
  ]
  const leaders = {} as Record<ScorePillar, readonly BalanceStrategyId[]>
  for (const key of keys) {
    const best = Math.max(
      ...summaries.map((summary) => summary.pillarAverages[key]),
    )
    leaders[key] = summaries
      .filter((summary) => summary.pillarAverages[key] === best)
      .map((summary) => summary.strategy)
  }
  return leaders
}

/** Stratégies qui obtiennent la meilleure moyenne d'IPC sur chaque journée. */
export function dayLeaders(
  summaries: readonly BalanceStrategySummary[],
  dayCount: number = CAMPAIGN_CONFIG.dayCount,
): Readonly<Record<number, readonly BalanceStrategyId[]>> {
  const leaders: Record<number, readonly BalanceStrategyId[]> = {}
  for (let day = 1; day <= dayCount; day += 1) {
    const scores = summaries.map(
      (summary) => summary.averageIpcByDay[day] ?? Number.NEGATIVE_INFINITY,
    )
    const best = Math.max(...scores)
    leaders[day] = summaries
      .filter((summary) => (summary.averageIpcByDay[day] ?? Number.NEGATIVE_INFINITY) === best)
      .map((summary) => summary.strategy)
  }
  return leaders
}

/**
 * Stratégies en tête (seules ou à égalité) sur *toutes* les journées.
 * PRD §11.3 : aucune stratégie unique ne doit atteindre le meilleur IPC partout.
 */
export function strategiesLeadingEveryDay(
  summaries: readonly BalanceStrategySummary[],
  dayCount: number = CAMPAIGN_CONFIG.dayCount,
): readonly BalanceStrategyId[] {
  const days = dayLeaders(summaries, dayCount)
  return summaries
    .map((summary) => summary.strategy)
    .filter((strategy) =>
      Array.from({ length: dayCount }, (_, index) => index + 1).every((day) =>
        (days[day] ?? []).includes(strategy),
      ),
    )
}

/** Vérifie qu'une stratégie ne domine pas toutes les autres sur tous les piliers. */
export function dominantStrategies(
  summaries: readonly BalanceStrategySummary[],
): readonly BalanceStrategyId[] {
  return summaries
    .filter((candidate) =>
      summaries.every(
        (other) =>
          candidate.strategy === other.strategy ||
          (Object.keys(candidate.pillarAverages) as ScorePillar[]).every(
            (key) =>
              candidate.pillarAverages[key] >= other.pillarAverages[key],
          ),
      ),
    )
    .map((summary) => summary.strategy)
}

/** La stratégie passive est clairement perdante si elle reste loin derrière. */
export function passiveClearlyLosing(
  summaries: readonly BalanceStrategySummary[],
  minimumGap: number = 10,
): boolean {
  const passive = summaries.find((summary) => summary.strategy === 'passive')
  const passiveIpc = passive?.averageIpc ?? null
  if (passiveIpc === null) return false
  const others = summaries.filter((summary) => summary.strategy !== 'passive')
  return others.every(
    (summary) =>
      summary.averageIpc !== null && summary.averageIpc - passiveIpc >= minimumGap,
  )
}
