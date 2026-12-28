import { describe, expect, it } from 'vitest'
import { advanceClock, createClock, DAY_LENGTH_TICKS } from '@/domain/core/clock'

describe('horloge de simulation', () => {
  it('commence au tick zéro', () => {
    expect(createClock()).toEqual({ tick: 0, minutesOfDay: 0 })
  })

  it('avance d’une minute par tick', () => {
    expect(advanceClock(createClock(), 15)).toEqual({ tick: 15, minutesOfDay: 15 })
  })

  it('plafonne les minutes à la fermeture de la journée', () => {
    const clock = advanceClock(createClock(), DAY_LENGTH_TICKS + 30)

    expect(clock.tick).toBe(DAY_LENGTH_TICKS + 30)
    expect(clock.minutesOfDay).toBe(DAY_LENGTH_TICKS)
  })

  it('ne mute pas l’horloge précédente', () => {
    const initial = createClock()

    advanceClock(initial, 10)

    expect(initial).toEqual({ tick: 0, minutesOfDay: 0 })
  })

  it('accepte zéro tick sans modifier le temps', () => {
    const initial = createClock()

    expect(advanceClock(initial, 0)).toEqual(initial)
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuse une valeur invalide : %s',
    (ticks) => {
      expect(() => advanceClock(createClock(), ticks)).toThrow(RangeError)
    },
  )
})
