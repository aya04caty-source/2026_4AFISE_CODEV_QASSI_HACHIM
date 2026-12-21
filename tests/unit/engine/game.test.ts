import { describe, expect, it } from 'vitest'
import { DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { createGameEngine, type GameStorage } from '@/engine/game'

const SEED = 20261220

function playStarted(engine: ReturnType<typeof createGameEngine>): void {
  engine.dispatch({ type: 'startDay' })
  for (let guard = 0; guard < DAY_LENGTH_TICKS; guard += 1) {
    const snapshot = engine.getSnapshot()
    if (snapshot.status !== 'running') break
    engine.advance(1)
  }
}

describe('moteur de jeu — store Zustand (M7)', () => {
  it('démarre en briefing et publie le Snapshot du domaine', () => {
    const engine = createGameEngine({ seed: SEED })
    const state = engine.store.getState()

    expect(state.error).toBeNull()
    expect(state.snapshot.status).toBe('briefing')
    expect(state.snapshot.seed).toBe(SEED)
    expect(state.snapshot.day).toBe(1)
    expect(state.snapshot.speed).toBe(0)
  })

  it('démarre la journée et expose l’événement médecin en retard', () => {
    const engine = createGameEngine({ seed: SEED })
    const snapshot = engine.dispatch({ type: 'startDay' })

    expect(snapshot.status).toBe('running')
    expect(snapshot.speed).toBe(1)
    expect(snapshot.activeEvents[0]?.kind).toBe('retard_medecin')
    expect(engine.store.getState().error).toBeNull()
  })

  it('capture une action refusée sans modifier le Snapshot courant', () => {
    const engine = createGameEngine({ seed: SEED })
    engine.dispatch({ type: 'startDay' })
    const before = engine.getSnapshot()

    const after = engine.dispatch({
      type: 'assignPatient',
      patientId: 'absent',
      staffId: 'dr-2',
    })

    expect(after).toBe(before)
    expect(engine.getSnapshot()).toBe(before)
    expect(engine.store.getState().error).toContain('Patient introuvable')

    engine.dispatch({ type: 'pause' })
    expect(engine.store.getState().error).toBeNull()
  })

  it('n’avance pas hors de l’état running et avance d’un tick en running', () => {
    const engine = createGameEngine({ seed: SEED })
    expect(engine.advance(10).tick).toBe(0)

    engine.dispatch({ type: 'startDay' })
    expect(engine.advance(10).tick).toBe(10)

    engine.dispatch({ type: 'pause' })
    expect(engine.advance(10).tick).toBe(10)
    expect(engine.advance(-1).tick).toBe(10)
  })

  it('rejoue la même graine à l’identique et change de résultat avec une autre graine', () => {
    const first = createGameEngine({ seed: SEED })
    playStarted(first)

    const replayed = createGameEngine({ seed: SEED })
    playStarted(replayed)

    expect(JSON.stringify(replayed.getSnapshot())).toBe(
      JSON.stringify(first.getSnapshot()),
    )

    const other = createGameEngine({ seed: SEED + 1 })
    playStarted(other)
    expect(JSON.stringify(other.getSnapshot())).not.toBe(
      JSON.stringify(first.getSnapshot()),
    )
  })

  it('réinitialise avec la graine demandée et efface l’erreur', () => {
    const engine = createGameEngine({ seed: SEED })
    engine.dispatch({ type: 'endDay' })
    expect(engine.store.getState().error).not.toBeNull()

    const reset = engine.reset({ seed: 42, day: 2 })

    expect(reset.status).toBe('briefing')
    expect(reset.seed).toBe(42)
    expect(reset.day).toBe(2)
    expect(engine.store.getState().error).toBeNull()
  })

  it('enchaîne les journées de campagne via nextDay et transmet l’état', () => {
    const engine = createGameEngine({ seed: SEED })
    engine.dispatch({ type: 'startDay' })
    const ended = engine.dispatch({ type: 'endDay' })
    expect(ended.campaign?.history).toHaveLength(1)

    const next = engine.dispatch({ type: 'nextDay' })
    expect(next.day).toBe(2)
    expect(next.status).toBe('briefing')
    expect(next.campaign?.day).toBe(2)
    expect(next.campaign?.history).toHaveLength(1)
    expect(next.kpis.cash).toBe(ended.kpis.cash)
    expect(engine.store.getState().error).toBeNull()
  })

  it('rejoue la journée sans effacer l’historique de campagne', () => {
    const engine = createGameEngine({ seed: SEED })
    engine.dispatch({ type: 'startDay' })
    const ended = engine.dispatch({ type: 'endDay' })
    const history = ended.campaign?.history ?? []

    const replayed = engine.dispatch({ type: 'replayDay' })
    expect(replayed.status).toBe('briefing')
    expect(replayed.campaign?.replaying).toBe(true)
    expect(replayed.campaign?.history).toEqual(history)

    engine.dispatch({ type: 'startDay' })
    const replayEnded = engine.dispatch({ type: 'endDay' })
    expect(replayEnded.campaign?.history).toEqual(history)

    const next = engine.dispatch({ type: 'nextDay' })
    expect(next.status).toBe('briefing')
    expect(next.day).toBe(2)
    expect(engine.store.getState().error).toBeNull()
  })

  it('capture une action de campagne refusée sans modifier le Snapshot', () => {
    const engine = createGameEngine({ seed: SEED })
    const before = engine.getSnapshot()

    const after = engine.dispatch({ type: 'nextDay' })
    expect(after).toBe(before)
    expect(engine.store.getState().error).toContain('journée en cours')
  })

  it('sauvegarde et restaure une campagne via le stockage injecté', () => {
    const memory = new Map<string, string>()
    const storage: GameStorage = {
      load: () => memory.get('campaign') ?? null,
      save: (value) => {
        memory.set('campaign', value)
      },
    }

    const first = createGameEngine({ seed: SEED, storage })
    first.dispatch({ type: 'startDay' })
    first.dispatch({ type: 'endDay' })
    first.dispatch({ type: 'nextDay' })
    const expected = first.getSnapshot()

    const restored = createGameEngine({ seed: 1, storage })
    expect(restored.getSnapshot().day).toBe(1)
    expect(restored.restoreSaved()).toBe(true)
    expect(JSON.stringify(restored.getSnapshot())).toBe(JSON.stringify(expected))

    memory.set('campaign', '{corrompu')
    const corrupted = createGameEngine({ seed: 1, storage })
    expect(corrupted.restoreSaved()).toBe(false)
    expect(corrupted.getSnapshot().day).toBe(1)
  })
})
