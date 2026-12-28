import { describe, expect, it } from 'vitest'
import { createRandom, restoreRandom, type Random } from '@/domain/core/random'

/** Tire `count` uniformes depuis un flux donné. */
function drawUnits(random: Random, count: number): number[] {
  return Array.from({ length: count }, () => random.nextUnit())
}

describe('PRNG — reproductibilité', () => {
  it('produit exactement la même suite pour la même graine', () => {
    expect(drawUnits(createRandom(42), 1_000)).toEqual(drawUnits(createRandom(42), 1_000))
  })

  it('produit des suites différentes pour des graines différentes', () => {
    expect(drawUnits(createRandom(1), 50)).not.toEqual(drawUnits(createRandom(2), 50))
  })

  it('sépare les flux par étiquette', () => {
    expect(drawUnits(createRandom(42, 'arrivals'), 50)).not.toEqual(
      drawUnits(createRandom(42, 'motives'), 50),
    )
  })

  it('dérive un flux frère indépendant de l’avancement du parent', () => {
    const early = createRandom(7, 'journee')
    const late = createRandom(7, 'journee')

    // Le parent `late` consomme 50 tirages avant de forker : le flux dérivé
    // doit rester identique, sinon ajouter un tirage quelque part décalerait
    // tous les autres systèmes.
    drawUnits(late, 50)

    expect(drawUnits(early.fork('evenements'), 40)).toEqual(
      drawUnits(late.fork('evenements'), 40),
    )
  })

  it('donne des suites différentes à deux flux frères distincts', () => {
    const parent = createRandom(7, 'journee')
    expect(drawUnits(parent.fork('arrivees'), 40)).not.toEqual(
      drawUnits(parent.fork('qualite'), 40),
    )
  })

  it('restaure exactement une suite sauvegardée', () => {
    const random = createRandom(99, 'sauvegarde')
    drawUnits(random, 25)

    const saved = random.save()
    const expected = drawUnits(random, 50)

    const restored = restoreRandom(saved)
    expect(drawUnits(restored, 50)).toEqual(expected)
    expect(restored.save().draws).toBe(saved.draws + 50)
  })

  it('verrouille une séquence de référence (compatibilité des sauvegardes)', () => {
    // Si ce test casse, l'algorithme ou la dérivation de flux a changé :
    // les parties sauvegardées ne se rejoueront plus à l'identique.
    expect(drawUnits(createRandom(20261201, 'reference'), 5)).toEqual([
      0.4354626217391342, 0.39886189019307494, 0.0637546144425869, 0.8478178658988327,
      0.8155433170031756,
    ])
  })

  it('normalise une graine négative sans changer la suite des graines positives équivalentes', () => {
    expect(drawUnits(createRandom(-1), 20)).toEqual(drawUnits(createRandom(0xffffffff), 20))
  })
})

describe('PRNG — distribution grossière', () => {
  it('reste dans l’intervalle [0, 1)', () => {
    const random = createRandom(123)
    let min = 1
    let max = 0

    for (let index = 0; index < 10_000; index += 1) {
      const value = random.nextUnit()
      if (value < min) min = value
      if (value > max) max = value
    }

    expect(min).toBeGreaterThanOrEqual(0)
    expect(max).toBeLessThan(1)
  })

  it('a une moyenne proche de 0,5 et des déciles équilibrés', () => {
    const random = createRandom(123)
    const buckets = new Array<number>(10).fill(0)
    const sampleSize = 100_000
    let sum = 0

    for (let index = 0; index < sampleSize; index += 1) {
      const value = random.nextUnit()
      sum += value
      const bucket = Math.min(9, Math.floor(value * 10))
      buckets[bucket] = (buckets[bucket] ?? 0) + 1
    }

    expect(sum / sampleSize).toBeGreaterThan(0.48)
    expect(sum / sampleSize).toBeLessThan(0.52)

    for (const count of buckets) {
      const ratio = count / sampleSize
      expect(ratio).toBeGreaterThan(0.085)
      expect(ratio).toBeLessThan(0.115)
    }
  })

  it('respecte les bornes incluses de nextInt', () => {
    const random = createRandom(5)
    const values = Array.from({ length: 2_000 }, () => random.nextInt(-2, 2))

    expect(Math.min(...values)).toBe(-2)
    expect(Math.max(...values)).toBe(2)
    expect(new Set(values)).toEqual(new Set([-2, -1, 0, 1, 2]))
  })

  it('chance(0) est toujours faux et chance(1) toujours vrai', () => {
    const never = createRandom(8)
    const always = createRandom(8)

    for (let index = 0; index < 1_000; index += 1) {
      expect(never.chance(0)).toBe(false)
      expect(always.chance(1)).toBe(true)
    }
  })

  it('pick renvoie un élément existant et refuse une liste vide', () => {
    const random = createRandom(9)
    const items = ['a', 'b', 'c'] as const
    const picked = new Set(Array.from({ length: 300 }, () => random.pick(items)))

    expect(picked).toEqual(new Set(items))
    expect(() => random.pick([] as string[])).toThrow(RangeError)
  })
})

describe('PRNG — validation des entrées', () => {
  it('refuse une graine non entière', () => {
    expect(() => createRandom(1.5)).toThrow(RangeError)
  })

  it('refuse des bornes non entières ou inversées', () => {
    const random = createRandom(3)

    expect(() => random.nextInt(0, 1.5)).toThrow(RangeError)
    expect(() => random.nextInt(5, 1)).toThrow(RangeError)
  })

  it('refuse une probabilité hors de [0, 1]', () => {
    const random = createRandom(3)

    expect(() => random.chance(-0.1)).toThrow(RangeError)
    expect(() => random.chance(1.1)).toThrow(RangeError)
    expect(() => random.chance(Number.NaN)).toThrow(RangeError)
  })
})
