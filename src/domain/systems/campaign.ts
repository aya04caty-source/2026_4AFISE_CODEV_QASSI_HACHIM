import type {
  Action,
  CampaignDayView,
  CampaignFailureView,
  CampaignStatus,
  CampaignView,
  Centimes,
  Seed,
  Snapshot,
  Simulation,
  StaffId,
} from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import {
  advanceDay,
  applyDayAction,
  createDay,
  type DayCarryOver,
  type DayState,
} from '@/domain/systems/day'
import { CAMPAIGN_CONFIG, type CampaignConfig } from '@/domain/systems/campaign.config'
import { DAY_CONFIG, type DayConfig } from '@/domain/systems/day.config'
import { buildSnapshot } from '@/domain/systems/day-snapshot'

/**
 * Campagne de cinq journées liées (M9, PRD §3 et §6.4–6.6, domain-model §5.5).
 *
 * La campagne enveloppe l'état de la journée courante sans dupliquer ses
 * règles : elle transmet entre deux journées la trésorerie, la réputation, la
 * fatigue de l'équipe et l'état des équipements, puis évalue les quatre états
 * d'échec du PRD. Toute la logique reste pure et déterministe.
 *
 * Rejeu : chaque journée peut être rejouée (`replayDay`). Un échec restaure le
 * point de départ de la journée ; une journée déjà réussie peut être rejouée
 * librement, mais seul le résultat de sa première réussite entre dans
 * l'historique et la note finale (PRD §3).
 */

/** Point de reprise d'une journée, capturé à son briefing initial. */
export interface CampaignCheckpoint {
  readonly dayState: DayState
  readonly history: readonly CampaignDayView[]
  readonly resignedStaffIds: readonly StaffId[]
  readonly majorNonConformities: number
  readonly errorStreak: number
  readonly status: CampaignStatus
}

export interface CampaignState {
  readonly seed: Seed
  /** Tentative en cours ou dernière tentative terminée de la journée courante. */
  readonly dayState: DayState
  /** Point de reprise de la journée courante pour `replayDay`. */
  readonly checkpoint: CampaignCheckpoint
  /** Progression verrouillée de la campagne (premières réussites uniquement). */
  readonly status: CampaignStatus
  readonly history: readonly CampaignDayView[]
  readonly resignedStaffIds: readonly StaffId[]
  readonly majorNonConformities: number
  readonly errorStreak: number
  readonly failure?: CampaignFailureView
  /** État de fin de la première réussite, conservé pendant un rejeu libre. */
  readonly lockedDayState?: DayState
  /** Vrai pendant le rejeu libre d'une journée déjà réussie. */
  readonly replaying: boolean
}

export interface CampaignOptions {
  readonly startDay?: number
  readonly config?: CampaignConfig
  readonly dayConfig?: DayConfig
}

