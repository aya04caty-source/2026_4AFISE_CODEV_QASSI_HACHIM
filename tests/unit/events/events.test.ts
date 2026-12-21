import { describe, expect, it } from 'vitest'
import { createRandom } from '@/domain/core/random'
import {
  drawDayEventKinds,
  evaluateControleSurprise,
  eventDefinition,
  scheduleDayEvents,
} from '@/domain/events/events'
import {
  EVENT_KINDS,
  EVENTS_CONFIG,
  type EventsConfig,
} from '@/domain/events/events.config'

const SEED = 20261221

function eventSeed(seed = SEED) {
  return createRandom(seed).fork('events')
}

describe('catalogue et calendrier des événements (M8)', () => {
  it('définit les cinq événements du contrat avec des paramètres exploitables', () => {
    expect(EVENT_KINDS).toHaveLength(5)
    for (const kind of EVENT_KINDS) {
      const definition = eventDefinition(kind)
      expect(definition.kind).toBe(kind)
      expect(definition.label.length).toBeGreaterThan(0)
      expect(definition.description.length).toBeGreaterThan(0)
      expect(Number.isInteger(definition.startTick)).toBe(true)
      expect(definition.durationMinutes).toBeGreaterThan(0)
    }
    expect(EVENTS_CONFIG.definitions.vague_grippe.startTick).toBe(60)
    expect(EVENTS_CONFIG.definitions.vague_grippe.durationMinutes).toBe(180)
    expect(EVENTS_CONFIG.definitions.panne_equipement.equipmentId).toBe('ecg-1')
    expect(EVENTS_CONFIG.definitions.retard_medecin.staffId).toBe('dr-1')
    expect(EVENTS_CONFIG.definitions.controle_ars.label).toBe('Contrôle surprise')
  })

  it('planifie les journées scriptées J1 à J3', () => {
    expect(scheduleDayEvents(1, eventSeed()).map((event) => event.kind)).toEqual([
      'retard_medecin',
    ])
    expect(scheduleDayEvents(2, eventSeed()).map((event) => event.kind)).toEqual([
      'vague_grippe',
    ])
    const day3 = scheduleDayEvents(3, eventSeed())
    expect(day3.map((event) => event.kind)).toEqual([
      'panne_equipement',
      'controle_ars',
    ])
    expect(day3.map((event) => event.startTick)).toEqual([30, 240])
  })

  it('tire 2 événements combinés au jour 4 et 3 au jour 5', () => {
    for (const seed of [1, 2, 3, 20261221, 99991]) {
      const day4 = drawDayEventKinds(4, eventSeed(seed))
      expect(day4).toHaveLength(EVENTS_CONFIG.day4DrawCount)
      expect(new Set(day4).size).toBe(day4.length)
      expect(
        EVENTS_CONFIG.combinations.some(
          (combination) =>
            combination.length <= day4.length &&
            combination.every((kind) => day4.includes(kind)),
        ),
      ).toBe(true)

      const day5 = drawDayEventKinds(5, eventSeed(seed))
      expect(day5).toHaveLength(EVENTS_CONFIG.day5DrawCount)
      expect(new Set(day5).size).toBe(day5.length)
      expect(
        EVENTS_CONFIG.combinations.some((combination) =>
          combination.every((kind) => day5.includes(kind)),
        ),
      ).toBe(true)
    }
  })

  it('tire trois événements distincts au jour 5, reproductibles à graine égale', () => {
    const first = scheduleDayEvents(5, eventSeed())
    const second = scheduleDayEvents(5, eventSeed())

    expect(first).toEqual(second)
    expect(first).toHaveLength(EVENTS_CONFIG.day5DrawCount)
    expect(new Set(first.map((event) => event.kind)).size).toBe(
      EVENTS_CONFIG.day5DrawCount,
    )
    expect(first.map((event) => event.startTick)).toEqual(
      [...first].map((event) => event.startTick).sort((left, right) => left - right),
    )
  })

  it('tire un mode libre déterministe après le jour 5', () => {
    const first = scheduleDayEvents(6, eventSeed())
    const second = scheduleDayEvents(6, eventSeed())
    expect(first).toEqual(second)
    expect(first).toHaveLength(EVENTS_CONFIG.freeDayDrawCount)
    const variants = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
        drawDayEventKinds(6, eventSeed(seed)).join(','),
      ),
    )
    expect(variants.size).toBeGreaterThan(1)
  })

  it('rejette un numéro de journée invalide', () => {
    expect(() => drawDayEventKinds(0, eventSeed())).toThrow(RangeError)
    expect(() => drawDayEventKinds(1.5, eventSeed())).toThrow(RangeError)
  })

  it('évalue le contrôle surprise sur la fenêtre rétrospective', () => {
    const config: EventsConfig = EVENTS_CONFIG
    const good = evaluateControleSurprise(
      {
        tick: 240,
        peakWaitMinutes: 5,
        waitingRoomOccupancy: 0,
        arrivals: 10,
        abandoned: 0,
        log: [],
      },
      config,
    )
    expect(good.compliance).toBe(100)
    expect(good.passed).toBe(true)
    expect(good.reputationDelta).toBe(config.controleSurprise.reputationGoodDelta)

    const bad = evaluateControleSurprise(
      {
        tick: 240,
        peakWaitMinutes: 50,
        waitingRoomOccupancy: 0.9,
        arrivals: 10,
        abandoned: 3,
        log: [{ tick: 100, level: 'warn', message: 'incident' }],
      },
      config,
    )
    expect(bad.compliance).toBeLessThan(config.controleSurprise.goodThreshold)
    expect(bad.passed).toBe(false)
    expect(bad.reputationDelta).toBe(config.controleSurprise.reputationBadDelta)
    expect(bad.waitPenalty + bad.saturationPenalty + bad.abandonPenalty + bad.logPenalty)
      .toBeGreaterThan(30)

    const oldLogIgnored = evaluateControleSurprise(
      {
        tick: 300,
        peakWaitMinutes: 5,
        waitingRoomOccupancy: 0,
        arrivals: 10,
        abandoned: 0,
        log: [{ tick: 10, level: 'critical', message: 'ancien incident' }],
      },
      config,
    )
    expect(oldLogIgnored.logPenalty).toBe(0)
    expect(oldLogIgnored.compliance).toBe(100)
  })
})
