import { describe, expect, it } from 'vitest'
import { InvariantError } from '@/domain/core/errors'
import {
  EMPTY_KPI_TOTALS,
  computeKpis,
  recordKpiAbandon,
  recordKpiArrival,
  recordKpiConsultation,
  setKpiFinances,
  setKpiStaffFatigue,
  setKpiWaiting,
  setKpiWaitingRoom,
  type KpiTotals,
} from '@/domain/score/kpis'

describe('KPI de journée — M6', () => {
  it('partent de zéro avec une satisfaction neutre', () => {
    expect(computeKpis(EMPTY_KPI_TOTALS)).toEqual({
      patientsSeen: 0,
      patientsWaiting: 0,
      patientsAbandoned: 0,
      avgWaitMinutes: 0,
      avgConsultMinutes: 0,
      satisfaction: 100,
      errorRate: 0,
      cash: 0,
      dayResult: 0,
      staffFatigue: 0,
      occupancy: 0,
    })
  })

  it('comptent une arrivée sans muter les totaux précédents', () => {
    const totals = recordKpiArrival(EMPTY_KPI_TOTALS)

    expect(totals.counters.arrived).toBe(1)
    expect(EMPTY_KPI_TOTALS.counters.arrived).toBe(0)
  })

  it('calcule les moyennes et les taux sur un scénario construit à la main', () => {
    let totals: KpiTotals = EMPTY_KPI_TOTALS

    for (let index = 0; index < 4; index += 1) {
      totals = recordKpiArrival(totals)
    }

    totals = recordKpiConsultation(totals, {
      waitedMinutes: 10,
      consultMinutes: 15,
      satisfaction: 70,
      error: false,
    })
    totals = recordKpiConsultation(totals, {
      waitedMinutes: 20,
      consultMinutes: 15,
      satisfaction: 80,
      error: false,
    })
    totals = recordKpiConsultation(totals, {
      waitedMinutes: 30,
      consultMinutes: 15,
      satisfaction: 90,
      error: true,
    })
    totals = recordKpiAbandon(totals, 20)
    totals = setKpiWaiting(totals, 2)
    totals = setKpiStaffFatigue(totals, 120, 2)
    totals = setKpiFinances(totals, 100000, 50000)
    totals = setKpiWaitingRoom(totals, 2, 10)

    expect(computeKpis(totals)).toEqual({
      patientsSeen: 3,
      patientsWaiting: 2,
      patientsAbandoned: 1,
      avgWaitMinutes: 20,
      avgConsultMinutes: 15,
      // 70 + 80 + 90 + 0 (abandon) sur 4 échantillons — M10.
      satisfaction: 60,
      errorRate: 0.3333,
      cash: 100000,
      dayResult: 50000,
      staffFatigue: 60,
      occupancy: 0.2,
    })
  })

  it('compte chaque abandon comme un échantillon de satisfaction à 0 (M10)', () => {
    let totals: KpiTotals = EMPTY_KPI_TOTALS
    totals = recordKpiArrival(totals)
    totals = recordKpiAbandon(totals, 45)

    expect(computeKpis(totals).satisfaction).toBe(0)
  })

  it('borne les valeurs extrêmes', () => {
    const totals: KpiTotals = {
      ...EMPTY_KPI_TOTALS,
      counters: { arrived: 1, seen: 1, abandoned: 0, waitMinutes: 0 },
      satisfactionSum: 1000,
      satisfactionSamples: 1,
      staffFatigueSum: 500,
      staffCount: 2,
      waitingRoomPatients: 20,
      waitingRoomCapacity: 10,
    }

    const kpis = computeKpis(totals)

    expect(kpis.satisfaction).toBe(100)
    expect(kpis.staffFatigue).toBe(100)
    expect(kpis.occupancy).toBe(1)
  })

  it('refuse des entrées invalides', () => {
    expect(() =>
      recordKpiConsultation(EMPTY_KPI_TOTALS, {
        waitedMinutes: -1,
        consultMinutes: 15,
        satisfaction: 80,
        error: false,
      }),
    ).toThrow(InvariantError)

    expect(() =>
      recordKpiConsultation(EMPTY_KPI_TOTALS, {
        waitedMinutes: 10,
        consultMinutes: 15,
        satisfaction: 101,
        error: false,
      }),
    ).toThrow(InvariantError)

    expect(() => recordKpiAbandon(EMPTY_KPI_TOTALS, -1)).toThrow(InvariantError)
    expect(() => setKpiWaiting(EMPTY_KPI_TOTALS, -1)).toThrow(InvariantError)
    expect(() => setKpiStaffFatigue(EMPTY_KPI_TOTALS, -1, 1)).toThrow(InvariantError)
    expect(() => setKpiFinances(EMPTY_KPI_TOTALS, 1.5, 0)).toThrow(InvariantError)
    expect(() => setKpiWaitingRoom(EMPTY_KPI_TOTALS, 1, -1)).toThrow(InvariantError)
  })
})