export interface CampaignFailureInput {
  readonly cash: Centimes
  readonly resignations: number
  readonly errorStreak: number
  readonly majorNonConformities: number
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function assertProgress(config: CampaignConfig, dayState: DayState): void {
  if (!Number.isInteger(dayState.tick) || dayState.tick < 0) {
    throw new InvariantError(`Tick de journée invalide pour la campagne : ${dayState.tick}`)
  }
  if (dayState.day < 1 || dayState.day > config.dayCount) {
    throw new InvariantError(
      `Journée ${dayState.day} hors de la campagne 1..${config.dayCount}.`,
    )
  }
}

function isCurrentDayRecorded(state: CampaignState): boolean {
  return state.history.some((record) => record.day === state.dayState.day)
}

/**
 * Non-conformités majeures de la campagne : celles des journées clôturées,
 * plus celles de la tentative en cours tant qu'elle n'est pas comptabilisée.
 */
function totalMajorNonConformities(state: CampaignState): number {
  const accounted =
    state.replaying ||
    state.history.some((record) => record.day === state.dayState.day) ||
    (state.status === 'failed' && state.dayState.status === 'ended')
  return state.majorNonConformities + (accounted ? 0 : state.dayState.majorNonConformities)
}

/** Graine de flux propre à une journée, dérivée de la graine de campagne. */
export function deriveDayStreamSeed(
  seed: Seed,
  day: number,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): Seed {
  return (seed + (day - 1) * config.daySeedStride) >>> 0
}

/** Évalue les quatre états d'échec du PRD §6.4, dans leur ordre de priorité. */
export function detectCampaignFailure(
  input: CampaignFailureInput,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): CampaignFailureView | undefined {
  const failure = (kind: CampaignFailureView['kind']): CampaignFailureView => ({
    kind,
    explanation: config.failureMessages[kind],
  })

  if (input.cash < config.bankruptcyThreshold) return failure('faillite')
  if (input.resignations >= config.teamCollapse.resignationsToFail) {
    return failure('effondrement_equipe')
  }
  if (input.errorStreak >= config.scandal.consecutiveDays) return failure('scandale')
  if (input.majorNonConformities >= config.agreementWithdrawal.majorNonConformitiesToFail) {
    return failure('retrait_agrement')
  }
  return undefined
}

/**
 * Bonus de progression : de 0 à `maxBonus` selon l'amélioration entre le
 * premier et le dernier IPC enregistrés. Une dégradation donne 0.
 */
export function computeProgressionBonus(
  firstIpc: number,
  lastIpc: number,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): number {
  if (config.progressionBonus.improvementForMaxBonus <= 0) {
    throw new InvariantError('Le gain de référence du bonus doit être strictement positif.')
  }
  const improvement = Math.max(0, lastIpc - firstIpc)
  const ratio = clamp(improvement / config.progressionBonus.improvementForMaxBonus, 0, 1)
  return round1(ratio * config.progressionBonus.maxBonus)
}

function makeDayState(
  seed: Seed,
  day: number,
  config: CampaignConfig,
  dayConfig: DayConfig,
  carry?: DayCarryOver,
): DayState {
  return createDay(seed, {
    day,
    config: dayConfig,
    streamSeed: deriveDayStreamSeed(seed, day, config),
    ...(carry === undefined ? {} : { carry }),
  })
}

function checkpointOf(state: {
  readonly dayState: DayState
  readonly history: readonly CampaignDayView[]
  readonly resignedStaffIds: readonly StaffId[]
  readonly majorNonConformities: number
  readonly errorStreak: number
  readonly status: CampaignStatus
}): CampaignCheckpoint {
  return {
    dayState: state.dayState,
    history: state.history,
    resignedStaffIds: state.resignedStaffIds,
    majorNonConformities: state.majorNonConformities,
    errorStreak: state.errorStreak,
    status: state.status,
  }
}

/** Crée une campagne en briefing sur la première journée (ou la journée demandée). */
export function createCampaign(
  seed: Seed,
  options: CampaignOptions = {},
): CampaignState {
  const config = options.config ?? CAMPAIGN_CONFIG
  const dayConfig = options.dayConfig ?? DAY_CONFIG
  const startDay = options.startDay ?? 1
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > config.dayCount) {
    throw new RangeError(
      `Journée de départ invalide : ${startDay} (attendu 1..${config.dayCount})`,
    )
  }

  const dayState = makeDayState(seed, startDay, config, dayConfig)
  const base = {
    dayState,
    history: [] as readonly CampaignDayView[],
    resignedStaffIds: [] as readonly StaffId[],
    majorNonConformities: 0,
    errorStreak: 0,
    status: 'in_progress' as const,
  }

  return {
    seed,
    ...base,
    checkpoint: checkpointOf(base),
    replaying: false,
  }
}

/**
 * Enregistre la première réussite de la journée, met à jour les compteurs de
 * campagne et détermine l'échec ou la fin de campagne. Un échec n'entre pas
 * dans l'historique : il reste rejouable depuis le point de départ du jour.
 */
