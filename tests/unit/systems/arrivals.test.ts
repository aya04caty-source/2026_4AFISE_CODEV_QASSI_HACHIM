import { describe, expect, it } from 'vitest'
import type { PatientMotive, Priority } from '@/domain/contracts'
import { DAY_LENGTH_TICKS } from '@/domain/core/clock'
import { InvariantError } from '@/domain/core/errors'
import { createIds } from '@/domain/core/ids'
import { createRandom } from '@/domain/core/random'
import {
  arrivalProbability,
  drawPatientProfile,
  generateArrival,
  hourlyArrivalRate,
  reputationFactor,
} from '@/domain/systems/arrivals'
import { ARRIVAL_CONFIG, type ArrivalConfig } from '@/domain/systems/arrivals.config'

function runDay(seed: number, reputation: number): string[] {
  const random = createRandom(seed).fork('arrivals')
  const ids = createIds()
  const arrivals: string[] = []

  for (let minute = 0; minute < DAY_LENGTH_TICKS; minute += 1) {
    const patient = generateArrival({
      minutesOfDay: minute,
      reputation,
      random,
      ids,
    })
    if (patient !== undefined) {
      arrivals.push(JSON.stringify(patient))
    }
  }

  return arrivals
}

function countByHour(seed: number, reputation: number): number[] {
  const random = createRandom(seed).fork('arrivals')
  const ids = createIds()
  const counts = new Array<number>(ARRIVAL_CONFIG.hourlyRates.length).fill(0)

  for (let minute = 0; minute < DAY_LENGTH_TICKS; minute += 1) {
    const patient = generateArrival({ minutesOfDay: minute, reputation, random, ids })
    if (patient !== undefined) {
      const hour = Math.floor(minute / 60)
      counts[hour] = (counts[hour] ?? 0) + 1
    }
  }

  return counts
}

describe('arrivées — profil horaire', () => {
  it('suit le taux configuré pour chaque heure ouverte', () => {
    expect(hourlyArrivalRate(0)).toBe(ARRIVAL_CONFIG.hourlyRates[0])
    expect(hourlyArrivalRate(59)).toBe(ARRIVAL_CONFIG.hourlyRates[0])
    expect(hourlyArrivalRate(60)).toBe(ARRIVAL_CONFIG.hourlyRates[1])
    expect(hourlyArrivalRate(120)).toBe(ARRIVAL_CONFIG.hourlyRates[2])
    expect(hourlyArrivalRate(479)).toBe(ARRIVAL_CONFIG.hourlyRates[7])
  })

  it('place le pic d’affluence en début de journée (8 h–10 h)', () => {
    const rates = ARRIVAL_CONFIG.hourlyRates

    for (let hour = 2; hour < rates.length; hour += 1) {
      expect(rates[0]).toBeGreaterThan(rates[hour] ?? 0)
      expect(rates[1]).toBeGreaterThan(rates[hour] ?? 0)
    }
  })

  it('retourne zéro hors des heures d’ouverture', () => {
    expect(hourlyArrivalRate(DAY_LENGTH_TICKS)).toBe(0)
    expect(hourlyArrivalRate(DAY_LENGTH_TICKS + 120)).toBe(0)
    expect(hourlyArrivalRate(-1)).toBe(0)
  })

  it('refuse des minutes fractionnaires', () => {
    expect(() => hourlyArrivalRate(12.5)).toThrow(RangeError)
  })
})

describe('arrivées — modulation par la réputation', () => {
  it('interpole linéairement la réputation de 0 à 100', () => {
    expect(reputationFactor(0)).toBeCloseTo(0.5)
    expect(reputationFactor(50)).toBeCloseTo(1)
    expect(reputationFactor(100)).toBeCloseTo(1.5)
    expect(reputationFactor(75)).toBeCloseTo(1.25)
  })

  it('refuse une réputation hors de [0, 100]', () => {
    expect(() => reputationFactor(-1)).toThrow(InvariantError)
    expect(() => reputationFactor(101)).toThrow(InvariantError)
    expect(() => reputationFactor(Number.NaN)).toThrow(InvariantError)
  })

  it('calcule la probabilité par minute à partir du taux horaire et de la réputation', () => {
    expect(arrivalProbability(0, 50)).toBeCloseTo(7 / 60)
    expect(arrivalProbability(0, 100)).toBeCloseTo((7 / 60) * 1.5)
    expect(arrivalProbability(0, 0)).toBeCloseTo((7 / 60) * 0.5)
    expect(arrivalProbability(60, 50)).toBeCloseTo(6 / 60)
  })

  it('applique le multiplicateur d’événement, borné à 1', () => {
    expect(arrivalProbability(0, 50, { rateMultiplier: 2.5 })).toBeCloseTo((7 / 60) * 2.5)
    expect(arrivalProbability(0, 100, { rateMultiplier: 100 })).toBe(1)
    expect(arrivalProbability(0, 50, { rateMultiplier: 0 })).toBe(0)
    expect(() => arrivalProbability(0, 50, { rateMultiplier: -1 })).toThrow(RangeError)
  })

  it('est nulle en dehors des heures d’ouverture', () => {
    expect(arrivalProbability(DAY_LENGTH_TICKS, 100)).toBe(0)
    expect(arrivalProbability(-5, 100)).toBe(0)
  })

  it('attire davantage de patients avec une bonne réputation qu’avec une mauvaise', () => {
    const seeds = Array.from({ length: 80 }, (_, index) => 5000 + index)
    const high = seeds.reduce((sum, seed) => sum + runDay(seed, 100).length, 0)
    const low = seeds.reduce((sum, seed) => sum + runDay(seed, 0).length, 0)

    expect(high).toBeGreaterThan(low * 2)
    expect(high).toBeLessThan(low * 4)
  })
})

