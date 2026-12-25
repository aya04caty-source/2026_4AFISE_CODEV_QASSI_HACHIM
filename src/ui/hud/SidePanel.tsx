'use client'

import type { Action, PatientView, Snapshot } from '@/domain/contracts'
import {
  ELIGIBLE_ROLES,
  EQUIPMENT_LABELS,
  FAILURE_LABELS,
  NOMINAL_TITLE_IDS,
  PILLAR_LABELS,
  PILLAR_ORDER,
  PHASE_LABELS,
  ROLE_LABELS,
  TITLE_LABELS,
  formatEuros,
  formatMinutes,
  motiveLabel,
} from '@/ui/format'

interface SidePanelProps {
  snapshot: Snapshot
  selected: PatientView | null
  error: string | null
  onSelect: (id: string | null) => void
  onDispatch: (action: Action) => void
  onReplay: () => void
  onNewSeed: () => void
  onSelectDay: (day: number) => void
}

const PRIORITIES = [1, 2, 3, 4, 5] as const

/** La campagne PRD couvre 5 journées ; le contrat gelé n'expose que la journée courante. */
const CAMPAIGN_DAYS: readonly number[] = [1, 2, 3, 4, 5]

function tone(value: number, warn: number, danger: number): string {
  if (value >= danger) return 'bad'
  if (value >= warn) return 'warn'
  return ''
}

function staffStatus(available: boolean, currentPatientId?: string): string {
  if (!available) return 'absent'
  if (currentPatientId !== undefined) return 'en consultation'
  return 'disponible'
}

