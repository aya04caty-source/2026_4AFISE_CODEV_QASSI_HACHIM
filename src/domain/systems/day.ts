import type {
  Action,
  Centimes,
  DayStatus,
  EquipmentId,
  EventId,
  EventKind,
  LogEntry,
  Minutes,
  PatientId,
  Priority,
  RoomId,
  Seed,
  Speed,
  StaffId,
  StaffRole,
  Tick,
} from '@/domain/contracts'
import { advanceClock, DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { InvariantError } from '@/domain/core/errors'
import { createIds, restoreIds, type IdGenerator, type IdState } from '@/domain/core/ids'
import { createRandom, restoreRandom, type Random, type RandomState } from '@/domain/core/random'
import {
  breakEquipment,
  createEquipment,
  hasOperationalEquipment,
  scheduleEquipmentRepair,
  tickEquipmentRepair,
  type Equipment,
} from '@/domain/entities/equipment'
import {
  assertPatientInvariants,
  createPatient,
  transitionPatient,
  waitPatient,
  type Patient,
} from '@/domain/entities/patient'
import {
  admitPatient,
  assertRoomInvariants,
  canAdmit,
  closeRoom as closeRoomEntity,
  createRoom,
  dischargePatient,
  isSaturated,
  openRoom as openRoomEntity,
  type Room,
} from '@/domain/entities/room'
import {
  addFatigue,
  canTakePatient,
  createStaff,
  releaseStaff,
  setStaffAvailability,
  type Staff,
} from '@/domain/entities/staff'
import {
  EMPTY_KPI_TOTALS,
  recordKpiAbandon,
  recordKpiArrival,
  recordKpiConsultation,
  setKpiFinances,
  type KpiTotals,
} from '@/domain/score/kpis'
import {
  evaluateControleSurprise,
  eventDefinition,
  scheduleDayEvents,
  type ScheduledEvent,
} from '@/domain/events/events'
import { generateArrival } from '@/domain/systems/arrivals'
import {
  finishConsultation,
  isConsultationDue,
  startConsultation,
  type Consultation,
} from '@/domain/systems/consultation'
import {
  EMPTY_COORDINATION_COUNTERS,
  EMPTY_RESILIENCE_STATE,
  finalizeResilience,
  recordCoordinationSample,
  recordResilienceSample,
  waitingPressure,
  type CoordinationCounters,
  type ResilienceState,
} from '@/domain/systems/day-metrics'
import { DAY_CONFIG, type DayConfig } from '@/domain/systems/day.config'
import {
  advanceQueue,
  createQueue,
  enqueue,
  removeFromQueue,
  reprioritize,
  type PatientQueue,
} from '@/domain/systems/queue'

/**
 * Boucle de journée du MVP (milestone M7, docs/domain-model.md §5).
 *
 * `day.ts` orchestre les processus P1 à P9 autour des modules existants :
 * arrivées seedées, accueil, file priorisée, consultation, examen, facturation,
 * départ et fermeture. Chaque pas est pur : l'état retourné est un nouvel objet,
 * les flux PRNG et les identifiants sont sérialisés dans l'état (`RandomState`,
 * `IdState`) puis restaurés le pas suivant. Même graine + mêmes actions ⇒ même
 * état final, au tick près.
 *
 * Les affectations restent des décisions du joueur (`assignPatient`) : la boucle
 * ne consulte jamais automatiquement un patient.
 */

const STAFF_ROLES: readonly StaffRole[] = [
  'medecin_generaliste',
  'specialiste',
  'infirmier',
  'secretaire',
  'technicien',
]

export interface ActiveDayEvent {
  readonly id: EventId
  readonly kind: EventKind
  readonly label: string
  readonly description: string
  readonly startedAtTick: Tick
  readonly endsAtTick?: Tick
  readonly severity: 'info' | 'warning' | 'critical'
  /** Professionnel neutralisé par l'événement, le cas échéant (interne). */
  readonly staffId?: StaffId
  /** Équipement ciblé par une panne, le cas échéant (interne). */
  readonly equipmentId?: EquipmentId
}

export interface DayRandomState {
  readonly arrivals: RandomState
  readonly quality: RandomState
  readonly events: RandomState
}

export interface DayState {
  readonly tick: Tick
  readonly minutesOfDay: Minutes
  readonly day: number
  readonly status: DayStatus
  readonly speed: Speed
  readonly seed: Seed
  readonly patients: readonly Patient[]
  readonly queue: PatientQueue
  readonly staff: readonly Staff[]
  readonly rooms: readonly Room[]
  readonly equipment: readonly Equipment[]
  readonly consultations: readonly Consultation[]
  /** Échéance de phase pour reception, exam, billing et leaving. */
  readonly phaseEndsAt: Readonly<Record<PatientId, Tick>>
  readonly activeEvents: readonly ActiveDayEvent[]
  /** Événements de la journée pas encore déclenchés, triés par heure. */
  readonly pendingEvents: readonly ScheduledEvent[]
  /** Attente maximale observée depuis l'ouverture (source du contrôle surprise). */
  readonly peakWaitMinutes: Minutes
  /** Contrôles surprise échoués pendant la journée (source de l'échec d'agrément). */
  readonly majorNonConformities: number
  /** Compteurs de temps morts et de conflits de salle (PRD §8.1). */
  readonly coordination: CoordinationCounters
  /** Suivi des épisodes de rétablissement après un pic d'événement (PRD §8.1). */
  readonly resilience: ResilienceState
  /** Dépenses exceptionnelles engagées dans la journée (réparations + renforts). */
  readonly emergencySpend: Centimes
  readonly kpiTotals: KpiTotals
  readonly reputation: number
  readonly log: readonly LogEntry[]
  readonly ids: IdState
  readonly random: DayRandomState
}

interface Runtime {
  readonly ids: IdGenerator
  readonly arrivals: Random
  readonly quality: Random
  readonly events: Random
}

export interface CarriedEquipmentState {
  readonly id: EquipmentId
  readonly operational: boolean
  /** Tick de remise en service dans la nouvelle journée, si elle démarre en panne. */
  readonly repairEndsAtTick?: Tick
}

/** État persistant transmis d'une journée à la suivante (M9). */
export interface DayCarryOver {
  readonly cash: Centimes
  readonly reputation: number
  readonly staffFatigue: Readonly<Record<StaffId, number>>
  readonly absentStaffIds: readonly StaffId[]
  readonly equipment: readonly CarriedEquipmentState[]
}

export interface CreateDayOptions {
  readonly day?: number
  readonly config?: DayConfig
  /** Graine des flux PRNG de la journée, distincte de la graine affichée si besoin. */
  readonly streamSeed?: Seed
  /** Transmission d'état depuis la journée précédente. */
  readonly carry?: DayCarryOver
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function runtimeOf(state: DayState): Runtime {
  return {
    ids: restoreIds(state.ids),
    arrivals: restoreRandom(state.random.arrivals),
    quality: restoreRandom(state.random.quality),
    events: restoreRandom(state.random.events),
  }
}

function runtimeSnapshot(runtime: Runtime): Pick<DayState, 'ids' | 'random'> {
  return {
    ids: runtime.ids.save(),
    random: {
      arrivals: runtime.arrivals.save(),
      quality: runtime.quality.save(),
      events: runtime.events.save(),
    },
  }
}

function isPriority(value: number): value is Priority {
  return Number.isInteger(value) && value >= 1 && value <= 5
}

function isSpeed(value: number): value is Speed {
  return value === 0 || value === 1 || value === 2 || value === 4
}

function assertActive(state: DayState): void {
  if (state.status === 'briefing' || state.status === 'ended') {
    throw new InvariantError(
      `Action impossible : la journée est ${state.status === 'briefing' ? 'en briefing' : 'terminée'}.`,
    )
  }
}

/** Crée l'état initial d'une journée, en attente de `startDay`. */
export function createDay(seed: Seed, options: CreateDayOptions = {}): DayState {
  if (!Number.isInteger(seed)) {
    throw new RangeError(`La graine doit être un entier 32 bits, reçu ${seed}`)
  }
  const config = options.config ?? DAY_CONFIG
  const day = options.day ?? 1
  if (!Number.isInteger(day) || day < 1) {
    throw new RangeError(`Numéro de journée invalide : ${day}`)
  }

  const streamSeed = options.streamSeed ?? seed
  if (!Number.isInteger(streamSeed)) {
    throw new RangeError(`La graine de flux doit être un entier 32 bits, reçu ${streamSeed}`)
  }
  const carry = options.carry
  const absentStaffIds = new Set(carry?.absentStaffIds ?? [])

  const ids = createIds()
  const arrivals = createRandom(streamSeed).fork('arrivals')
  const quality = createRandom(streamSeed).fork('quality')
  const events = createRandom(streamSeed).fork('events')
  const pendingEvents = scheduleDayEvents(day, events, config.events)

  const staff = config.staff
    .filter((member) => !absentStaffIds.has(member.id))
    .map((member) =>
      createStaff({
        id: member.id,
        name: member.name,
        role: member.role,
        competence: member.competence,
        speed: member.speed,
        fatigue: carry?.staffFatigue[member.id] ?? 0,
        shiftEndsAt: member.shiftEndsAt,
      }),
    )
  const rooms = config.rooms.map((room) =>
    room.capacity === undefined
      ? createRoom({ id: room.id, kind: room.kind })
      : createRoom({ id: room.id, kind: room.kind, capacity: room.capacity }),
  )
  const equipment = config.equipment.map((item) => {
    const created = createEquipment({ id: item.id, kind: item.kind, roomId: item.roomId })
    const carried = carry?.equipment.find((entry) => entry.id === item.id)
    if (carried === undefined || carried.operational) return created
    const repairTicks =
      carried.repairEndsAtTick !== undefined && carried.repairEndsAtTick > 0
        ? carried.repairEndsAtTick
        : config.repairDelayMinutes
    return breakEquipment(created, repairTicks, 0)
  })

  const kpiTotals = setKpiFinances(EMPTY_KPI_TOTALS, carry?.cash ?? config.initialCash, 0)

  return {
    tick: 0,
    minutesOfDay: 0,
    day,
    status: 'briefing',
    speed: 0,
    seed,
    patients: [],
    queue: createQueue(),
    staff,
    rooms,
    equipment,
    consultations: [],
    phaseEndsAt: {},
    activeEvents: [],
    pendingEvents,
    peakWaitMinutes: 0,
    majorNonConformities: 0,
    coordination: EMPTY_COORDINATION_COUNTERS,
    resilience: EMPTY_RESILIENCE_STATE,
    emergencySpend: 0,
    kpiTotals,
    reputation: carry?.reputation ?? config.reputation,
    log: [
      {
        tick: 0,
        level: 'info',
        message: `Journée ${day} prête — graine ${seed}.`,
      },
    ],
    ids: ids.save(),
    random: {
      arrivals: arrivals.save(),
      quality: quality.save(),
      events: events.save(),
    },
  }
}

function startDay(state: DayState, config: DayConfig): DayState {
  if (state.status !== 'briefing') {
    throw new InvariantError('La journée a déjà démarré ou est terminée.')
  }

  const started: DayState = {
    ...state,
    status: 'running',
    speed: 1,
    log: [
      ...state.log,
      { tick: state.tick, level: 'info', message: `Journée ${state.day} démarrée.` },
    ],
  }

  return triggerDueEvents(started, config)
}

/** Déclenche les événements planifiés dont l'heure est arrivée (tick courant inclus). */
function triggerDueEvents(state: DayState, config: DayConfig): DayState {
  const due = state.pendingEvents.filter((scheduled) => scheduled.startTick <= state.tick)
  if (due.length === 0) return state

  let next = state
  for (const scheduled of due) {
    const runtime = runtimeOf(next)
    next = activateEvent(next, scheduled, runtime, config)
  }
  return next
}

function activateEvent(
  state: DayState,
  scheduled: ScheduledEvent,
  runtime: Runtime,
  config: DayConfig,
): DayState {
  const definition = eventDefinition(scheduled.kind, config.events)
  const tick = state.tick
  let next: DayState = {
    ...state,
    pendingEvents: state.pendingEvents.filter(
      (item) => !(item.kind === scheduled.kind && item.startTick === scheduled.startTick),
    ),
  }

  let event: ActiveDayEvent = {
    id: runtime.ids.next('event'),
    kind: definition.kind,
    label: definition.label,
    description: definition.description,
    startedAtTick: tick,
    endsAtTick: tick + definition.durationMinutes,
    severity: definition.severity,
  }
  let logLevel: LogEntry['level'] = 'info'
  let logMessage = `${definition.label} : ${definition.description}`

  switch (scheduled.kind) {
    case 'vague_grippe': {
      logLevel = 'warn'
      logMessage = `${definition.label} : afflux de patients pendant ${definition.durationMinutes} min.`
      break
    }

    case 'panne_equipement': {
      const equipmentId = definition.equipmentId
      if (equipmentId === undefined) {
        throw new InvariantError("L'événement panne exige un équipement cible.")
      }
      const item = next.equipment.find((equipmentItem) => equipmentItem.id === equipmentId)
      if (item === undefined) {
        throw new InvariantError(`Équipement introuvable pour l'événement : ${equipmentId}`)
      }
      const repairMinutes = definition.durationMinutes
      const broken = item.operational
        ? breakEquipment(item, repairMinutes, tick)
        : item
      next = {
        ...next,
        equipment: next.equipment.map((equipmentItem) =>
          equipmentItem.id === broken.id ? broken : equipmentItem,
        ),
      }
      const endsAtTick = broken.repairEndsAtTick ?? tick + repairMinutes
      event = { ...event, endsAtTick, equipmentId: broken.id }
      logLevel = 'critical'
      logMessage = `${definition.label} : ${broken.id} indisponible jusqu'au tick ${endsAtTick}.`
      break
    }

    case 'retard_medecin': {
      const staffId = definition.staffId
      if (staffId === undefined) {
        throw new InvariantError("L'événement médecin en retard exige un professionnel.")
      }
      // En campagne, le professionnel ciblé peut avoir démissionné : un collègue
      // du même rôle prend le relais pour que l'événement reste jouable.
      const member =
        next.staff.find((item) => item.id === staffId) ??
        (definition.staffRole === undefined
          ? undefined
          : next.staff.find(
              (item) =>
                item.role === definition.staffRole &&
                item.available &&
                item.currentPatientId === undefined,
            ))
      if (member === undefined) {
        throw new InvariantError(`Professionnel introuvable pour l'événement : ${staffId}`)
      }
      const staff = next.staff.map((item) =>
        item.id === member.id && item.available ? setStaffAvailability(item, false) : item,
      )
      next = { ...next, staff }
      event = { ...event, staffId: member.id }
      logLevel = 'warn'
      logMessage = definition.description
      break
    }

    case 'controle_ars': {
      const waitingRoom = next.rooms.find((room) => room.kind === 'salle_attente')
      const capacity = waitingRoom?.capacity ?? 0
      const occupancy =
        waitingRoom !== undefined && capacity > 0
          ? waitingRoom.occupantIds.length / capacity
          : 0
      const result = evaluateControleSurprise(
        {
          tick,
          peakWaitMinutes: next.peakWaitMinutes,
          waitingRoomOccupancy: occupancy,
          arrivals: next.kpiTotals.counters.arrived,
          abandoned: next.kpiTotals.counters.abandoned,
          log: state.log.filter((entry) => entry.tick < tick),
        },
        config.events,
      )
      const reputation = clamp(next.reputation + result.reputationDelta, 0, 100)
      const deltaLabel = `${result.reputationDelta > 0 ? '+' : ''}${result.reputationDelta}`
      next = {
        ...next,
        reputation,
        majorNonConformities:
          next.majorNonConformities + (result.passed ? 0 : 1),
      }
      event = {
        ...event,
        description: `${definition.description} Conformité : ${Math.round(result.compliance)}/100 — réputation ${deltaLabel}.`,
      }
      logLevel = result.passed ? 'info' : 'critical'
      logMessage = `Contrôle surprise : conformité ${Math.round(result.compliance)}/100, réputation ${deltaLabel}.`
      break
    }

    case 'patient_mystere': {
      const profile = config.events.patientMystere
      const created = createPatient({
        id: runtime.ids.next('patient'),
        age: profile.age,
        motive: profile.motive,
        priority: profile.priority,
        chronic: profile.chronic,
        requiresEquipment: profile.requiresEquipment,
      })
      const atReception = transitionPatient(created, 'reception')
      next = {
        ...next,
        patients: [...next.patients, atReception],
        phaseEndsAt: {
          ...next.phaseEndsAt,
          [atReception.id]: tick + config.receptionMinutes,
        },
        kpiTotals: recordKpiArrival(next.kpiTotals),
      }
      logLevel = 'info'
      logMessage = `${definition.label} : un parcours inhabituel se présente à l'accueil.`
      break
    }
  }

  return {
    ...next,
    activeEvents: [...next.activeEvents, event],
    log: [...next.log, { tick, level: logLevel, message: logMessage }],
    ...runtimeSnapshot(runtime),
  }
}

/**
 * Prépare un pas : remet en service les équipements réparés, clôt les
 * événements échus et déclenche ceux dont l'heure est venue.
 */
function prepareEventsForStep(
  state: DayState,
  tick: Tick,
  minutesOfDay: Minutes,
  config: DayConfig,
): DayState {
  let next: DayState = { ...state, tick, minutesOfDay }

  const repairedIds: EquipmentId[] = []
  const equipment = next.equipment.map((item) => {
    const updated = tickEquipmentRepair(item, tick)
    if (!item.operational && updated.operational) repairedIds.push(item.id)
    return updated
  })
  if (repairedIds.length > 0) {
    next = {
      ...next,
      equipment,
      log: [
        ...next.log,
        ...repairedIds.map((id) => ({
          tick,
          level: 'info' as const,
          message: `Équipement ${id} remis en service.`,
        })),
      ],
    }
  }

  const remaining: ActiveDayEvent[] = []
  const expirations: LogEntry[] = []
  let staff = next.staff
  for (const event of next.activeEvents) {
    const due = event.endsAtTick !== undefined && tick >= event.endsAtTick
    const repaired =
      event.kind === 'panne_equipement' &&
      event.equipmentId !== undefined &&
      next.equipment.find((item) => item.id === event.equipmentId)?.operational === true
    if (!due && !repaired) {
      remaining.push(event)
      continue
    }
    if (event.kind === 'retard_medecin' && event.staffId !== undefined) {
      staff = staff.map((member) =>
        member.id === event.staffId && !member.available
          ? setStaffAvailability(member, true)
          : member,
      )
    }
    expirations.push({ tick, level: 'info', message: `${event.label} terminé.` })
  }

  next = {
    ...next,
    staff,
    activeEvents: remaining,
    log: [...next.log, ...expirations],
  }
  return triggerDueEvents(next, config)
}

function findPatient(patients: readonly Patient[], patientId: PatientId): Patient {
  const patient = patients.find((item) => item.id === patientId)
  if (patient === undefined) {
    throw new InvariantError(`Patient introuvable : ${patientId}`)
  }
  return patient
}

function findRoomFor(
  rooms: readonly Room[],
  staff: Staff,
  patient: Patient,
  config: DayConfig,
): Room | undefined {
  const allowedKinds = config.roomKindsByRole[staff.role] ?? []
  const candidates = rooms.filter(
    (room) => allowedKinds.includes(room.kind) && canAdmit(room),
  )

  if (patient.requiresEquipment !== undefined) {
    const equipment = config.equipment.find(
      (item) => item.kind === patient.requiresEquipment && item.roomId !== undefined,
    )
    const preferred = candidates.find((room) => room.id === equipment?.roomId)
    if (preferred !== undefined) return preferred
  }

  return candidates[0]
}

function stepDay(state: DayState, config: DayConfig): DayState {
  const clock = advanceClock(
    { tick: state.tick, minutesOfDay: state.minutesOfDay },
    1,
  )
  const tick = clock.tick
  // 1. Événements : fins, réparations dues, déclenchements et disponibilités.
  const prepared = prepareEventsForStep(state, tick, clock.minutesOfDay, config)
  const runtime = runtimeOf(prepared)

  let patients: readonly Patient[] = prepared.patients
  let queue = prepared.queue
  let staff: readonly Staff[] = prepared.staff
  let rooms: readonly Room[] = prepared.rooms
  const equipment: readonly Equipment[] = prepared.equipment
  let consultations: readonly Consultation[] = prepared.consultations
  const phaseEndsAt: Record<PatientId, Tick> = { ...prepared.phaseEndsAt }
  const activeEvents: readonly ActiveDayEvent[] = prepared.activeEvents
  let kpiTotals = prepared.kpiTotals
  let reputation = prepared.reputation
  let peakWaitMinutes = prepared.peakWaitMinutes
  let log: readonly LogEntry[] = prepared.log

  const logEvent = (level: LogEntry['level'], message: string): void => {
    log = [...log, { tick, level, message }]
  }
  const setPatient = (updated: Patient): void => {
    patients = patients.map((item) => (item.id === updated.id ? updated : item))
  }
  const replaceRoom = (updated: Room): void => {
    rooms = rooms.map((item) => (item.id === updated.id ? updated : item))
  }

  const vagueGrippe = activeEvents.some((event) => event.kind === 'vague_grippe')

  // 2. Arrivées (P1), modulées par la vague de grippe.
  const arriving = generateArrival({
    minutesOfDay: clock.minutesOfDay,
    reputation,
    random: runtime.arrivals,
    ids: runtime.ids,
    rateMultiplier: vagueGrippe
      ? config.events.vagueGrippe.arrivalRateMultiplier
      : 1,
  })
  if (arriving !== undefined) {
    kpiTotals = recordKpiArrival(kpiTotals)
    const atReception = transitionPatient(arriving, 'reception')
    patients = [...patients, atReception]
    phaseEndsAt[atReception.id] = tick + config.receptionMinutes
  }

  // 3. Accueil (P2) puis entrée en salle d'attente (P4).
  const receptionIds = patients
    .filter((patient) => patient.phase === 'reception' || patient.phase === 'arriving')
    .map((patient) => patient.id)

  for (const patientId of receptionIds) {
    const patient = findPatient(patients, patientId)
    const due = phaseEndsAt[patientId] ?? 0
    if (tick < due) continue

    const waitingRoom = rooms.find((room) => room.kind === 'salle_attente')
    if (waitingRoom === undefined || !canAdmit(waitingRoom)) {
      phaseEndsAt[patientId] = tick + 1
      continue
    }

    const waiting = transitionPatient(patient, 'waiting')
    replaceRoom(admitPatient(waitingRoom, waiting.id))
    queue = enqueue(queue, waiting, tick)
    setPatient(waiting)
    delete phaseEndsAt[patientId]
  }

  // 4. Décroissance de la patience et abandons.
  if (queue.entries.length > 0) {
    const result = advanceQueue(queue, 1, kpiTotals.counters)
    queue = result.queue
    kpiTotals = { ...kpiTotals, counters: result.counters }

    for (const abandonedId of result.abandonedPatientIds) {
      const abandoned = findPatient(patients, abandonedId)
      setPatient(waitPatient(abandoned, 1).patient)
      const waitingRoom = rooms.find(
        (room) => room.kind === 'salle_attente' && room.occupantIds.includes(abandonedId),
      )
      if (waitingRoom !== undefined) {
        replaceRoom(dischargePatient(waitingRoom, abandonedId))
      }
      logEvent('warn', "Un patient a quitté la salle d'attente (patience épuisée).")
    }

    const satisfactionPenaltyPerMinute =
      config.waitSatisfactionPenaltyPerMinute *
      (vagueGrippe ? config.events.vagueGrippe.satisfactionPenaltyMultiplier : 1)
    queue = {
      ...queue,
      entries: queue.entries.map((entry) => {
        const satisfaction = round1(
          clamp(
            100 - entry.patient.waitedMinutes * satisfactionPenaltyPerMinute,
            0,
            100,
          ),
        )
        const updatedPatient = assertPatientInvariants({
          ...entry.patient,
          satisfaction,
        })
        setPatient(updatedPatient)
        return { ...entry, patient: updatedPatient }
      }),
    }
  }

  for (const patient of patients) {
    if (patient.waitedMinutes > peakWaitMinutes) {
      peakWaitMinutes = patient.waitedMinutes
    }
  }

  // Contagion de la vague de grippe : la salle d'attente pleine dégrade la réputation.
  if (vagueGrippe) {
    const waitingRoom = rooms.find((room) => room.kind === 'salle_attente')
    if (waitingRoom !== undefined && isSaturated(waitingRoom)) {
      reputation = Math.max(
        0,
        round4(
          reputation - config.events.vagueGrippe.contagionReputationLossPerMinute,
        ),
      )
    }
  }

  // 5. Fin des consultations en cours (P5).
  const dueConsultations = consultations.filter((consultation) =>
    isConsultationDue(consultation, tick),
  )
  for (const consultation of dueConsultations) {
    const patient = findPatient(patients, consultation.patientId)
    const member = staff.find((item) => item.id === consultation.staffId)
    const room = rooms.find((item) => item.id === consultation.roomId)
    if (member === undefined || room === undefined) {
      throw new InvariantError(
        `Consultation incohérente pour ${consultation.patientId} au tick ${tick}.`,
      )
    }

    const nextPhase = patient.motive === 'examen' ? 'exam' : 'billing'
    const outcome = finishConsultation({
      consultation,
      patient,
      staff: member,
      room,
      tick,
      quality: runtime.quality,
      nextPhase,
    })

    setPatient(outcome.patient)
    staff = staff.map((item) => (item.id === outcome.staff.id ? outcome.staff : item))
    replaceRoom(outcome.room)
    consultations = consultations.filter(
      (item) => item.patientId !== consultation.patientId,
    )

    kpiTotals = recordKpiConsultation(kpiTotals, {
      waitedMinutes: outcome.patient.waitedMinutes,
      consultMinutes: outcome.durationMinutes,
      satisfaction: outcome.patient.satisfaction,
      error: outcome.error,
    })
    const revenue = config.revenue[patient.motive]
    kpiTotals = setKpiFinances(
      kpiTotals,
      kpiTotals.cash + revenue,
      kpiTotals.dayResult + revenue,
    )

    phaseEndsAt[patient.id] =
      tick + (nextPhase === 'exam' ? config.examMinutes : config.billingMinutes)
    if (outcome.error) {
      logEvent('warn', 'Erreur relevée pendant une consultation.')
    }
  }

  // 6. Examens (P6).
  for (const patient of [...patients]) {
    if (patient.phase !== 'exam') continue
    const due = phaseEndsAt[patient.id] ?? 0
    if (tick < due) continue

    const roomId = patient.roomId
    setPatient(transitionPatient(patient, 'billing'))
    if (roomId !== undefined) {
      const room = rooms.find((item) => item.id === roomId)
      if (room !== undefined && room.occupantIds.includes(patient.id)) {
        replaceRoom(dischargePatient(room, patient.id))
      }
    }
    phaseEndsAt[patient.id] = tick + config.billingMinutes
  }

  // 7. Facturation et départ (P7/P8).
  for (const patient of [...patients]) {
    if (patient.phase !== 'billing') continue
    const due = phaseEndsAt[patient.id] ?? 0
    if (tick < due) continue
    setPatient(transitionPatient(patient, 'leaving'))
    phaseEndsAt[patient.id] = tick + config.leavingMinutes
  }

  for (const patient of [...patients]) {
    if (patient.phase !== 'leaving') continue
    const due = phaseEndsAt[patient.id] ?? 0
    if (tick < due) continue
    setPatient(transitionPatient(patient, 'left'))
    delete phaseEndsAt[patient.id]
  }

  // 8. Fatigue de l'équipe présente.
  staff = staff.map((member) => {
    if (!member.available) return member
    const rate =
      member.currentPatientId !== undefined
        ? config.fatigue.busyPerMinute
        : config.fatigue.idlePerMinute
    return addFatigue(member, rate)
  })

  // 9. Mesures de fin de minute pour les titres (PRD §8.1) : aucun tirage PRNG.
  const waitingPatients = queue.entries.map((entry) => entry.patient)
  const coordination = recordCoordinationSample(prepared.coordination, {
    staff,
    waiting: waitingPatients,
    rooms,
    equipment,
    config,
  })
  const resilience = recordResilienceSample(
    prepared.resilience,
    waitingPressure(waitingPatients),
    activeEvents,
    tick,
    config.resilience,
  )

  const next: DayState = {
    ...prepared,
    tick,
    minutesOfDay: clock.minutesOfDay,
    patients,
    queue,
    staff,
    rooms,
    equipment,
    consultations,
    phaseEndsAt,
    activeEvents,
    coordination,
    resilience,
    kpiTotals,
    reputation,
    peakWaitMinutes,
    log,
    ...runtimeSnapshot(runtime),
  }

  if (clock.minutesOfDay >= DAY_LENGTH_TICKS) {
    return closeDay(next, config)
  }
  return next
}

/** Avance la journée de `ticks` minutes simulées. Sans effet hors `running`. */
export function advanceDay(
  state: DayState,
  ticks: number,
  config: DayConfig = DAY_CONFIG,
): DayState {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(`Nombre de ticks invalide : ${ticks}`)
  }
  if (ticks === 0 || state.status !== 'running') return state

  let current = state
  for (let index = 0; index < ticks; index += 1) {
    current = stepDay(current, config)
    if (current.status !== 'running') break
  }
  return current
}

/**
 * Ferme la journée (P9).
 *
 * Les patients encore en attente partent sans consultation et comptent comme
 * abandons ; une consultation en cours est menée à son terme pour ne pas perdre
 * un acte déjà réalisé. Toutes les ressources sont libérées et le statut passe
 * à `ended`.
 */
export function closeDay(state: DayState, config: DayConfig = DAY_CONFIG): DayState {
  if (state.status === 'ended') return state
  if (state.status === 'briefing') {
    throw new InvariantError("Impossible de fermer une journée qui n'a pas commencé.")
  }

  const runtime = runtimeOf(state)
  const tick = state.tick
  const patients: Patient[] = []
  let staff: readonly Staff[] = state.staff
  let kpiTotals = state.kpiTotals
  let log: readonly LogEntry[] = state.log
  let consultations: readonly Consultation[] = state.consultations

  const replaceStaff = (updated: Staff): void => {
    staff = staff.map((item) => (item.id === updated.id ? updated : item))
  }

  for (const patient of state.patients) {
    if (patient.phase === 'left') {
      patients.push(patient)
      continue
    }

    if (
      patient.phase === 'waiting' ||
      patient.phase === 'reception' ||
      patient.phase === 'arriving'
    ) {
      kpiTotals = recordKpiAbandon(kpiTotals, patient.waitedMinutes)
      patients.push(transitionPatient(patient, 'left'))
      continue
    }

    if (patient.phase === 'consulting') {
      const consultation = consultations.find(
        (item) => item.patientId === patient.id,
      )
      const member =
        consultation === undefined
          ? undefined
          : staff.find((item) => item.id === consultation.staffId)
      const room = state.rooms.find((item) => item.id === patient.roomId)
      if (consultation === undefined || member === undefined || room === undefined) {
        throw new InvariantError(
          `Consultation incohérente pour ${patient.id} à la fermeture.`,
        )
      }

      const nextPhase = patient.motive === 'examen' ? 'exam' : 'billing'
      const outcome = finishConsultation({
        consultation,
        patient,
        staff: member,
        room,
        tick: Math.max(tick, consultation.endsAtTick),
        quality: runtime.quality,
        nextPhase,
      })
      replaceStaff(outcome.staff)
      consultations = consultations.filter(
        (item) => item.patientId !== patient.id,
      )
      kpiTotals = recordKpiConsultation(kpiTotals, {
        waitedMinutes: outcome.patient.waitedMinutes,
        consultMinutes: outcome.durationMinutes,
        satisfaction: outcome.patient.satisfaction,
        error: outcome.error,
      })
      const revenue = config.revenue[patient.motive]
      kpiTotals = setKpiFinances(
        kpiTotals,
        kpiTotals.cash + revenue,
        kpiTotals.dayResult + revenue,
      )

      let endedPatient = outcome.patient
      if (endedPatient.phase === 'exam') {
        endedPatient = transitionPatient(endedPatient, 'billing')
      }
      endedPatient = transitionPatient(
        transitionPatient(endedPatient, 'leaving'),
        'left',
      )
      patients.push(endedPatient)
      continue
    }

    let endedPatient = patient
    if (endedPatient.phase === 'exam') {
      endedPatient = transitionPatient(endedPatient, 'billing')
    }
    if (endedPatient.phase === 'billing') {
      endedPatient = transitionPatient(endedPatient, 'leaving')
    }
    if (endedPatient.phase === 'leaving') {
      endedPatient = transitionPatient(endedPatient, 'left')
    }
    patients.push(endedPatient)
  }

  staff = staff.map((member) => {
    const free =
      member.currentPatientId !== undefined || member.roomId !== undefined
        ? releaseStaff(member)
        : member
    return free.available ? free : setStaffAvailability(free, true)
  })

  const rooms = state.rooms.map((room) =>
    room.occupantIds.length === 0
      ? room
      : assertRoomInvariants({ ...room, occupantIds: [] }),
  )

  const { counters } = kpiTotals
  log = [
    ...log,
    {
      tick,
      level: 'info',
      message: `Cabinet fermé — ${counters.seen} patients vus, ${counters.abandoned} abandons.`,
    },
  ]

  return {
    ...state,
    status: 'ended',
    speed: 0,
    patients,
    queue: createQueue(),
    staff,
    rooms,
    consultations: [],
    phaseEndsAt: {},
    activeEvents: [],
    pendingEvents: [],
    resilience: finalizeResilience(state.resilience, tick),
    kpiTotals,
    log,
    ...runtimeSnapshot(runtime),
  }
}

/**
 * Applique une action du joueur à l'état de la journée.
 *
 * Les actions invalides lèvent `InvariantError` : la couche moteur les intercepte
 * pour ne jamais corrompre la partie.
 */
export function applyDayAction(
  state: DayState,
  action: Action,
  config: DayConfig = DAY_CONFIG,
): DayState {
  switch (action.type) {
    case 'startDay':
      return startDay(state, config)

    case 'endDay':
      return closeDay(state, config)

    case 'pause':
      if (state.status !== 'running') return state
      return { ...state, status: 'paused', speed: 0 }

    case 'resume':
      if (state.status !== 'paused') return state
      return { ...state, status: 'running', speed: 1 }

    case 'setSpeed': {
      if (!isSpeed(action.speed)) {
        throw new InvariantError(`Vitesse invalide : ${String(action.speed)}`)
      }
      if (state.status === 'briefing' || state.status === 'ended') return state
      return {
        ...state,
        status: action.speed === 0 ? 'paused' : 'running',
        speed: action.speed,
      }
    }

    case 'assignPatient': {
      assertActive(state)
      const patient = findPatient(state.patients, action.patientId)
      if (patient.phase !== 'waiting') {
        throw new InvariantError(
          `Seul un patient en attente peut être affecté (état : ${patient.phase}).`,
        )
      }

      const member = state.staff.find((item) => item.id === action.staffId)
      if (member === undefined) {
        throw new InvariantError(`Professionnel introuvable : ${action.staffId}`)
      }
      if (!config.allowedRoles[patient.motive].includes(member.role)) {
        throw new InvariantError(
          `Le rôle ${member.role} ne peut pas prendre en charge le motif ${patient.motive}.`,
        )
      }
      if (!canTakePatient(member)) {
        throw new InvariantError(`Le professionnel ${member.id} n'est pas disponible.`)
      }
      if (
        patient.requiresEquipment !== undefined &&
        !hasOperationalEquipment(state.equipment, patient.requiresEquipment)
      ) {
        throw new InvariantError(
          `Équipement indisponible pour le patient ${patient.id} : ${patient.requiresEquipment}.`,
        )
      }

      let room: Room | undefined
      if (action.roomId !== undefined) {
        room = state.rooms.find((item) => item.id === action.roomId)
        if (room === undefined) {
          throw new InvariantError(`Salle introuvable : ${action.roomId}`)
        }
      } else {
        room = findRoomFor(state.rooms, member, patient, config)
      }
      if (room === undefined || !canAdmit(room)) {
        throw new InvariantError(`Aucune salle disponible pour ${member.name}.`)
      }

      const vagueGrippe = state.activeEvents.some(
        (event) => event.kind === 'vague_grippe',
      )
      const started = startConsultation({
        patient,
        staff: member,
        room,
        tick: state.tick,
        extraDurationMinutes: vagueGrippe
          ? config.events.vagueGrippe.consultationExtraMinutes
          : undefined,
      })

      let queue = removeFromQueue(state.queue, patient.id)
      let rooms = state.rooms.map((item) =>
        item.id === started.room.id ? started.room : item,
      )
      const waitingRoom = rooms.find((item) => item.kind === 'salle_attente')
      if (waitingRoom !== undefined && waitingRoom.occupantIds.includes(patient.id)) {
        const discharged = dischargePatient(waitingRoom, patient.id)
        rooms = rooms.map((item) => (item.id === discharged.id ? discharged : item))
      }

      const patients = state.patients.map((item) =>
        item.id === started.patient.id ? started.patient : item,
      )
      const staff = state.staff.map((item) =>
        item.id === started.staff.id ? started.staff : item,
      )
      const phaseEndsAt = { ...state.phaseEndsAt }
      delete phaseEndsAt[patient.id]
      queue = { ...queue }

      return {
        ...state,
        patients,
        queue,
        staff,
        rooms,
        consultations: [...state.consultations, started.consultation],
        phaseEndsAt,
        log: [
          ...state.log,
          {
            tick: state.tick,
            level: 'info',
            message: `${member.name} prend en charge un patient (${patient.motive}).`,
          },
        ],
      }
    }

    case 'reprioritize': {
      assertActive(state)
      const position = action.position
      if (!isPriority(position)) {
        throw new InvariantError(`Position de priorité invalide : ${position}`)
      }
      const queue = reprioritize(state.queue, action.patientId, position)
      const updated = queue.entries.find(
        (entry) => entry.patient.id === action.patientId,
      )
      if (updated === undefined) {
        throw new InvariantError(`Patient introuvable dans la file : ${action.patientId}`)
      }
      return {
        ...state,
        queue,
        patients: state.patients.map((item) =>
          item.id === updated.patient.id ? updated.patient : item,
        ),
      }
    }

    case 'reschedulePatient': {
      assertActive(state)
      const patient = findPatient(state.patients, action.patientId)
      if (
        patient.phase !== 'waiting' &&
        patient.phase !== 'reception' &&
        patient.phase !== 'arriving'
      ) {
        throw new InvariantError(
          `Seul un patient en attente peut être reporté (état : ${patient.phase}).`,
        )
      }

      let queue = state.queue
      let rooms = state.rooms
      if (patient.phase === 'waiting') {
        queue = removeFromQueue(queue, patient.id)
        const waitingRoom = rooms.find(
          (room) =>
            room.kind === 'salle_attente' && room.occupantIds.includes(patient.id),
        )
        if (waitingRoom !== undefined) {
          const discharged = dischargePatient(waitingRoom, patient.id)
          rooms = rooms.map((room) => (room.id === discharged.id ? discharged : room))
        }
      }

      const left = transitionPatient(patient, 'left')
      const phaseEndsAt = { ...state.phaseEndsAt }
      delete phaseEndsAt[patient.id]

      return {
        ...state,
        patients: state.patients.map((item) =>
          item.id === left.id ? left : item,
        ),
        queue,
        rooms,
        phaseEndsAt,
        kpiTotals: recordKpiAbandon(state.kpiTotals, patient.waitedMinutes),
        reputation: Math.max(0, state.reputation - config.reschedule.reputationLoss),
        log: [
          ...state.log,
          {
            tick: state.tick,
            level: 'warn',
            message: `Patient reporté (${patient.motive}) : -${config.reschedule.reputationLoss} réputation.`,
          },
        ],
      }
    }

    case 'openRoom': {
      assertActive(state)
      const room = state.rooms.find((item) => item.id === action.roomId)
      if (room === undefined) {
        throw new InvariantError(`Salle introuvable : ${action.roomId}`)
      }
      const opened = openRoomEntity(room)
      return {
        ...state,
        rooms: state.rooms.map((item) => (item.id === opened.id ? opened : item)),
        log: [
          ...state.log,
          { tick: state.tick, level: 'info', message: `Salle ${room.id} ouverte.` },
        ],
      }
    }

    case 'closeRoom': {
      assertActive(state)
      const room = state.rooms.find((item) => item.id === action.roomId)
      if (room === undefined) {
        throw new InvariantError(`Salle introuvable : ${action.roomId}`)
      }
      const closed = closeRoomEntity(room)
      return {
        ...state,
        rooms: state.rooms.map((item) => (item.id === closed.id ? closed : item)),
        log: [
          ...state.log,
          { tick: state.tick, level: 'info', message: `Salle ${room.id} fermée.` },
        ],
      }
    }

    case 'repairEquipment': {
      assertActive(state)
      const item = state.equipment.find(
        (equipmentItem) => equipmentItem.id === action.equipmentId,
      )
      if (item === undefined) {
        throw new InvariantError(`Équipement introuvable : ${action.equipmentId}`)
      }
      if (item.operational) {
        throw new InvariantError(`L'équipement ${item.id} est déjà opérationnel.`)
      }
      // Une réparation payante prend `repairDelayMinutes` ; elle peut accélérer
      // une remise en service automatique plus lointaine, mais pas être payée
      // deux fois pour un délai déjà plus court.
      const repairEndsAtTick = state.tick + config.repairDelayMinutes
      if (
        item.repairEndsAtTick !== undefined &&
        item.repairEndsAtTick <= repairEndsAtTick
      ) {
        throw new InvariantError(
          `Une réparation est déjà planifiée pour ${item.id} au tick ${item.repairEndsAtTick}.`,
        )
      }
      const scheduled = scheduleEquipmentRepair(item, repairEndsAtTick)
      return {
        ...state,
        equipment: state.equipment.map((equipmentItem) =>
          equipmentItem.id === scheduled.id ? scheduled : equipmentItem,
        ),
        activeEvents: state.activeEvents.map((event) =>
          event.kind === 'panne_equipement' && event.equipmentId === scheduled.id
            ? { ...event, endsAtTick: repairEndsAtTick }
            : event,
        ),
        kpiTotals: setKpiFinances(
          state.kpiTotals,
          state.kpiTotals.cash - config.repairCost,
          state.kpiTotals.dayResult - config.repairCost,
        ),
        emergencySpend: state.emergencySpend + config.repairCost,
        log: [
          ...state.log,
          {
            tick: state.tick,
            level: 'info',
            message: `Réparation de ${item.id} planifiée (${config.repairCost / 100} €, ${config.repairDelayMinutes} min).`,
          },
        ],
      }
    }

    case 'callBackup': {
      assertActive(state)
      if (!STAFF_ROLES.includes(action.role)) {
        throw new InvariantError(`Rôle invalide pour un renfort : ${String(action.role)}`)
      }
      const runtime = runtimeOf(state)
      const backup = createStaff({
        id: runtime.ids.next('staff'),
        name: `Renfort (${action.role})`,
        role: action.role,
        competence: config.backup.competence,
        speed: config.backup.speed,
        shiftEndsAt: DAY_LENGTH_TICKS,
      })
      return {
        ...state,
        staff: [...state.staff, backup],
        kpiTotals: setKpiFinances(
          state.kpiTotals,
          state.kpiTotals.cash - config.backupCost,
          state.kpiTotals.dayResult - config.backupCost,
        ),
        emergencySpend: state.emergencySpend + config.backupCost,
        log: [
          ...state.log,
          {
            tick: state.tick,
            level: 'info',
            message: `Renfort ${action.role} appelé (${config.backupCost / 100} €).`,
          },
        ],
        ...runtimeSnapshot(runtime),
      }
    }

    case 'nextDay':
    case 'replayDay': {
      throw new InvariantError(
        'Le cycle de la campagne (journée suivante ou rejeu) relève de la campagne, pas de la journée isolée.',
      )
    }

    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}

/** Identifiants de professionnels (pour les tests et l'affichage des renforts). */
export function staffIds(state: DayState): readonly StaffId[] {
  return state.staff.map((member) => member.id)
}

/** Salles occupées à un instant donné, pour le diagnostic. */
export function occupiedRoomIds(state: DayState): readonly RoomId[] {
  return state.rooms
    .filter((room) => room.occupantIds.length > 0)
    .map((room) => room.id)
}
