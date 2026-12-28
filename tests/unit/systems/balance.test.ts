import { describe, expect, it } from 'vitest'
import {
  BALANCE_STRATEGIES,
  dayLeaders,
  dominantStrategies,
  passiveClearlyLosing,
  pillarLeaders,
  runBalanceCampaign,
  runBalanceCampaigns,
  seedsForBalance,
  strategiesLeadingEveryDay,
  summarizeBalance,
} from '@/domain/systems/balance'
import { BALANCE_CONFIG } from '@/domain/systems/balance.config'

const SEEDS = seedsForBalance(5)

describe('harnais d’équilibrage M10', () => {
  it('génère une série de graines déterministes et distinctes', () => {
    const seeds = seedsForBalance(4)

    expect(seeds).toEqual([
      BALANCE_CONFIG.baseSeed,
      (BALANCE_CONFIG.baseSeed + BALANCE_CONFIG.seedStride) >>> 0,
      (BALANCE_CONFIG.baseSeed + 2 * BALANCE_CONFIG.seedStride) >>> 0,
      (BALANCE_CONFIG.baseSeed + 3 * BALANCE_CONFIG.seedStride) >>> 0,
    ])
    expect(new Set(seeds).size).toBe(4)
    expect(() => seedsForBalance(0)).toThrow(RangeError)
  })

  it('même graine et même stratégie ⇒ résultat strictement identique', () => {
    const first = runBalanceCampaign(SEEDS[0] ?? 0, 'active')
    const second = runBalanceCampaign(SEEDS[0] ?? 0, 'active')

    expect(second).toEqual(first)
  })

  it('la stratégie passive n’agit jamais et n’enregistre aucune consultation', () => {
    const passive = runBalanceCampaign(SEEDS[0] ?? 0, 'passive')

    expect(passive.actionsApplied).toBe(0)
    expect(passive.days.length).toBeGreaterThan(0)
    expect(passive.days.every((day) => day.patientsSeen === 0)).toBe(true)
    expect(passive.days.every((day) => day.patientsAbandoned > 0)).toBe(true)
    expect(passive.days.every((day) => day.pillars.acces === 0)).toBe(true)
    expect(passive.days.every((day) => day.pillars.qualite === 0)).toBe(true)
    expect(passive.days.every((day) => day.pillars.satisfaction === 0)).toBe(true)
  })

  it('les stratégies actives affectent des patients et different par leurs leviers', () => {
    const active = runBalanceCampaign(SEEDS[0] ?? 0, 'active')
    const prudent = runBalanceCampaign(SEEDS[0] ?? 0, 'prudent')

    expect(active.actionsApplied).toBeGreaterThan(0)
    expect(prudent.actionsApplied).toBeGreaterThan(0)
    expect(active.days.some((day) => day.patientsSeen > 0)).toBe(true)
    expect(prudent.days.some((day) => day.patientsSeen > 0)).toBe(true)
  })

  it('sur 5 graines : passive perdante, aucune stratégie dominante, journées partagées', () => {
    const results = runBalanceCampaigns(SEEDS, BALANCE_STRATEGIES)
    const summaries = summarizeBalance(results)

    expect(summaries.map((summary) => summary.strategy)).toEqual([
      ...BALANCE_STRATEGIES,
    ])
    expect(summaries.every((summary) => summary.campaigns === SEEDS.length)).toBe(
      true,
    )
    expect(passiveClearlyLosing(summaries)).toBe(true)
    expect(dominantStrategies(summaries)).toEqual([])
    expect(pillarLeaders(summaries).viabilite).toContain('active')
    expect(strategiesLeadingEveryDay(summaries)).toEqual([])
    expect(Object.keys(dayLeaders(summaries)).length).toBe(5)
  })

  it('mesure coordination/résilience et attribue les 5 titres nominaux (PRD §8.2)', () => {
    const results = runBalanceCampaigns(SEEDS, BALANCE_STRATEGIES)
    const summaries = summarizeBalance(results)
    const passive = summaries.find((summary) => summary.strategy === 'passive')
    const active = summaries.find((summary) => summary.strategy === 'active')
    const prudent = summaries.find((summary) => summary.strategy === 'prudent')

    expect(passive?.dailyTitleCounts.journee_noire).toBe(passive?.daysPlayed)
    expect(active?.averageCoordination).toBeGreaterThan(
      (passive?.averageCoordination ?? 100) + 30,
    )
    expect(prudent?.averageCoordination).toBeGreaterThan(80)

    const nominal = [
      'chef_orchestre',
      'as_imprevu',
      'champion_patients',
      'gardien_equipe',
      'gestionnaire_prudent',
    ] as const
    for (const title of nominal) {
      const count = summaries.reduce(
        (total, summary) => total + summary.dailyTitleCounts[title],
        0,
      )
      expect(count, `titre ${title}`).toBeGreaterThan(0)
    }
    expect(
      summaries.reduce(
        (total, summary) => total + summary.dailyTitleCounts.journee_noire,
        0,
      ),
    ).toBeGreaterThan(0)
  })
})