export function SidePanel({
  snapshot,
  selected,
  error,
  onSelect,
  onDispatch,
  onReplay,
  onNewSeed,
  onSelectDay,
}: SidePanelProps) {
  const { score, kpis, activeEvents, campaign } = snapshot
  const active = snapshot.status === 'running' || snapshot.status === 'paused'
  const campaignFailed = campaign?.status === 'failed'
  const campaignCompleted = campaign?.status === 'completed'
  const campaignReplaying = campaign?.replaying === true
  // Un titre manquant n'est pas encore dans l'historique au moment du bilan :
  // les cinq titres nominaux sont donc comparés à tous ceux déjà obtenus.
  const earnedTitleIds = campaign?.history.map((item) => item.title) ?? []
  const earnedTitles = NOMINAL_TITLE_IDS.filter((title) => earnedTitleIds.includes(title))
  const missingTitles = NOMINAL_TITLE_IDS.filter((title) => !earnedTitleIds.includes(title))
  const patientById = new Map(snapshot.patients.map((patient) => [patient.id, patient]))
  const eligibleStaff =
    selected === null
      ? []
      : snapshot.staff.filter((member) => ELIGIBLE_ROLES[selected.motive].includes(member.role))

  return (
    <aside className="side">
      {snapshot.status === 'briefing' ? (
        <section className="card briefing" data-testid="briefing">
          <h2>Briefing</h2>
          <p className="muted">
            Journée {snapshot.day} · graine {snapshot.seed}. Le cabinet ouvre à 08:00 pour 8 heures.
            Des événements (vague de grippe, panne d’équipement, médecin en retard, contrôle
            surprise, patient mystère) peuvent perturber la journée : adaptez-vous.
          </p>
          {campaign ? (
            <p className="muted" data-testid="campaign-briefing">
              Campagne {campaign.day}/{campaign.dayCount} · {campaign.history.length} journée(s)
              enregistrée(s)
              {campaign.history.length > 0
                ? ` · trésorerie ${formatEuros(campaign.cash)} · réputation ${Math.round(campaign.reputation)} · fatigue et matériel transmis`
                : ''}
              .
            </p>
          ) : null}
          {campaignReplaying ? (
            <p className="muted" data-testid="campaign-replay-notice">
              Rejeu libre de la journée {snapshot.day} : seule la première réussite compte pour la
              campagne, ce résultat ne modifiera ni l’historique ni la note finale.
            </p>
          ) : null}
          <div className="action-group">
            <span className="action-label">Démo libre (repartir d’une journée)</span>
            <div className="actions">
              {CAMPAIGN_DAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  data-testid={`day-${day}`}
                  data-active={snapshot.day === day}
                  onClick={() => onSelectDay(day)}
                >
                  J{day}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="primary"
            data-testid="start-day"
            onClick={() => onDispatch({ type: 'startDay' })}
          >
            Démarrer la journée
          </button>
        </section>
      ) : null}

      {snapshot.status === 'ended' ? (
        <section className="card result" data-testid="day-result">
          <h2>
            {campaignFailed
              ? 'Échec de la campagne'
              : campaignReplaying
                ? 'Rejeu libre (hors campagne)'
                : campaignCompleted
                  ? 'Bilan de campagne'
                  : 'Résultat de la journée'}
          </h2>
          {campaignFailed && campaign?.failure !== undefined ? (
            <div className="campaign-failure" data-testid="campaign-failure">
              <strong>{FAILURE_LABELS[campaign.failure.kind]}</strong>
              <p>{campaign.failure.explanation}</p>
            </div>
          ) : null}
          <div className="score-total">
            <strong data-testid="final-ipc">{Math.round(score.total)}</strong>
            <span className="grade" data-grade={score.grade}>
              {score.grade}
            </span>
            <span className="title-chip">{TITLE_LABELS[score.title]}</span>
          </div>
          <p className="muted">Indice de performance du cabinet (IPC) sur 100.</p>
          <div className="kpi">
            <span>Patients traités</span>
            <strong>{kpis.patientsSeen}</strong>
          </div>
          <div className="kpi">
            <span>Abandons</span>
            <strong>{kpis.patientsAbandoned}</strong>
          </div>
          <div className="kpi">
            <span>Recettes</span>
            <strong>{formatEuros(kpis.cash)}</strong>
          </div>
          {campaignCompleted && !campaignReplaying && campaign ? (
            <div className="campaign-summary" data-testid="campaign-summary">
              <div className="kpi">
                <span>IPC moyen</span>
                <strong data-testid="campaign-average">
                  {campaign.averageScore ?? 0}
                </strong>
              </div>
              <div className="kpi">
                <span>Bonus progression</span>
                <strong data-testid="campaign-bonus">
                  +{campaign.progressionBonus}
                </strong>
              </div>
              <div className="kpi">
                <span>Note finale</span>
                <strong data-testid="campaign-final">{campaign.finalScore ?? 0}</strong>
              </div>
              <div className="campaign-badges" data-testid="campaign-titles">
                <span className="action-label">
                  Badges obtenus ({earnedTitles.length}/5)
                </span>
                <ul className="badge-list" data-testid="campaign-earned-titles">
                  {earnedTitles.length > 0 ? (
                    earnedTitles.map((title) => (
                      <li
                        className="title-badge"
                        key={title}
                        data-testid={`badge-earned-${title}`}
                      >
                        {TITLE_LABELS[title]}
                      </li>
                    ))
                  ) : (
                    <li className="muted" data-testid="badge-earned-none">
                      Aucun titre nominal obtenu
                    </li>
                  )}
                </ul>
                <span className="action-label">
                  Badges manquants ({missingTitles.length}/5)
                </span>
                <ul className="badge-list" data-testid="campaign-missing-titles">
                  {missingTitles.length > 0 ? (
                    missingTitles.map((title) => (
                      <li
                        className="title-badge missing"
                        key={title}
                        data-testid={`badge-missing-${title}`}
                      >
                        {TITLE_LABELS[title]}
                      </li>
                    ))
                  ) : (
                    <li className="muted" data-testid="badge-missing-none">
                      Tous les titres nominaux sont obtenus
                    </li>
                  )}
                </ul>
              </div>
            </div>
          ) : null}
          {campaign !== undefined && campaign.history.length > 0 ? (
            <p className="muted" data-testid="campaign-history">
              {campaign.history
                .map(
                  (item) =>
                    `J${item.day} : ${Math.round(item.ipc)} (${TITLE_LABELS[item.title]})`,
                )
                .join(' · ')}
            </p>
          ) : null}
          <div className="actions">
            <button type="button" data-testid="replay-day" onClick={onReplay}>
              Rejouer (même graine)
            </button>
            <button type="button" data-testid="new-seed" onClick={onNewSeed}>
              Nouvelle campagne
            </button>
            {campaign === undefined
              ? snapshot.day < CAMPAIGN_DAYS.length
                ? (
                    <button
                      type="button"
                      data-testid="next-day"
                      onClick={() => onSelectDay(snapshot.day + 1)}
                    >
                      Journée suivante
                    </button>
                  )
                : null
              : campaign.status === 'in_progress' &&
                  campaign.day < campaign.dayCount
                ? (
                    <button
                      type="button"
                      data-testid="next-day"
                      onClick={() => onDispatch({ type: 'nextDay' })}
                    >
                      Journée suivante
                    </button>
                  )
                : null}
          </div>
        </section>
      ) : null}

      {error !== null ? (
        <section className="card error" role="alert" data-testid="action-error">
          {error}
        </section>
      ) : null}

      <section className="card">
        <h2>Indice de performance</h2>
        <div className="score-total">
          <strong data-testid="live-ipc">{Math.round(score.total)}</strong>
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
          <strong data-testid="kpi-seen">{kpis.patientsSeen}</strong>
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
          <strong data-testid="kpi-cash">{formatEuros(kpis.cash)}</strong>
        </div>
        {campaign ? (
          <div className="kpi">
            <span>Réputation</span>
            <strong>{Math.round(campaign.reputation)}</strong>
          </div>
        ) : null}
      </section>

      {activeEvents.length > 0 ? (
        <section className="card">
          <h2>Événements</h2>
          {activeEvents.map((event) => (
            <div
              className="event"
              key={event.id}
              data-testid={`event-${event.kind}`}
              data-severity={event.severity}
            >
              <strong>{event.label}</strong>
              {event.description}
              <br />
              <small>
                {event.endsAtTick !== undefined
                  ? `en cours · ${Math.max(0, event.endsAtTick - snapshot.tick)} min restantes`
                  : 'en cours'}
              </small>
            </div>
          ))}
        </section>
      ) : null}

      <section className="card">
        <h2>Équipements</h2>
        {snapshot.equipment.map((item) => {
          const remaining =
            item.repairEndsAtTick !== undefined
              ? Math.max(0, item.repairEndsAtTick - snapshot.tick)
              : null
          return (
            <div
              className="equipment-row"
              key={item.id}
              data-testid={`equipment-${item.id}`}
              data-operational={item.operational}
            >
              <span>
                <strong>{EQUIPMENT_LABELS[item.kind]}</strong>
                <small>
                  {item.operational
                    ? 'opérationnel'
                    : remaining !== null
                      ? `en panne · retour dans ${remaining} min`
                      : 'en panne'}
                </small>
              </span>
              {!item.operational ? (
                <button
                  type="button"
                  data-testid={`repair-${item.id}`}
                  disabled={!active}
                  onClick={() =>
                    onDispatch({ type: 'repairEquipment', equipmentId: item.id })
                  }
                >
                  Réparer
                </button>
              ) : null}
            </div>
          )
        })}
      </section>

      <section className="card">
        <h2>File d’attente</h2>
        {snapshot.queue.length === 0 ? (
          <p className="muted">Aucun patient en attente.</p>
        ) : (
          <div className="queue">
            {snapshot.queue.map((id, index) => {
              const patient = patientById.get(id)
              if (patient === undefined) return null
              return (
                <button
                  key={id}
                  type="button"
                  className="queue-item"
                  data-testid={`queue-${id}`}
                  data-selected={selected?.id === id}
                  onClick={() => onSelect(id)}
                >
                  <span className="queue-rank">{index + 1}</span>
                  <span className="queue-main">
                    <strong>{motiveLabel(patient.motive)}</strong>
                    <small>
                      {patient.id} · patience {Math.round(patient.patience)} %
                    </small>
                  </span>
                  <span className="queue-priority">P{patient.priority}</span>
                </button>
              )
            })}
          </div>
        )}
      </section>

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

            {selected.phase === 'waiting' ? (
              <div className="patient-actions">
                <div className="action-group">
                  <span className="action-label">Priorité</span>
                  <div className="actions">
                    {PRIORITIES.map((priority) => (
                      <button
                        key={priority}
                        type="button"
                        data-testid={`priority-${priority}`}
                        data-active={selected.priority === priority}
                        onClick={() =>
                          onDispatch({
                            type: 'reprioritize',
                            patientId: selected.id,
                            position: priority,
                          })
                        }
                      >
                        P{priority}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="action-group">
                  <span className="action-label">Affecter à</span>
                  <div className="actions">
                    {eligibleStaff.map((member) => {
                      const busy =
                        !member.available || member.currentPatientId !== undefined
                      return (
                        <button
                          key={member.id}
                          type="button"
                          data-testid={`assign-${member.id}`}
                          disabled={busy}
                          title={staffStatus(member.available, member.currentPatientId)}
                          onClick={() =>
                            onDispatch({
                              type: 'assignPatient',
                              patientId: selected.id,
                              staffId: member.id,
                            })
                          }
                        >
                          {member.name}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  className="ghost-danger"
                  data-testid="reschedule"
                  onClick={() =>
                    onDispatch({ type: 'reschedulePatient', patientId: selected.id })
                  }
                >
                  Reporter le patient
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="muted">
            Cliquez sur un patient du plan ou dans la file d’attente pour voir son parcours.
          </p>
        )}
      </section>

      <section className="card">
        <h2>Équipe</h2>
        {snapshot.staff.map((member) => (
          <div
            className="staff-row"
            key={member.id}
            data-testid={`staff-${member.id}`}
            data-available={member.available}
          >
            <span>
              <strong>{member.name}</strong>
              <small>
                {ROLE_LABELS[member.role]} · {staffStatus(member.available, member.currentPatientId)}
              </small>
            </span>
            <span className={tone(member.fatigue, 55, 75)}>{Math.round(member.fatigue)} %</span>
          </div>
        ))}
      </section>
    </aside>
  )
}