export function finalizeCampaignDay(
  state: CampaignState,
  config: CampaignConfig = CAMPAIGN_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): CampaignState {
  if (state.dayState.status !== 'ended') {
    throw new InvariantError(
      "La journée doit être terminée avant d'être enregistrée dans la campagne.",
    )
  }
  if (state.replaying || state.status !== 'in_progress' || isCurrentDayRecorded(state)) {
    return state
  }

  assertProgress(config, state.dayState)
  const snapshot = buildSnapshot(state.dayState)
  const record: CampaignDayView = {
    day: state.dayState.day,
    ipc: snapshot.score.total,
    grade: snapshot.score.grade,
    title: snapshot.score.title,
    cash: snapshot.kpis.cash,
    reputation: state.dayState.reputation,
    errorRate: snapshot.kpis.errorRate,
    patientsSeen: snapshot.kpis.patientsSeen,
    patientsAbandoned: snapshot.kpis.patientsAbandoned,
  }

  const errorStreak =
    snapshot.kpis.errorRate > config.scandal.errorRateThreshold ? state.errorStreak + 1 : 0
  const majorNonConformities = state.majorNonConformities + state.dayState.majorNonConformities

  const baseStaffIds = new Set(dayConfig.staff.map((member) => member.id))
  const newlyResigned = state.dayState.staff
    .filter(
      (member) =>
        baseStaffIds.has(member.id) &&
        member.fatigue >= config.teamCollapse.fatigueThreshold &&
        !state.resignedStaffIds.includes(member.id),
    )
    .map((member) => member.id)
  const resignedStaffIds = [...state.resignedStaffIds, ...newlyResigned]

  const failure = detectCampaignFailure(
    {
      cash: snapshot.kpis.cash,
      resignations: resignedStaffIds.length,
      errorStreak,
      majorNonConformities,
    },
    config,
  )

  if (failure !== undefined) {
    return {
      seed: state.seed,
      dayState: state.dayState,
      checkpoint: state.checkpoint,
      status: 'failed',
      history: state.history,
      resignedStaffIds,
      majorNonConformities,
      errorStreak,
      failure,
      replaying: false,
    }
  }

  const status: CampaignStatus =
    state.dayState.day >= config.dayCount ? 'completed' : 'in_progress'

  return {
    seed: state.seed,
    dayState: state.dayState,
    checkpoint: state.checkpoint,
    status,
    history: [...state.history, record],
    resignedStaffIds,
    majorNonConformities,
    errorStreak,
    replaying: false,
  }
}

/**
 * Vérifie les échecs observables immédiatement en cours de journée :
 * trésorerie sous le seuil de faillite et troisième non-conformité majeure.
 */
function checkLiveFailure(state: CampaignState, config: CampaignConfig): CampaignState {
  if (state.status !== 'in_progress' || state.replaying) return state
  const failure = detectCampaignFailure(
    {
      cash: state.dayState.kpiTotals.cash,
      resignations: state.resignedStaffIds.length,
      errorStreak: state.errorStreak,
      majorNonConformities: totalMajorNonConformities(state),
    },
    config,
  )
  if (failure === undefined) return state
  return {
    seed: state.seed,
    dayState: state.dayState,
    checkpoint: state.checkpoint,
    status: 'failed',
    history: state.history,
    resignedStaffIds: state.resignedStaffIds,
    majorNonConformities: state.majorNonConformities,
    errorStreak: state.errorStreak,
    failure,
    replaying: false,
  }
}

function afterDayOperation(
  state: CampaignState,
  config: CampaignConfig,
  dayConfig: DayConfig,
): CampaignState {
  if (state.replaying) return state
  if (state.status !== 'in_progress') return state
  if (state.dayState.status === 'ended') {
    const finalized = finalizeCampaignDay(state, config, dayConfig)
    if (finalized.status !== 'in_progress') return finalized
    return checkLiveFailure(finalized, config)
  }
  return checkLiveFailure(state, config)
}

/**
 * Prépare la transmission d'état vers la journée suivante. Pendant un rejeu
 * libre, c'est l'état de la première réussite qui fait foi, pas la tentative.
 */
