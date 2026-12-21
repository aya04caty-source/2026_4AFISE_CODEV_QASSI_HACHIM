import { describe, expect, it } from 'vitest'
import type { CampaignDayView } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { DAY_CONFIG } from '@/domain/systems/day.config'
import type { DayState } from '@/domain/systems/day'
import { setKpiFinances } from '@/domain/score/kpis'
import {
  advanceCampaign,
  applyCampaignAction,
  buildCampaignSnapshot,
  buildDayCarryOver,
  computeProgressionBonus,
  createCampaign,
  createCampaignSimulation,
  deriveDayStreamSeed,
  deserializeCampaignState,
  detectCampaignFailure,
  finalizeCampaignDay,
  nextCampaignDay,
  replayCampaignDay,
  serializeCampaignState,
  type CampaignState,
} from '@/domain/systems/campaign'
import { CAMPAIGN_CONFIG } from '@/domain/systems/campaign.config'

const SEED = 20261221

function withDay(
  state: CampaignState,
  patch: (day: DayState) => DayState,
): CampaignState {
  return { ...state, dayState: patch(state.dayState) }
}

function withKpis(
  day: DayState,
  options: {
    readonly cash?: number
    readonly seen?: number
    readonly errors?: number
    readonly majorNonConformities?: number
  },
): DayState {
  const seen = options.seen ?? day.kpiTotals.counters.seen
  let totals = setKpiFinances(
    day.kpiTotals,
    options.cash ?? day.kpiTotals.cash,
    0,
  )
  totals = {
    ...totals,
    counters: {
      ...totals.counters,
      arrived: Math.max(totals.counters.arrived, seen),
      seen,
    },
    errors: options.errors ?? totals.errors,
  }
  return {
    ...day,
    status: 'ended',
    kpiTotals: totals,
    majorNonConformities: options.majorNonConformities ?? day.majorNonConformities,
  }
}

function withFatigue(day: DayState, fatigue: Readonly<Record<string, number>>): DayState {
  return {
    ...day,
    staff: day.staff.map((member) => {
      const value = fatigue[member.id]
      return value === undefined ? member : { ...member, fatigue: value }
    }),
  }
}

function withBrokenEquipment(
  day: DayState,
  id: string,
  repairEndsAtTick: number,
): DayState {
  return {
    ...day,
    equipment: day.equipment.map((item) =>
      item.id === id ? { ...item, operational: false, repairEndsAtTick } : item,
    ),
  }
}

function dayRecord(day: number, ipc: number): CampaignDayView {
  return {
    day,
    ipc,
    grade: 'B',
    title: 'chef_orchestre',
    cash: 1_000_000,
    reputation: 50,
    errorRate: 0,
    patientsSeen: 10,
    patientsAbandoned: 0,
  }
}

function endedDay1(mutator?: (day: DayState) => DayState): CampaignState {
  const campaign = createCampaign(SEED)
  return withDay(campaign, (day) => {
    const started = { ...day, status: 'running' as const }
    const ended = mutator === undefined ? started : mutator(started)
    return { ...ended, status: 'ended' }
  })
}

