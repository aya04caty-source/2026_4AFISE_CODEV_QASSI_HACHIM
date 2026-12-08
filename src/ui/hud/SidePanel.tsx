'use client'

import type { PatientView, Snapshot } from '@/domain/contracts'
import {
  PILLAR_LABELS,
  PILLAR_ORDER,
  PHASE_LABELS,
  TITLE_LABELS,
  formatEuros,
  formatMinutes,
  motiveLabel,
} from '@/ui/format'

interface SidePanelProps {
  snapshot: Snapshot
  selected: PatientView | null
}

function tone(value: number, warn: number, danger: number): string {
  if (value >= danger) return 'bad'
  if (value >= warn) return 'warn'
  return ''
}

export function SidePanel({ snapshot, selected }: SidePanelProps) {
  const { score, kpis, activeEvents } = snapshot

  return (
    <aside className="side">
      <section className="card">
        <h2>Indice de performance</h2>
        <div className="score-total">
          <strong>{Math.round(score.total)}</strong>
          <span className="grade" data-grade={score.grade}>
            {score.grade}
          </span>
          <span className="title-chip">{TITLE_LABELS[score.title]}</span>
        </div>

        <div className="pillars">
          {PILLAR_ORDER.map((pillar) => {
            const value = score.pillars[pillar].value
            return (
              <div className="pillar" key={pillar} data-low={value < 30}>
                <span className="label">{PILLAR_LABELS[pillar]}</span>
                <span className="track">
                  <span
                    className="fill"
                    style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
                  />
                </span>
                <span className="value">{Math.round(value)}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="card">
        <h2>Journée en cours</h2>
        <div className="kpi">
          <span>Patients traités</span>
          <strong>{kpis.patientsSeen}</strong>
        </div>
        <div className="kpi">
          <span>En attente</span>
          <strong className={tone(kpis.patientsWaiting, 6, 10)}>{kpis.patientsWaiting}</strong>
        </div>
        <div className="kpi">
          <span>Attente moyenne</span>
          <strong className={tone(kpis.avgWaitMinutes, 25, 45)}>
            {formatMinutes(kpis.avgWaitMinutes)}
          </strong>
        </div>
        <div className="kpi">
          <span>Abandons</span>
          <strong className={kpis.patientsAbandoned > 0 ? 'warn' : ''}>{kpis.patientsAbandoned}</strong>
        </div>
        <div className="kpi">
          <span>Fatigue de l’équipe</span>
          <strong className={tone(kpis.staffFatigue, 55, 75)}>{Math.round(kpis.staffFatigue)} %</strong>
        </div>
        <div className="kpi">
          <span>Recettes</span>
          <strong>{formatEuros(kpis.cash)}</strong>
        </div>
      </section>

      {activeEvents.length > 0 ? (
        <section className="card">
          <h2>Événements</h2>
          {activeEvents.map((event) => (
            <div className="event" key={event.id} data-severity={event.severity}>
              <strong>{event.label}</strong>
              {event.description}
              <br />
              <small>en cours</small>
            </div>
          ))}
        </section>
      ) : null}

      <section className="card">
        <h2>Patient sélectionné</h2>
        {selected ? (
          <>
            <div className="kpi">
              <span>Motif</span>
              <strong>{motiveLabel(selected.motive)}</strong>
            </div>
            <div className="kpi">
              <span>Âge</span>
              <strong>{selected.age} ans</strong>
            </div>
            <div className="kpi">
              <span>Priorité</span>
              <strong>{selected.priority} / 5</strong>
            </div>
            <div className="kpi">
              <span>État</span>
              <strong>{PHASE_LABELS[selected.phase] ?? selected.phase}</strong>
            </div>
            <div className="kpi">
              <span>Patience</span>
              <strong className={tone(100 - selected.patience, 50, 75)}>
                {Math.round(selected.patience)} %
              </strong>
            </div>
          </>
        ) : (
          <p className="muted">Cliquez sur un patient du plan pour voir son parcours.</p>
        )}
      </section>
    </aside>
  )
}