export function buildDayCarryOver(
  state: CampaignState,
  config: CampaignConfig = CAMPAIGN_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): DayCarryOver {
  const source = state.lockedDayState ?? state.dayState
  assertProgress(config, source)
  const baseStaffIds = new Set(dayConfig.staff.map((member) => member.id))
  const staffFatigue: Record<StaffId, number> = {}
  for (const member of source.staff) {
    if (baseStaffIds.has(member.id) && !state.resignedStaffIds.includes(member.id)) {
      staffFatigue[member.id] = member.fatigue
    }
  }

  const equipment = source.equipment.map((item) => {
    if (item.operational) return { id: item.id, operational: true }
    const remaining =
      item.repairEndsAtTick !== undefined
        ? item.repairEndsAtTick - source.tick
        : config.carryOver.brokenRepairMinutes
    return {
      id: item.id,
      operational: false,
      repairEndsAtTick: Math.max(1, remaining),
    }
  })

  return {
    cash: source.kpiTotals.cash,
    reputation: source.reputation,
    staffFatigue,
    absentStaffIds: state.resignedStaffIds,
    equipment,
  }
}

/** Passe à la journée suivante en transmettant l'état persistant. */
export function nextCampaignDay(
  state: CampaignState,
  config: CampaignConfig = CAMPAIGN_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): CampaignState {
  if (state.status !== 'in_progress') {
    throw new InvariantError('La campagne est terminée : aucune journée suivante.')
  }
  if (state.dayState.status !== 'ended') {
    throw new InvariantError(
      "La journée suivante n'est accessible qu'après la fin de la journée en cours.",
    )
  }

  const finalized = state.replaying ? state : finalizeCampaignDay(state, config, dayConfig)
  if (finalized.status !== 'in_progress') {
    throw new InvariantError('La campagne est terminée : aucune journée suivante.')
  }
  const finishedDayState = finalized.lockedDayState ?? finalized.dayState
  if (finishedDayState.status !== 'ended') {
    throw new InvariantError(
      "La journée suivante exige une première réussite de la journée en cours.",
    )
  }
  if (finishedDayState.day >= config.dayCount) {
    throw new InvariantError('La campagne est déjà à sa dernière journée.')
  }

  const nextDay = finishedDayState.day + 1
  const dayState = makeDayState(
    finalized.seed,
    nextDay,
    config,
    dayConfig,
    buildDayCarryOver(finalized, config, dayConfig),
  )
  const progression = {
    history: finalized.history,
    resignedStaffIds: finalized.resignedStaffIds,
    majorNonConformities: finalized.majorNonConformities,
    errorStreak: finalized.errorStreak,
    status: finalized.status,
  }

  return {
    seed: finalized.seed,
    dayState,
    checkpoint: checkpointOf({ dayState, ...progression }),
    ...progression,
    replaying: false,
  }
}

/**
 * Rejoue la journée courante depuis son point de départ.
 *
 * - Après un échec ou en cours de tentative : restaure la progression d'avant
 *   la journée, l'échec est effacé.
 * - Après une première réussite : lance un rejeu libre ; le résultat verrouillé
 *   de la première réussite reste celui qui compte pour la campagne.
 */
export function replayCampaignDay(
  state: CampaignState,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): CampaignState {
  assertProgress(config, state.dayState)

  if (state.status === 'failed') {
    const { checkpoint } = state
    return {
      seed: state.seed,
      dayState: checkpoint.dayState,
      checkpoint,
      status: checkpoint.status,
      history: checkpoint.history,
      resignedStaffIds: checkpoint.resignedStaffIds,
      majorNonConformities: checkpoint.majorNonConformities,
      errorStreak: checkpoint.errorStreak,
      replaying: false,
    }
  }

  const alreadySucceeded = state.replaying || isCurrentDayRecorded(state)
  if (alreadySucceeded) {
    return {
      seed: state.seed,
      dayState: state.checkpoint.dayState,
      checkpoint: state.checkpoint,
      status: state.status,
      history: state.history,
      resignedStaffIds: state.resignedStaffIds,
      majorNonConformities: state.majorNonConformities,
      errorStreak: state.errorStreak,
      lockedDayState: state.lockedDayState ?? state.dayState,
      replaying: true,
    }
  }

  return {
    seed: state.seed,
    dayState: state.checkpoint.dayState,
    checkpoint: state.checkpoint,
    status: state.status,
    history: state.history,
    resignedStaffIds: state.resignedStaffIds,
    majorNonConformities: state.majorNonConformities,
    errorStreak: state.errorStreak,
    replaying: false,
  }
}