describe('campagne — création et progression (M9)', () => {
  it('expose une campagne de cinq journées en briefing via le Snapshot', () => {
    const simulation = createCampaignSimulation(SEED)
    const snapshot = simulation.getSnapshot()

    expect(snapshot.day).toBe(1)
    expect(snapshot.status).toBe('briefing')
    expect(snapshot.campaign?.day).toBe(1)
    expect(snapshot.campaign?.dayCount).toBe(5)
    expect(snapshot.campaign?.status).toBe('in_progress')
    expect(snapshot.campaign?.history).toEqual([])
    expect(snapshot.campaign?.replaying).toBe(false)
    expect(snapshot.campaign?.averageScore).toBeNull()
    expect(snapshot.campaign?.progressionBonus).toBe(0)
    expect(snapshot.campaign?.finalScore).toBeNull()
  })

  it('enchaîne les cinq journées et calcule la note finale', () => {
    const simulation = createCampaignSimulation(SEED)

    for (let day = 1; day <= 5; day += 1) {
      const started = simulation.dispatch({ type: 'startDay' })
      expect(started.day).toBe(day)
      const ended = simulation.dispatch({ type: 'endDay' })
      expect(ended.status).toBe('ended')
      expect(ended.campaign?.day).toBe(day)
      expect(ended.campaign?.history).toHaveLength(day)
      expect(ended.campaign?.history.map((item) => item.day)).toEqual(
        Array.from({ length: day }, (_, index) => index + 1),
      )

      if (day < 5) {
        expect(ended.campaign?.status).toBe('in_progress')
        const next = simulation.dispatch({ type: 'nextDay' })
        expect(next.day).toBe(day + 1)
        expect(next.status).toBe('briefing')
        expect(next.campaign?.history).toHaveLength(day)
      } else {
        expect(ended.campaign?.status).toBe('completed')
        const history = ended.campaign?.history ?? []
        const average = history.reduce((sum, item) => sum + item.ipc, 0) / history.length
        expect(ended.campaign?.averageScore).toBe(Math.round(average * 10) / 10)
        expect(ended.campaign?.progressionBonus).toBe(0)
        expect(ended.campaign?.finalScore).toBe(ended.campaign?.averageScore)
      }
    }
  })

  it('transmet trésorerie, réputation, fatigue, absence et équipement cassé', () => {
    const campaign = endedDay1((day) => {
      let next: DayState = { ...withKpis(day, { cash: 777_777 }), tick: 100, reputation: 42 }
      next = withFatigue(next, { 'dr-1': 85, 'dr-2': 35 })
      next = withBrokenEquipment(next, 'ecg-1', 130)
      return next
    })
    const finalized = finalizeCampaignDay(campaign)
    expect(finalized.status).toBe('in_progress')
    expect(finalized.resignedStaffIds).toEqual(['dr-1'])
    expect(finalized.history).toHaveLength(1)

    const next = nextCampaignDay(finalized)
    expect(next.dayState.day).toBe(2)
    expect(next.dayState.status).toBe('briefing')
    expect(next.dayState.kpiTotals.cash).toBe(777_777)
    expect(next.dayState.reputation).toBe(42)
    expect(next.dayState.staff.map((member) => member.id)).not.toContain('dr-1')
    expect(next.dayState.staff).toHaveLength(4)
    expect(next.dayState.staff.find((member) => member.id === 'dr-2')?.fatigue).toBe(35)
    const ecg = next.dayState.equipment.find((item) => item.id === 'ecg-1')
    expect(ecg?.operational).toBe(false)
    expect(ecg?.repairEndsAtTick).toBe(30)
    expect(next.dayState.equipment.find((item) => item.id === 'echo-1')?.operational).toBe(
      true,
    )

    const snapshot = buildCampaignSnapshot(next)
    expect(snapshot.day).toBe(2)
    expect(snapshot.campaign?.cash).toBe(777_777)
    expect(snapshot.campaign?.reputation).toBe(42)
    expect(snapshot.campaign?.history).toHaveLength(1)
  })

  it('décorrèle les flux PRNG des journées tout en restant reproductible', () => {
    expect(deriveDayStreamSeed(SEED, 1)).toBe(SEED)
    expect(deriveDayStreamSeed(SEED, 2)).not.toBe(SEED)
    expect(deriveDayStreamSeed(SEED, 2)).toBe(deriveDayStreamSeed(SEED, 2))
  })

  it('produit le même état pour la même graine et les mêmes actions', () => {
    const first = createCampaignSimulation(SEED)
    const second = createCampaignSimulation(SEED)
    const actions = [
      { type: 'startDay' as const },
      { type: 'pause' as const },
      { type: 'resume' as const },
      { type: 'endDay' as const },
      { type: 'nextDay' as const },
      { type: 'startDay' as const },
    ]
    for (const action of actions) {
      const left = first.dispatch(action)
      const right = second.dispatch(action)
      expect(JSON.stringify(right)).toBe(JSON.stringify(left))
    }
    expect(first.advance(15).tick).toBe(15)
    expect(second.advance(15).tick).toBe(15)
    expect(JSON.stringify(second.getSnapshot())).toBe(
      JSON.stringify(first.getSnapshot()),
    )
  })
})

