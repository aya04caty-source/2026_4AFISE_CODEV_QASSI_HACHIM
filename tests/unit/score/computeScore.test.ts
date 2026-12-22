import { describe, expect, it } from 'vitest'
import type { KpiView } from '@/domain/contracts'
import { InvariantError } from '@/domain/core/errors'
import { computeScore, gradeOf, normalize } from '@/domain/score/computeScore'
import { SCORE_CONFIG } from '@/domain/score/score.config'

const PERFECT_KPIS: KpiView = {
  patientsSeen: 10,
  patientsWaiting: 0,
  patientsAbandoned: 0,
  avgWaitMinutes: 0,
  avgConsultMinutes: 15,
  satisfaction: 100,
  errorRate: 0,
  cash: 3_000_000,
  dayResult: 3_000_000,
  staffFatigue: 0,
  occupancy: 0,
}

describe('normalisation du score — M6', () => {
  it('applique les bornes et interpole entre deux paliers', () => {
    const thresholds = [
      [10, 100],
      [20, 75],
    ] as const

    expect(normalize(0, thresholds)).toBe(100)
    expect(normalize(10, thresholds)).toBe(100)
    expect(normalize(15, thresholds)).toBe(87.5)
    expect(normalize(20, thresholds)).toBe(75)
    expect(normalize(30, thresholds)).toBe(75)
  })

  it('refuse un barème incomplet ou non strictement croissant', () => {
    expect(() => normalize(10, [[10, 100]])).toThrow(InvariantError)
    expect(() =>
      normalize(10, [
        [10, 100],
        [10, 50],
      ]),
    ).toThrow(InvariantError)
  })

  it('attribue les notes A à E aux bons seuils', () => {
    expect(gradeOf(100)).toBe('A')
    expect(gradeOf(85)).toBe('A')
    expect(gradeOf(84.9)).toBe('B')
    expect(gradeOf(70)).toBe('B')
    expect(gradeOf(69.9)).toBe('C')
    expect(gradeOf(55)).toBe('C')
    expect(gradeOf(54.9)).toBe('D')
    expect(gradeOf(40)).toBe('D')
    expect(gradeOf(39.9)).toBe('E')
  })
})

describe('calcul de l’IPC — M6', () => {
  it('donne exactement 100 quand les cinq piliers sont à 100', () => {
    const score = computeScore(PERFECT_KPIS)

    expect(score.pillars.acces.value).toBe(100)
    expect(score.pillars.qualite.value).toBe(100)
    expect(score.pillars.satisfaction.value).toBe(100)
    expect(score.pillars.viabilite.value).toBe(100)
    expect(score.pillars.bien_etre.value).toBe(100)
    expect(score.weighted).toBe(100)
    expect(score.penalty).toBe(1)
    expect(score.total).toBe(100)
    expect(score.grade).toBe('A')
  })

  it('applique la pénalité de négligence sous 30', () => {
    const score = computeScore({ ...PERFECT_KPIS, satisfaction: 20 })

    expect(score.pillars.satisfaction.value).toBe(20)
    expect(score.weighted).toBe(84)
    expect(score.penalty).toBe(0.8)
    expect(score.total).toBe(67.2)
    expect(score.grade).toBe('C')
  })

  it('applique la pénalité de défaillance sous 15', () => {
    const score = computeScore({ ...PERFECT_KPIS, satisfaction: 10 })

    expect(score.pillars.satisfaction.value).toBe(10)
    expect(score.weighted).toBe(82)
    expect(score.penalty).toBe(0.6)
    expect(score.total).toBe(49.2)
    expect(score.grade).toBe('D')
  })

  it('respecte les bornes sur des entrées extrêmes', () => {
    const score = computeScore({
      patientsSeen: 10,
      patientsWaiting: 100,
      patientsAbandoned: 10,
      avgWaitMinutes: 120,
      avgConsultMinutes: 60,
      satisfaction: 0,
      errorRate: 1,
      cash: -500000,
      dayResult: -500000,
      staffFatigue: 100,
      occupancy: 1,
    })

    expect(score.total).toBe(0)
    expect(score.grade).toBe('E')
    expect(score.penalty).toBe(0.6)
    expect(score.title).toBe('journee_noire')
  })

  it('ne récompense pas l’inaction : qualité nulle sans consultation (M10)', () => {
    const score = computeScore({
      patientsSeen: 0,
      patientsWaiting: 0,
      patientsAbandoned: 30,
      avgWaitMinutes: 95,
      avgConsultMinutes: 0,
      satisfaction: 0,
      errorRate: 0,
      cash: 1_000_000,
      dayResult: 0,
      staffFatigue: 2,
      occupancy: 0,
    })

    expect(score.pillars.qualite.value).toBe(0)
    expect(score.pillars.acces.value).toBe(0)
    expect(score.pillars.satisfaction.value).toBe(0)
    expect(score.total).toBeLessThan(20)
  })

  it('expose le détail des piliers et les métriques de titre', () => {
    const score = computeScore({ ...PERFECT_KPIS, occupancy: 1 })

    expect(score.pillars.acces.kpis.attenteMoyenne).toBe(0)
    expect(score.pillars.qualite.kpis.tauxErreur).toBe(0)
    expect(score.pillars.viabilite.kpis.tresorerie).toBe(3_000_000)
    expect(score.metrics.coordination).toBe(50)
    expect(score.metrics.resilience).toBe(100)
    expect(score.metrics.prudence).toBe(100)
  })

  it('ne mute ni les KPI ni la configuration', () => {
    const kpis = { ...PERFECT_KPIS, satisfaction: 20 }
    const before = JSON.stringify(kpis)
    const configBefore = JSON.stringify(SCORE_CONFIG)

    computeScore(kpis)

    expect(JSON.stringify(kpis)).toBe(before)
    expect(JSON.stringify(SCORE_CONFIG)).toBe(configBefore)
  })

  it('utilise des poids qui somment à 1', () => {
    const sum = Object.values(SCORE_CONFIG.weights).reduce((total, weight) => total + weight, 0)

    expect(sum).toBeCloseTo(1)
  })
})