function canActOnDay(state: CampaignState): boolean {
  if (state.status === 'failed') return false
  if (state.status === 'completed' && !state.replaying) return false
  return true
}

/** Applique une action à la campagne (y compris `nextDay` et `replayDay`). */
export function applyCampaignAction(
  state: CampaignState,
  action: Action,
  config: CampaignConfig = CAMPAIGN_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): CampaignState {
  if (action.type === 'nextDay') {
    return nextCampaignDay(state, config, dayConfig)
  }
  if (action.type === 'replayDay') {
    return replayCampaignDay(state, config)
  }
  if (!canActOnDay(state)) {
    throw new InvariantError(
      `Campagne terminée (${state.status}) : aucune action de journée n'est possible.`,
    )
  }

  const dayState = applyDayAction(state.dayState, action, dayConfig)
  return afterDayOperation({ ...state, dayState }, config, dayConfig)
}

/** Avance la journée courante de la campagne. */
export function advanceCampaign(
  state: CampaignState,
  ticks: number,
  config: CampaignConfig = CAMPAIGN_CONFIG,
  dayConfig: DayConfig = DAY_CONFIG,
): CampaignState {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(`Nombre de ticks invalide : ${ticks}`)
  }
  if (!canActOnDay(state)) return state
  if (ticks === 0 || state.dayState.status !== 'running') return state

  const dayState = advanceDay(state.dayState, ticks, dayConfig)
  return afterDayOperation({ ...state, dayState }, config, dayConfig)
}

/** Projette l'état de campagne dans le contrat `Snapshot` (champ `campaign`). */
export function buildCampaignSnapshot(
  state: CampaignState,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): Snapshot {
  const base = buildSnapshot(state.dayState)
  const history = [...state.history]
  const averageScore =
    history.length > 0
      ? round1(history.reduce((sum, record) => sum + record.ipc, 0) / history.length)
      : null
  const first = history[0]
  const last = history[history.length - 1]
  const progressionBonus =
    first !== undefined && last !== undefined && history.length >= 2
      ? computeProgressionBonus(first.ipc, last.ipc, config)
      : 0
  const finalScore =
    averageScore === null
      ? null
      : round1(Math.min(config.maxScore, averageScore + progressionBonus))

  const campaign: CampaignView = {
    day: state.dayState.day,
    dayCount: config.dayCount,
    status: state.status,
    cash: base.kpis.cash,
    reputation: state.dayState.reputation,
    resignations: state.resignedStaffIds.length,
    majorNonConformities: totalMajorNonConformities(state),
    errorStreak: state.errorStreak,
    history,
    averageScore,
    progressionBonus,
    finalScore,
    replaying: state.replaying,
    ...(state.failure === undefined ? {} : { failure: state.failure }),
  }

  if (state.status === 'failed') {
    return { ...base, status: 'ended', speed: 0, campaign }
  }
  return { ...base, campaign }
}

/** Façade `Simulation` de la campagne, enrichie pour la sauvegarde locale. */
export interface CampaignSimulation extends Simulation {
  /** État interne sérialisable (sauvegarde `localStorage`, tests). */
  getState(): CampaignState
  /** Remplace l'état courant par une sauvegarde validée. */
  restore(state: CampaignState): Snapshot
}

