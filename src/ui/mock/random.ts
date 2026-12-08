/**
 * Générateur pseudo-aléatoire **propre au mock**.
 *
 * Le vrai PRNG seedé vivra dans `src/domain/core/` (issue #2, HACHIM).
 * Celui-ci est sans état : il dérive un nombre de `(graine, compteur)`,
 * ce qui rend le mock reproductible sans conserver d'état caché.
 */
export function hashUnit(seed: number, counter: number): number {
  let x = (seed ^ Math.imul(counter, 0x9e3779b9)) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x21f0aaad) >>> 0
  x ^= x >>> 15
  x = Math.imul(x, 0x735a2d97) >>> 0
  x ^= x >>> 15
  return (x >>> 0) / 4294967296
}

/** Entier dans `[min, max]` inclus, déterministe. */
export function hashInt(seed: number, counter: number, min: number, max: number): number {
  return min + Math.floor(hashUnit(seed, counter) * (max - min + 1))
}
