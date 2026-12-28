import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  BALANCE_STRATEGIES,
  STRATEGY_LABELS,
  dayLeaders,
  dominantStrategies,
  passiveClearlyLosing,
  pillarLeaders,
  runBalanceCampaigns,
  seedsForBalance,
  strategiesLeadingEveryDay,
  summarizeBalance,
  type BalanceCampaignResult,
  type BalanceStrategyId,
} from '@/domain/systems/balance'
import { BALANCE_CONFIG } from '@/domain/systems/balance.config'
import { CAMPAIGN_CONFIG } from '@/domain/systems/campaign.config'

/**
 * Script `npm run balance` (M10, PRD §11.2–11.3).
 *
 * Simule N graines × 3 stratégies sur la campagne complète, écrit le CSV
 * exploitable et la synthèse Markdown. Aucun accès navigateur, aucun hasard
 * hors des graines : une même commande produit les mêmes fichiers.
 */

interface CliOptions {
  readonly seedCount: number
  readonly baseSeed: number
  readonly outPath: string
  readonly summaryPath: string
}

function parseNumber(value: string, flag: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Valeur invalide pour ${flag} : ${value}`)
  }
  return parsed
}

function parseArgs(args: readonly string[]): CliOptions {
  let seedCount = BALANCE_CONFIG.defaultSeedCount
  let baseSeed = BALANCE_CONFIG.baseSeed
  let outPath = resolve('docs/balance/resultats-m10.csv')
  let summaryPath = resolve('docs/balance/synthese-m10.md')

  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      console.log(
        [
          'Usage: npm run balance -- [options]',
          '  --seeds <n>        nombre de graines (défaut : 20)',
          '  --base-seed <n>    première graine de la série',
          '  --out <chemin>     fichier CSV de sortie',
          '  --summary <chemin> fichier Markdown de synthèse',
        ].join('\n'),
      )
      process.exit(0)
    }
    const [flag, rawValue] = arg.split('=', 2)
    const value = rawValue ?? ''
    if (flag === '--seeds') seedCount = parseNumber(value, flag)
    else if (flag === '--base-seed') baseSeed = parseNumber(value, flag)
    else if (flag === '--out') outPath = resolve(value)
    else if (flag === '--summary') summaryPath = resolve(value)
    else throw new Error(`Option inconnue : ${arg}`)
  }
  if (seedCount < 1) throw new Error('Le nombre de graines doit être au moins 1.')
  return { seedCount, baseSeed, outPath, summaryPath }
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const CSV_HEADERS = [
  'strategy',
  'seed',
  'campaign_status',
  'failure',
  'completed',
  'day',
  'ipc',
  'grade',
  'title',
  'coordination',
  'resilience',
  'prudence',
  'acces',
  'qualite',
  'satisfaction',
  'viabilite',
  'bien_etre',
  'patients_seen',
  'patients_abandoned',
  'avg_wait_minutes',
  'error_rate',
  'satisfaction_kpi',
  'staff_fatigue',
  'cash_centimes',
  'day_result_centimes',
  'reputation',
  'major_nonconformities',
  'resignations',
  'campaign_average_ipc',
  'progression_bonus',
  'campaign_final_score',
  'actions_applied',
] as const

function resultToCsvRows(result: BalanceCampaignResult): string[] {
  return result.days.map((day) =>
    [
      result.strategy,
      result.seed,
      result.status,
      result.failure,
      result.completed ? 1 : 0,
      day.day,
      day.ipc,
      day.grade,
      day.title,
      day.coordination,
      day.resilience,
      day.prudence,
      day.pillars.acces,
      day.pillars.qualite,
      day.pillars.satisfaction,
      day.pillars.viabilite,
      day.pillars.bien_etre,
      day.patientsSeen,
      day.patientsAbandoned,
      day.avgWaitMinutes,
      day.errorRate,
      day.satisfaction,
      day.staffFatigue,
      day.cash,
      day.dayResult,
      day.reputation,
      day.majorNonConformities,
      day.resignations,
      result.averageIpc,
      result.progressionBonus,
      result.finalScore,
      result.actionsApplied,
    ]
      .map(csvCell)
      .join(','),
  )
}

function formatEuros(centimes: number): string {
  return `${Math.round(centimes / 100).toLocaleString('fr-FR')} €`
}

function formatNumber(value: number | null, digits: number = 1): string {
  if (value === null) return '—'
  return value.toFixed(digits).replace('.', ',')
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1).replace('.', ',')} %`
}

function strategyName(strategy: BalanceStrategyId): string {
  return STRATEGY_LABELS[strategy]
}

function leadersLabel(leaders: readonly BalanceStrategyId[]): string {
  return leaders.map(strategyName).join(' / ')
}