describe('campagne — rejeu et première réussite (M9)', () => {
  it('restaure le point de départ de la journée après un échec', () => {
    const failed = finalizeCampaignDay(
      endedDay1((day) =>
        withFatigue(day, { 'dr-1': 80, 'dr-2': 80 }),
      ),
    )
    expect(failed.status).toBe('failed')
    expect(failed.failure?.kind).toBe('effondrement_equipe')
    expect(failed.history).toHaveLength(0)
    expect(failed.resignedStaffIds).toHaveLength(2)

    const replayed = replayCampaignDay(failed, CAMPAIGN_CONFIG)
    expect(replayed.status).toBe('in_progress')
    expect(replayed.failure).toBeUndefined()
    expect(replayed.history).toHaveLength(0)
    expect(replayed.resignedStaffIds).toHaveLength(0)
    expect(replayed.dayState.day).toBe(1)
    expect(replayed.dayState.status).toBe('briefing')
    expect(replayed.dayState.staff).toHaveLength(5)
    expect(replayed.dayState.staff.every((member) => member.fatigue === 0)).toBe(true)

    const snapshot = buildCampaignSnapshot(
      applyCampaignAction(failed, { type: 'replayDay' }),
    )
    expect(snapshot.status).toBe('briefing')
    expect(snapshot.campaign?.status).toBe('in_progress')
    expect(snapshot.campaign?.failure).toBeUndefined()
  })

  it('ne retient que la première réussite quand une journée déjà réussie est rejouée', () => {
    let state = createCampaign(SEED)
    state = applyCampaignAction(state, { type: 'startDay' })
    state = applyCampaignAction(state, { type: 'endDay' })
    const firstRecord = state.history[0]
    const firstEnded = state.dayState
    expect(state.history).toHaveLength(1)
    expect(firstEnded.status).toBe('ended')

    state = applyCampaignAction(state, { type: 'replayDay' })
    expect(state.replaying).toBe(true)
    expect(state.dayState.status).toBe('briefing')
    expect(state.history).toEqual([firstRecord])

    state = applyCampaignAction(state, { type: 'startDay' })
    state = applyCampaignAction(state, { type: 'callBackup', role: 'secretaire' })
    state = applyCampaignAction(state, { type: 'endDay' })
    expect(state.dayState.status).toBe('ended')
    expect(state.dayState.kpiTotals.cash).toBe(
      firstEnded.kpiTotals.cash - DAY_CONFIG.backupCost,
    )
    expect(state.history).toEqual([firstRecord])

    const duringReplay = buildCampaignSnapshot(state)
    expect(duringReplay.campaign?.replaying).toBe(true)
    expect(duringReplay.campaign?.history).toEqual([firstRecord])

    const next = applyCampaignAction(state, { type: 'nextDay' })
    expect(next.replaying).toBe(false)
    expect(next.dayState.day).toBe(2)
    expect(next.dayState.kpiTotals.cash).toBe(firstEnded.kpiTotals.cash)
    expect(next.history).toEqual([firstRecord])
  })

  it('refuse une journée suivante avant la fin ou après la campagne', () => {
    const campaign = createCampaign(SEED)
    expect(() => nextCampaignDay(campaign)).toThrow(InvariantError)

    let completed = createCampaign(SEED, { startDay: 5 })
    completed = applyCampaignAction(completed, { type: 'startDay' })
    completed = applyCampaignAction(completed, { type: 'endDay' })
    expect(completed.status).toBe('completed')
    expect(() => nextCampaignDay(completed)).toThrow(InvariantError)
    expect(() => applyCampaignAction(completed, { type: 'pause' })).toThrow(
      InvariantError,
    )
  })
})

