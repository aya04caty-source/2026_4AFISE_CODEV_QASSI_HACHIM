'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Speed } from '@/domain/contracts'
import { CabinetCanvas } from '@/ui/canvas/CabinetCanvas'
import { formatClock, ticksPerSecond } from '@/ui/format'
import { SidePanel } from '@/ui/hud/SidePanel'
import { advanceMock } from '@/ui/mock/advanceMock'
import { createMockWorld, type MockWorld } from '@/ui/mock/world'

const BASE_SEED = 20261201
const SPEEDS: readonly Speed[] = [1, 2, 4]

/**
 * Écran de jeu (issues #10 à #13).
 *
 * En M1 la source d'état est le **mock** : la boucle de temps, le rendu et les
 * interactions sont réels ; seule la simulation est temporaire.
 * Au M2, remplacer `advanceMock` par l'appel au moteur (`src/engine/`) suffit :
 * ce composant ne connaît que `Snapshot` et `Speed`.
 */
export function GameShell() {
  const [world, setWorld] = useState<MockWorld>(() => createMockWorld(BASE_SEED))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [speed, setSpeed] = useState<Speed>(1)
  const runRef = useRef(0)

  const speedRef = useRef<Speed>(1)
  useEffect(() => {
    speedRef.current = speed
  }, [speed])

  // Boucle à pas fixe : on accumule le temps réel et on avance d'un nombre
  // entier de ticks. La simulation ne dépend jamais de la durée d'une frame.
  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let accumulator = 0

    const loop = (now: number) => {
      const delta = Math.min(0.5, (now - last) / 1000)
      last = now

      const rate = ticksPerSecond(speedRef.current)
      if (rate > 0) {
        accumulator += delta * rate
        const ticks = Math.floor(accumulator)
        if (ticks > 0) {
          accumulator -= ticks
          setWorld((current) => advanceMock(current, ticks))
        }
      }

      frame = requestAnimationFrame(loop)
    }

    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  // Raccourcis clavier du PRD §4
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        event.preventDefault()
        setSpeed((current) => (current === 0 ? 1 : 0))
        return
      }
      if (event.key === '1') setSpeed(1)
      if (event.key === '2') setSpeed(2)
      if (event.key === '4') setSpeed(4)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const snapshot = world.snapshot
  const ended = snapshot.status === 'ended'

  const selected = useMemo(
    () => snapshot.patients.find((patient) => patient.id === selectedId) ?? null,
    [snapshot.patients, selectedId],
  )

  const restart = () => {
    runRef.current += 1
    setSelectedId(null)
    setSpeed(1)
    setWorld(createMockWorld(BASE_SEED + runRef.current))
  }

  return (
    <div className="shell">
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
            onClick={() => setSpeed(0)}
            data-active={speed === 0}
            title="Pause (Espace)"
          >
            ❚❚
          </button>
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              data-active={speed === value}
              title={`Vitesse ×${value} (touche ${value})`}
            >
              ×{value}
            </button>
          ))}
          <button type="button" onClick={restart} title="Redémarrer la journée">
            Recommencer
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="canvas-wrap">
          <CabinetCanvas snapshot={snapshot} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
        <SidePanel snapshot={snapshot} selected={selected} />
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
        <span>
          {ended
            ? 'Journée terminée — cliquez sur « Recommencer ».'
            : 'Simulation mock (M1) · le moteur réel arrive en M2'}
        </span>
      </footer>
    </div>
  )
}