function buildSummary(
  seeds: readonly number[],
  results: readonly BalanceCampaignResult[],
): string {
  const summaries = summarizeBalance(results, CAMPAIGN_CONFIG.dayCount)
  const pillars = pillarLeaders(summaries)
  const days = dayLeaders(summaries, CAMPAIGN_CONFIG.dayCount)
  const dominant = dominantStrategies(summaries)
  const allDays = strategiesLeadingEveryDay(summaries, CAMPAIGN_CONFIG.dayCount)
  const passiveLosing = passiveClearlyLosing(summaries)

  const lines: string[] = []
  lines.push('# Synthèse d’équilibrage M10')
  lines.push('')
  lines.push(
    `Généré par \`npm run balance\` — ${seeds.length} graines × ${BALANCE_STRATEGIES.length} stratégies, campagne de ${CAMPAIGN_CONFIG.dayCount} journées.`,
  )
  lines.push('')
  lines.push(
    `Graines : ${seeds[0]} à ${seeds[seeds.length - 1]} (pas ${BALANCE_CONFIG.seedStride}).`,
  )
  lines.push('')
  lines.push('## Résultats par stratégie')
  lines.push('')
  lines.push(
    '| Stratégie | Campagnes | Terminées | Échecs | Taux d’échec | IPC moyen | Note finale moy. | Patients vus / j | Abandons / j | Attente moy. | Taux d’erreur | Non-conformités moy. | Fatigue moy. | Trésorerie moy. | Actions / campagne |',
  )
  lines.push(
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  )
  for (const summary of summaries) {
    const failureRate =
      summary.campaigns > 0 ? summary.failed / summary.campaigns : 0
    lines.push(
      `| ${strategyName(summary.strategy)} | ${summary.campaigns} | ${summary.completed} | ${summary.failed} | ${formatPercent(failureRate)} | ${formatNumber(summary.averageIpc)} | ${formatNumber(summary.averageFinalScore)} | ${formatNumber(summary.averagePatientsSeen)} | ${formatNumber(summary.averagePatientsAbandoned)} | ${formatNumber(summary.averageWaitMinutes)} min | ${formatPercent(summary.averageErrorRate)} | ${formatNumber(summary.averageMajorNonConformities)} | ${formatNumber(summary.averageFatigue)} | ${formatEuros(summary.averageCash)} | ${formatNumber(summary.averageActions)} |`,
    )
  }
  lines.push('')
  lines.push('## Échecs de campagne')
  lines.push('')
  lines.push('| Stratégie | Faillite | Effondrement d’équipe | Scandale | Retrait d’agrément |')
  lines.push('|---|---:|---:|---:|---:|')
  for (const summary of summaries) {
    lines.push(
      `| ${strategyName(summary.strategy)} | ${summary.failureCounts.faillite} | ${summary.failureCounts.effondrement_equipe} | ${summary.failureCounts.scandale} | ${summary.failureCounts.retrait_agrement} |`,
    )
  }
  lines.push('')
  lines.push('## Piliers moyens')
  lines.push('')
  lines.push(
    '| Stratégie | Accès | Qualité | Satisfaction | Viabilité | Bien-être |',
  )
  lines.push('|---|---:|---:|---:|---:|---:|')
  for (const summary of summaries) {
    lines.push(
      `| ${strategyName(summary.strategy)} | ${formatNumber(summary.pillarAverages.acces)} | ${formatNumber(summary.pillarAverages.qualite)} | ${formatNumber(summary.pillarAverages.satisfaction)} | ${formatNumber(summary.pillarAverages.viabilite)} | ${formatNumber(summary.pillarAverages.bien_etre)} |`,
    )
  }
  lines.push('')
  lines.push('Meilleurs par pilier :')
  lines.push('')
  lines.push('| Pilier | Meilleure(s) stratégie(s) |')
  lines.push('|---|---|')
  for (const key of [
    'acces',
    'qualite',
    'satisfaction',
    'viabilite',
    'bien_etre',
  ] as const) {
    lines.push(`| ${key} | ${leadersLabel(pillars[key])} |`)
  }
  lines.push('')
  lines.push('## IPC moyen par journée')
  lines.push('')
  const dayHeaders = Array.from(
    { length: CAMPAIGN_CONFIG.dayCount },
    (_, index) => `J${index + 1}`,
  )
  lines.push(`| Stratégie | ${dayHeaders.join(' | ')} |`)
  lines.push(`|---|${dayHeaders.map(() => '---:').join('|')}|`)
  for (const summary of summaries) {
    const cells = Array.from({ length: CAMPAIGN_CONFIG.dayCount }, (_, index) =>
      formatNumber(summary.averageIpcByDay[index + 1] ?? null),
    )
    lines.push(`| ${strategyName(summary.strategy)} | ${cells.join(' | ')} |`)
  }
  lines.push('')
  lines.push('Meilleure stratégie par journée :')
  lines.push('')
  lines.push(`| Journée | Meilleure(s) stratégie(s) |`)
  lines.push(`|---|---|`)
  for (let day = 1; day <= CAMPAIGN_CONFIG.dayCount; day += 1) {
    lines.push(`| J${day} | ${leadersLabel(days[day] ?? [])} |`)
  }
  lines.push('')
  lines.push('## Titres attribués')
  lines.push('')
  lines.push(
    '| Stratégie | Chef d’orchestre | As de l’imprévu | Champion des patients | Gardien de l’équipe | Gestionnaire prudent | Journée noire |',
  )
  lines.push('|---|---:|---:|---:|---:|---:|---:|')
  for (const summary of summaries) {
    const counts = summary.dailyTitleCounts
    lines.push(
      `| ${strategyName(summary.strategy)} | ${counts.chef_orchestre} | ${counts.as_imprevu} | ${counts.champion_patients} | ${counts.gardien_equipe} | ${counts.gestionnaire_prudent} | ${counts.journee_noire} |`,
    )
  }
  lines.push('')
  lines.push('## Métriques de titres (PRD §8.1)')
  lines.push('')
  lines.push('| Stratégie | Coordination | Résilience | Prudence |')
  lines.push('|---|---:|---:|---:|')
  for (const summary of summaries) {
    lines.push(
      `| ${strategyName(summary.strategy)} | ${formatNumber(summary.averageCoordination)} | ${formatNumber(summary.averageResilience)} | ${formatNumber(summary.averagePrudence)} |`,
    )
  }
  lines.push('')
  lines.push('## Vérifications PRD §11.2–11.3')
  lines.push('')
  lines.push(
    `- Stratégie passive clairement perdante (écart d’IPC ≥ 10 points face à toutes les autres) : **${passiveLosing ? 'OUI' : 'NON'}**.`,
  )
  lines.push(
    `- Aucune stratégie ne domine toutes les autres sur tous les piliers : **${dominant.length === 0 ? 'OUI' : `NON (${dominant.join(', ')})`}**.`,
  )
  lines.push(
    `- Aucune stratégie n’est en tête sur toutes les journées (PRD §11.3) : **${allDays.length === 0 ? 'OUI' : `NON (${allDays.join(', ')})`}**.`,
  )
  lines.push(
    '- Meilleures stratégies par pilier : ' +
      (['acces', 'qualite', 'satisfaction', 'viabilite', 'bien_etre'] as const)
        .map((key) => `${key}=${leadersLabel(pillars[key])}`)
        .join(', ') +
      '.',
  )
  lines.push(
    '- Meilleures stratégies par journée : ' +
      Array.from(
        { length: CAMPAIGN_CONFIG.dayCount },
        (_, index) =>
          `J${index + 1}=${leadersLabel(days[index + 1] ?? [])}`,
      ).join(', ') +
      '.',
  )
  lines.push('')
  if (!passiveLosing || dominant.length > 0 || allDays.length > 0) {
    lines.push('> ⚠️ Équilibrage à corriger : voir les configuration typées et l’ADR d’équilibrage.')
    lines.push('')
  } else {
    lines.push(
      '> Équilibre conforme : la passivité est perdante, aucune stratégie ne domine sur les cinq piliers et aucune n’est en tête sur toutes les journées.',
    )
    lines.push('')
  }
  lines.push('## Détail des stratégies')
  lines.push('')
  lines.push(
    '> Titres attribués par les métriques PRD §8.1 (coordination, résilience, prudence) comparées au profil de référence de `TITLE_CONFIG` (ADR-0009).',
  )
  lines.push('')
  lines.push('- **Passive** : démarre les journées et avance le temps, sans aucune action.')
  lines.push(
    '- **Active** : affecte les patients en attente aux professionnels disponibles, repriorise les patients dont la patience est critique, sans dépense exceptionnelle.',
  )
  lines.push(
    `- **Prudente** : comme Active, avec rotation au-delà de ${BALANCE_CONFIG.prudent.maxStaffFatigue} de fatigue, réparations payantes des équipements en panne et renfort appelé dès ${BALANCE_CONFIG.prudent.backupQueueThreshold} patients en file.`,
  )
  lines.push('')
  lines.push('## Fichiers générés')
  lines.push('')
  lines.push('- `docs/balance/resultats-m10.csv` : une ligne par campagne × journée.')
  lines.push('- `docs/balance/synthese-m10.md` : ce document.')
  lines.push('')
  return lines.join('\n')
}

function main(): void {
  const options = parseArgs(process.argv.slice(2))
  const seeds = seedsForBalance(
    options.seedCount,
    options.baseSeed,
    BALANCE_CONFIG.seedStride,
  )
  const results = runBalanceCampaigns(seeds)
  const csv = [
    CSV_HEADERS.join(','),
    ...results.flatMap(resultToCsvRows),
  ].join('\n')
  const summary = buildSummary(seeds, results)

  mkdirSync(dirname(options.outPath), { recursive: true })
  mkdirSync(dirname(options.summaryPath), { recursive: true })
  writeFileSync(options.outPath, `${csv}\n`, 'utf8')
  writeFileSync(options.summaryPath, summary, 'utf8')

  console.log(
    `Équilibrage terminé : ${seeds.length} graines × ${BALANCE_STRATEGIES.length} stratégies.`,
  )
  console.log(`CSV : ${options.outPath}`)
  console.log(`Synthèse : ${options.summaryPath}`)
}

main()