describe('arrivées — génération seedée', () => {
  it('est reproductible avec la même graine', () => {
    const first = runDay(20261220, 50)
    const second = runDay(20261220, 50)

    expect(first.length).toBeGreaterThan(0)
    expect(second).toEqual(first)
  })

  it('produit des arrivées différentes avec une autre graine', () => {
    expect(runDay(20261221, 50)).not.toEqual(runDay(20261220, 50))
  })

  it('ne génère aucun patient en dehors des heures d’ouverture, sans consommer d’aléa', () => {
    const random = createRandom(77).fork('arrivals')
    const ids = createIds()
    const before = random.save().draws

    for (const minute of [-10, -1, DAY_LENGTH_TICKS, DAY_LENGTH_TICKS + 1, 1000]) {
      expect(
        generateArrival({ minutesOfDay: minute, reputation: 100, random, ids }),
      ).toBeUndefined()
    }

    expect(random.save().draws).toBe(before)
    expect(ids.count('patient')).toBe(0)
  })

  it('génère des patients valides, numérotés séquentiellement', () => {
    const random = createRandom(20261220).fork('arrivals')
    const ids = createIds()
    const patients = []

    for (let minute = 0; minute < DAY_LENGTH_TICKS; minute += 1) {
      const patient = generateArrival({ minutesOfDay: minute, reputation: 50, random, ids })
      if (patient !== undefined) patients.push(patient)
    }

    expect(patients.length).toBeGreaterThan(0)
    patients.forEach((patient, index) => {
      expect(patient.id).toBe(`patient-${index + 1}`)
      expect(patient.phase).toBe('arriving')
      expect(Number.isInteger(patient.age)).toBe(true)
      expect(patient.age).toBeGreaterThanOrEqual(ARRIVAL_CONFIG.age.min)
      expect(patient.age).toBeLessThanOrEqual(ARRIVAL_CONFIG.age.max)
      if (patient.motive === 'examen') {
        expect(patient.requiresEquipment).toBeDefined()
      } else {
        expect(patient.requiresEquipment).toBeUndefined()
      }
    })
  })

  it('tire tous les motifs, toutes les priorités et tous les équipements', () => {
    const random = createRandom(4242).fork('arrivals')
    const motives = new Set<PatientMotive>()
    const priorities = new Set<Priority>()
    const equipments = new Set<string>()

    for (let index = 0; index < 600; index += 1) {
      const profile = drawPatientProfile(random)
      motives.add(profile.motive)
      priorities.add(profile.priority)
      if (profile.requiresEquipment !== undefined) equipments.add(profile.requiresEquipment)
    }

    expect(motives.size).toBe(5)
    expect(priorities).toEqual(new Set<Priority>([1, 2, 3, 4, 5]))
    expect(equipments).toEqual(new Set(['ecg', 'echo', 'analyseur_biologie']))
  })

  it('utilise la configuration fournie plutôt que des valeurs en dur', () => {
    const custom: ArrivalConfig = {
      ...ARRIVAL_CONFIG,
      age: { min: 30, max: 30 },
      hourlyRates: [60, 0, 0, 0, 0, 0, 0, 0],
      motives: [{ value: 'vaccination', weight: 1 }],
      priorities: { ...ARRIVAL_CONFIG.priorities, vaccination: [{ value: 5, weight: 1 }] },
    }
    const random = createRandom(1).fork('arrivals')
    const ids = createIds()
    const patient = generateArrival({ minutesOfDay: 0, reputation: 50, random, ids, config: custom })

    expect(patient?.age).toBe(30)
    expect(patient?.motive).toBe('vaccination')
    expect(patient?.priority).toBe(5)
  })
})

describe('arrivées — cohérence statistique avec le profil horaire', () => {
  it('retrouve en moyenne le taux configuré sur chaque heure', () => {
    const seeds = Array.from({ length: 300 }, (_, index) => 10_000 + index)
    const totals = new Array<number>(ARRIVAL_CONFIG.hourlyRates.length).fill(0)

    for (const seed of seeds) {
      const counts = countByHour(seed, 50)
      counts.forEach((count, hour) => {
        totals[hour] = (totals[hour] ?? 0) + count
      })
    }

    const averages = totals.map((total) => total / seeds.length)
    const expected = ARRIVAL_CONFIG.hourlyRates

    averages.forEach((average, hour) => {
      const target = expected[hour] ?? 0
      expect(Math.abs(average - target)).toBeLessThan(0.6)
    })
    expect(averages[0] ?? 0).toBeGreaterThan(averages[2] ?? 0)
    expect(averages[1] ?? 0).toBeGreaterThan(averages[6] ?? 0)
  })
})