describe('campagne — états d’échec (M9)', () => {
  it('applique les seuils du PRD §6.4 dans leur ordre de priorité', () => {
    const base = {
      cash: 0,
      resignations: 0,
      errorStreak: 0,
      majorNonConformities: 0,
    }
    expect(detectCampaignFailure(base)).toBeUndefined()
    expect(detectCampaignFailure({ ...base, cash: -500_000 })).toBeUndefined()
    expect(detectCampaignFailure({ ...base, cash: -500_001 })?.kind).toBe('faillite')
    expect(detectCampaignFailure({ ...base, resignations: 1 })).toBeUndefined()
    expect(detectCampaignFailure({ ...base, resignations: 2 })?.kind).toBe(
      'effondrement_equipe',
    )
    expect(detectCampaignFailure({ ...base, errorStreak: 1 })).toBeUndefined()
    expect(detectCampaignFailure({ ...base, errorStreak: 2 })?.kind).toBe('scandale')
    expect(detectCampaignFailure({ ...base, majorNonConformities: 2 })).toBeUndefined()
    expect(
      detectCampaignFailure({ ...base, majorNonConformities: 3 })?.kind,
    ).toBe('retrait_agrement')
    expect(
      detectCampaignFailure({
        cash: -500_001,
        resignations: 2,
        errorStreak: 2,
        majorNonConformities: 3,
      })?.kind,
    ).toBe('faillite')
    for (const kind of [
      'faillite',
      'effondrement_equipe',
      'scandale',
      'retrait_agrement',
    ] as const) {
      expect(CAMPAIGN_CONFIG.failureMessages[kind].length).toBeGreaterThan(10)
    }
  })

  it('déclenche la faillite dès que la trésorerie passe sous −5 000 €', () => {
    let state = createCampaign(SEED)
    state = applyCampaignAction(state, { type: 'startDay' })
    state = withDay(state, (day) => ({
      ...day,
      kpiTotals: setKpiFinances(day.kpiTotals, -500_001, 0),
    }))

    const failed = advanceCampaign(state, 1)
    expect(failed.status).toBe('failed')
    expect(failed.failure?.kind).toBe('faillite')
    expect(failed.dayState.status).toBe('running')
    const snapshot = buildCampaignSnapshot(failed)
    expect(snapshot.status).toBe('ended')
    expect(snapshot.speed).toBe(0)
    expect(snapshot.campaign?.failure?.explanation).toContain('trésorerie')

    expect(() => advanceCampaign(failed, 1)).not.toThrow()
    expect(advanceCampaign(failed, 1).status).toBe('failed')
    expect(() => applyCampaignAction(failed, { type: 'pause' })).toThrow(InvariantError)
  })

  it('déclenche le scandale après deux journées consécutives au-dessus de 15 %', () => {
    let state = endedDay1((day) => withKpis(day, { seen: 10, errors: 2 }))
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('in_progress')
    expect(state.errorStreak).toBe(1)

    // Exactement 15 % ne compte pas comme dépassement et remet la série à zéro.
    state = withDay(nextCampaignDay(state), (day) => withKpis(day, { seen: 20, errors: 3 }))
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('in_progress')
    expect(state.errorStreak).toBe(0)

    state = withDay(nextCampaignDay(state), (day) => withKpis(day, { seen: 10, errors: 2 }))
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('in_progress')
    expect(state.errorStreak).toBe(1)

    state = withDay(nextCampaignDay(state), (day) => withKpis(day, { seen: 10, errors: 2 }))
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('failed')
    expect(state.failure?.kind).toBe('scandale')
    expect(state.errorStreak).toBe(2)
    expect(state.history).toHaveLength(3)

    const replayed = replayCampaignDay(state)
    expect(replayed.status).toBe('in_progress')
    expect(replayed.errorStreak).toBe(1)
    expect(replayed.dayState.day).toBe(4)
    expect(replayed.dayState.status).toBe('briefing')
  })

  it('retire l’agrément après trois non-conformités majeures cumulées', () => {
    let state = endedDay1((day) => withKpis(day, { majorNonConformities: 1 }))
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('in_progress')
    expect(state.majorNonConformities).toBe(1)

    state = withDay(nextCampaignDay(state), (day) =>
      withKpis(day, { majorNonConformities: 1 }),
    )
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('in_progress')
    expect(state.majorNonConformities).toBe(2)

    state = withDay(nextCampaignDay(state), (day) =>
      withKpis(day, { majorNonConformities: 1 }),
    )
    state = finalizeCampaignDay(state)
    expect(state.status).toBe('failed')
    expect(state.failure?.kind).toBe('retrait_agrement')
    expect(state.history).toHaveLength(2)

    const snapshot = buildCampaignSnapshot(state)
    expect(snapshot.campaign?.majorNonConformities).toBe(3)
  })

  it('détecte la troisième non-conformité dès le contrôle pendant la journée', () => {
    let state = createCampaign(SEED)
    state = applyCampaignAction(state, { type: 'startDay' })
    state = withDay(state, (day) => ({ ...day, majorNonConformities: 3 }))

    const failed = applyCampaignAction(state, { type: 'pause' })
    expect(failed.status).toBe('failed')
    expect(failed.failure?.kind).toBe('retrait_agrement')
    expect(buildCampaignSnapshot(failed).campaign?.majorNonConformities).toBe(3)
  })
})