/** Façade `Simulation` de la campagne, consommée par le moteur et les tests. */
export function createCampaignSimulation(
  seed: Seed,
  options: CampaignOptions = {},
): CampaignSimulation {
  const config = options.config ?? CAMPAIGN_CONFIG
  const dayConfig = options.dayConfig ?? DAY_CONFIG
  let state = createCampaign(seed, { ...options, config, dayConfig })

  return {
    getSnapshot: (): Snapshot => buildCampaignSnapshot(state, config),
    getState: (): CampaignState => state,
    restore(next: CampaignState): Snapshot {
      assertProgress(config, next.dayState)
      assertProgress(config, next.checkpoint.dayState)
      state = next
      return buildCampaignSnapshot(state, config)
    },
    dispatch(action: Action): Snapshot {
      state = applyCampaignAction(state, action, config, dayConfig)
      return buildCampaignSnapshot(state, config)
    },
    advance(ticks: number): Snapshot {
      state = advanceCampaign(state, ticks, config, dayConfig)
      return buildCampaignSnapshot(state, config)
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDayStateShape(value: unknown): value is DayState {
  return (
    isRecord(value) &&
    Number.isInteger(value.tick) &&
    Number.isInteger(value.day) &&
    typeof value.status === 'string' &&
    Array.isArray(value.staff) &&
    Array.isArray(value.rooms) &&
    Array.isArray(value.equipment) &&
    Array.isArray(value.patients) &&
    isRecord(value.kpiTotals) &&
    isRecord(value.random) &&
    isRecord(value.ids)
  )
}

const CAMPAIGN_STATUSES: readonly CampaignStatus[] = ['in_progress', 'completed', 'failed']
const FAILURE_KINDS = [
  'faillite',
  'effondrement_equipe',
  'scandale',
  'retrait_agrement',
] as const

function isFailureShape(value: unknown): value is CampaignFailureView {
  return (
    isRecord(value) &&
    typeof value.kind === 'string' &&
    (FAILURE_KINDS as readonly string[]).includes(value.kind) &&
    typeof value.explanation === 'string'
  )
}

function assertCheckpointShape(value: unknown): asserts value is CampaignCheckpoint {
  if (
    !isRecord(value) ||
    !isDayStateShape(value.dayState) ||
    !Array.isArray(value.history) ||
    !Array.isArray(value.resignedStaffIds) ||
    !Number.isInteger(value.majorNonConformities) ||
    !Number.isInteger(value.errorStreak) ||
    typeof value.status !== 'string' ||
    !(CAMPAIGN_STATUSES as readonly string[]).includes(value.status)
  ) {
    throw new InvariantError('Sauvegarde de campagne invalide : point de reprise incomplet.')
  }
}

/** Sérialise l'état complet de campagne pour `localStorage`. */
export function serializeCampaignState(state: CampaignState): string {
  return JSON.stringify(state)
}

/**
 * Relit une sauvegarde locale. Une sauvegarde absente, tronquée ou d'une
 * version incompatible lève `InvariantError` : le moteur repart alors sur une
 * nouvelle campagne plutôt que de restaurer un état incohérent.
 */
export function deserializeCampaignState(
  serialized: string,
  config: CampaignConfig = CAMPAIGN_CONFIG,
): CampaignState {
  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch {
    throw new InvariantError('Sauvegarde de campagne illisible (JSON invalide).')
  }
  if (
    !isRecord(parsed) ||
    !Number.isInteger(parsed.seed) ||
    !isDayStateShape(parsed.dayState) ||
    !Number.isInteger(parsed.dayState.day) ||
    parsed.dayState.day < 1 ||
    parsed.dayState.day > config.dayCount ||
    typeof parsed.status !== 'string' ||
    !(CAMPAIGN_STATUSES as readonly string[]).includes(parsed.status) ||
    !Array.isArray(parsed.history) ||
    !Array.isArray(parsed.resignedStaffIds) ||
    !Number.isInteger(parsed.majorNonConformities) ||
    !Number.isInteger(parsed.errorStreak) ||
    typeof parsed.replaying !== 'boolean'
  ) {
    throw new InvariantError('Sauvegarde de campagne invalide ou incomplète.')
  }
  assertCheckpointShape(parsed.checkpoint)
  if (parsed.failure !== undefined && !isFailureShape(parsed.failure)) {
    throw new InvariantError('Sauvegarde de campagne invalide : échec mal formé.')
  }
  if (parsed.lockedDayState !== undefined && !isDayStateShape(parsed.lockedDayState)) {
    throw new InvariantError('Sauvegarde de campagne invalide : journée verrouillée mal formée.')
  }
  return parsed as unknown as CampaignState
}
