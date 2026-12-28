'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Action, Speed } from '@/domain/contracts'
import { gameEngine, useGameStore } from '@/engine/store'
import { CabinetCanvas } from '@/ui/canvas/CabinetCanvas'
import { formatClock, ticksPerSecond } from '@/ui/format'
import { SidePanel } from '@/ui/hud/SidePanel'

const SPEEDS: readonly Speed[] = [1, 2, 4]

/**
 * Écran de jeu (M7).
 *
 * La source d'état est le moteur réel (`src/engine/`) : ce composant lit le
 * `Snapshot` publié par le store et n'émet que des `Action`. La boucle à pas
 * fixe accumule le temps réel puis avance d'un nombre entier de ticks ; sa
 * cadence suit `Snapshot.speed`, jamais la durée d'une frame.
 */
export function GameShell() {
  const snapshot = useGameStore((state) => state.snapshot)
  const error = useGameStore((state) => state.error)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const dispatch = useCallback((action: Action) => {
    gameEngine.dispatch(action)
  }, [])

  // Restaure la campagne sauvegardée après le montage (évite tout écart d'hydratation).
  useEffect(() => {
    gameEngine.restoreSaved()
  }, [])

  // Boucle à pas fixe : la simulation ne dépend jamais de la durée d'une frame.
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let accumulator = 0

    const loop = (now: number) => {
      const delta = Math.min(0.5, (now - last) / 1000)
      last = now

      const current = gameEngine.getSnapshot()
      const rate = current.status === 'running' ? ticksPerSecond(current.speed) : 0
      if (rate > 0) {
        accumulator += delta * rate
        const ticks = Math.floor(accumulator)
        if (ticks > 0) {
          accumulator -= ticks
          gameEngine.advance(ticks)
        }
      } else {
        accumulator = 0
      }

      frame = requestAnimationFrame(loop)
    }

    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  // Raccourcis clavier du PRD §4
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const status = gameEngine.getSnapshot().status
      if (status !== 'running' && status !== 'paused') return

      if (event.code === 'Space') {
        event.preventDefault()
        gameEngine.dispatch({ type: status === 'paused' ? 'resume' : 'pause' })
        return
      }
      if (event.key === '1') gameEngine.dispatch({ type: 'setSpeed', speed: 1 })
      if (event.key === '2') gameEngine.dispatch({ type: 'setSpeed', speed: 2 })
      if (event.key === '4') gameEngine.dispatch({ type: 'setSpeed', speed: 4 })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const ended = snapshot.status === 'ended'
  const active = snapshot.status === 'running' || snapshot.status === 'paused'
  const paused = snapshot.status === 'paused' || snapshot.speed === 0

  const selected = useMemo(
    () => snapshot.patients.find((patient) => patient.id === selectedId) ?? null,
    [snapshot.patients, selectedId],
  )

  const replay = useCallback(() => {
    setSelectedId(null)
    gameEngine.dispatch({ type: 'replayDay' })
  }, [])

  const newSeed = useCallback(() => {
    setSelectedId(null)
    gameEngine.reset({ seed: snapshot.seed + 1, day: 1 })
  }, [snapshot.seed])

  const selectDay = useCallback(
    (day: number) => {
      setSelectedId(null)
      gameEngine.reset({ seed: snapshot.seed, day })
    },
    [snapshot.seed],
  )

  return (
    <div className="shell" data-testid="game-shell" data-status={snapshot.status}>
      <header className="topbar">
        <div className="brand">
          Clinique <span>sous pression</span>
        </div>

        <div className="clock">
          <strong>{formatClock(snapshot.minutesOfDay)}</strong>
          <small>
            Journée {snapshot.day} · tick {snapshot.tick}
          </small>
        </div>

        <div className="spacer" />

        <div className="speeds">
          <button
            type="button"
            data-testid="pause"
            disabled={!active}
            onClick={() => dispatch({ type: paused ? 'resume' : 'pause' })}
            data-active={paused && active}
            title="Pause (Espace)"
          >
            {paused && active ? '▶' : '❚❚'}
          </button>
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              data-testid={`speed-${value}`}
              disabled={!active}
              onClick={() => dispatch({ type: 'setSpeed', speed: value })}
              data-active={!paused && snapshot.speed === value}
              title={`Vitesse ×${value} (touche ${value})`}
            >
              ×{value}
            </button>
          ))}
          <button
            type="button"
            data-testid="end-day"
            disabled={!active}
            onClick={() => dispatch({ type: 'endDay' })}
            title="Fermer le cabinet et afficher le bilan"
          >
            Fermer la journée
          </button>
          <button type="button" data-testid="replay" onClick={replay} title="Rejouer la même graine">
            Rejouer
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="canvas-wrap">
          <CabinetCanvas snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
        <SidePanel
          snapshot={snapshot}
          selected={selected}
          error={error}
          onSelect={setSelectedId}
          onDispatch={dispatch}
          onReplay={replay}
          onNewSeed={newSeed}
          onSelectDay={selectDay}
        />
      </main>

      <footer className="footer">
        <span className="badge">Priorité</span>
        <span>
          <span style={{ color: '#ef4444' }}>●</span> urgente ·{' '}
          <span style={{ color: '#f97316' }}>●</span> élevée ·{' '}
          <span style={{ color: '#eab308' }}>●</span> normale ·{' '}
          <span style={{ color: '#22c55e' }}>●</span> faible
        </span>
        <div className="spacer" />
        <span data-testid="footer-status">
          {snapshot.status === 'briefing'
            ? snapshot.campaign?.replaying
              ? 'Rejeu libre — le résultat ne comptera pas pour la campagne.'
              : 'Prêt à démarrer — lancez la journée depuis le briefing.'
            : ended
              ? snapshot.campaign?.replaying
                ? 'Rejeu libre terminé — la première réussite de la journée reste celle qui compte.'
                : snapshot.campaign?.status === 'failed'
                  ? 'Campagne échouée — consultez l’explication et rejouez la journée.'
                  : snapshot.campaign?.status === 'completed'
                    ? 'Campagne terminée — consultez la note finale.'
                    : 'Journée terminée — consultez le bilan et l’IPC.'
              : `Moteur réel · graine ${snapshot.seed}${paused ? ' · en pause' : ''}`}
        </span>
      </footer>
    </div>
  )
}