describe('campagne — note finale et bonus (M9)', () => {
  it('calcule le bonus de progression borné entre 0 et +5', () => {
    expect(computeProgressionBonus(50, 50)).toBe(0)
    expect(computeProgressionBonus(60, 50)).toBe(0)
    expect(computeProgressionBonus(50, 60)).toBe(2.5)
    expect(computeProgressionBonus(50, 70)).toBe(5)
    expect(computeProgressionBonus(50, 95)).toBe(5)
  })

  it('moyenne les IPC des premières réussites et ajoute le bonus', () => {
    const campaign = createCampaign(SEED)
    const withHistory = (history: readonly CampaignDayView[]): CampaignState => ({
      ...campaign,
      status: 'completed',
      history,
    })

    const passed = buildCampaignSnapshot(
      withHistory([
        dayRecord(1, 50),
        dayRecord(2, 60),
        dayRecord(3, 70),
        dayRecord(4, 80),
        dayRecord(5, 90),
      ]),
    )
    expect(passed.campaign?.averageScore).toBe(70)
    expect(passed.campaign?.progressionBonus).toBe(5)
    expect(passed.campaign?.finalScore).toBe(75)

    const capped = buildCampaignSnapshot(
      withHistory([
        dayRecord(1, 90),
        dayRecord(2, 100),
        dayRecord(3, 100),
        dayRecord(4, 100),
        dayRecord(5, 100),
      ]),
    )
    expect(capped.campaign?.averageScore).toBe(98)
    expect(capped.campaign?.progressionBonus).toBe(2.5)
    expect(capped.campaign?.finalScore).toBe(100)
  })

  it('une seule journée réussie ne produit aucun bonus', () => {
    const state = buildCampaignSnapshot(
      finalizeCampaignDay(endedDay1()),
    )
    expect(state.campaign?.averageScore).toBe(state.campaign?.history[0]?.ipc)
    expect(state.campaign?.progressionBonus).toBe(0)
    expect(state.campaign?.finalScore).toBe(state.campaign?.averageScore)
  })
})

describe('campagne — contraintes internes (M9)', () => {
  it('refuse une action de journée après un échec, sauf le rejeu', () => {
    const failed = finalizeCampaignDay(
      endedDay1((day) => withFatigue(day, { 'dr-1': 85, 'dr-2': 85 })),
    )
    expect(() => applyCampaignAction(failed, { type: 'startDay' })).toThrow(
      InvariantError,
    )
    expect(() => nextCampaignDay(failed)).toThrow(InvariantError)
    expect(() => applyCampaignAction(failed, { type: 'replayDay' })).not.toThrow()
  })

  it('calcule la transmission depuis la première réussite pendant un rejeu', () => {
    let state = createCampaign(SEED)
    state = applyCampaignAction(state, { type: 'startDay' })
    state = applyCampaignAction(state, { type: 'endDay' })
    const carryBefore = buildDayCarryOver(state)

    state = applyCampaignAction(state, { type: 'replayDay' })
    state = applyCampaignAction(state, { type: 'startDay' })
    state = applyCampaignAction(state, { type: 'callBackup', role: 'medecin_generaliste' })
    state = applyCampaignAction(state, { type: 'endDay' })

    expect(buildDayCarryOver(state)).toEqual(carryBefore)
  })

  it('rejette un numéro de journée hors campagne', () => {
    expect(() => createCampaign(SEED, { startDay: 0 })).toThrow(RangeError)
    expect(() => createCampaign(SEED, { startDay: 6 })).toThrow(RangeError)
  })

  it('refuse d’enregistrer une journée non terminée', () => {
    const campaign = createCampaign(SEED)
    expect(() => finalizeCampaignDay(campaign)).toThrow(InvariantError)
  })

  it('rejette un nombre de ticks négatif', () => {
    const campaign = createCampaign(SEED)
    expect(() => advanceCampaign(campaign, -1)).toThrow(RangeError)
  })

  it('sérialise et restaure une campagne sans perte', () => {
    let state = createCampaign(SEED)
    state = applyCampaignAction(state, { type: 'startDay' })
    state = applyCampaignAction(state, { type: 'endDay' })
    state = applyCampaignAction(state, { type: 'nextDay' })

    const serialized = serializeCampaignState(state)
    const restored = deserializeCampaignState(serialized)

    expect(restored).toEqual(state)
    expect(JSON.stringify(buildCampaignSnapshot(restored))).toBe(
      JSON.stringify(buildCampaignSnapshot(state)),
    )
  })

  it('refuse une sauvegarde illisible ou incomplète', () => {
    expect(() => deserializeCampaignState('{pas du json')).toThrow(InvariantError)
    expect(() => deserializeCampaignState('{}')).toThrow(InvariantError)
    expect(() =>
      deserializeCampaignState(
        JSON.stringify({
          seed: SEED,
          status: 'in_progress',
          history: [],
          resignedStaffIds: [],
          majorNonConformities: 0,
          errorStreak: 0,
          replaying: false,
        }),
      ),
    ).toThrow(InvariantError)
  })
})
