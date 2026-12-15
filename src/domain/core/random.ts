import type { Seed } from '@/domain/contracts'

/**
 * Générateur pseudo-aléatoire du domaine (ADR-0003).
 *
 * Algorithme : **mulberry32** (32 bits), complété par un mélange graine/étiquette
 * pour dériver des flux indépendants. Toute la simulation tire ses aléas d'ici :
 * `Math.random()` et `Date.now()` sont interdits dans `src/domain/`.
 *
 * Deux propriétés sont contractuelles :
 *
 * 1. **Reproductibilité** — même graine + même étiquette ⇒ même suite, sur toute machine.
 * 2. **Sérialisation** — `save()` / `restoreRandom()` suffisent à reprendre une partie
 *    exactement là où elle s'était arrêtée (sauvegarde `localStorage`).
 */

/** État sérialisable d'un flux : tout ce qu'il faut pour rejouer la suite. */
export interface RandomState {
  readonly seed: Seed
  readonly label: string
  /** État interne 32 bits de mulberry32. */
  readonly state: number
  /** Nombre de tirages effectués, pour le diagnostic et les tests. */
  readonly draws: number
}

/** Générateur d'aléas déterministe, propre à un flux nommé. */
export interface Random {
  readonly seed: Seed
  readonly label: string
  /** Uniforme dans `[0, 1)`. */
  nextUnit(): number
  /** Entier uniforme dans `[min, max]`, bornes **incluses**. */
  nextInt(min: number, max: number): number
  /** Vrai avec la probabilité `probability` (dans `[0, 1]`). */
  chance(probability: number): boolean
  /** Élément uniforme d'une liste non vide. */
  pick<T>(items: readonly T[]): T
  /**
   * Flux dérivé et indépendant de l'avancement du flux courant.
   * Deux flux frères ne se décalent donc pas quand l'un d'eux consomme un tirage
   * de plus — condition pour équilibrer un système sans casser les autres.
   */
  fork(label: string): Random
  /** Photographie de l'état, pour la sauvegarde et les tests. */
  save(): RandomState
}

const MULBERRY_STEP = 0x6d2b79f5

/**
 * Crée un flux à partir d'une graine entière.
 *
 * Seuls les 32 bits de poids faible de la graine comptent : une graine négative
 * est acceptée et normalisée, une graine fractionnaire est refusée (erreur de programmation).
 */
export function createRandom(seed: Seed, label = 'main'): Random {
  if (!Number.isInteger(seed)) {
    throw new RangeError(`La graine doit être un entier 32 bits, reçu ${seed}`)
  }
  const normalizedSeed = seed >>> 0
  const initialState = mix32(normalizedSeed, hashLabel(label))
  return makeRandom(normalizedSeed, label, initialState, 0)
}

/** Reconstruit un flux exactement dans l'état où `save()` l'avait laissé. */
export function restoreRandom(saved: RandomState): Random {
  return makeRandom(saved.seed >>> 0, saved.label, saved.state >>> 0, saved.draws)
}

function makeRandom(
  seed: number,
  label: string,
  initialState: number,
  initialDraws: number,
): Random {
  let state = initialState >>> 0
  let draws = initialDraws

  const nextUnit = (): number => {
    state = (state + MULBERRY_STEP) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    draws += 1
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const nextInt = (min: number, max: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(max)) {
      throw new RangeError(`nextInt() attend des entiers, reçu ${min} et ${max}`)
    }
    if (max < min) {
      throw new RangeError(`nextInt() attend max >= min, reçu ${min}..${max}`)
    }
    return min + Math.floor(nextUnit() * (max - min + 1))
  }

  const chance = (probability: number): boolean => {
    if (!(probability >= 0 && probability <= 1)) {
      throw new RangeError(`chance() attend une probabilité dans [0, 1], reçu ${probability}`)
    }
    return nextUnit() < probability
  }

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new RangeError('pick() attend une liste non vide')
    }
    const value = items[nextInt(0, items.length - 1)]
    // `noUncheckedIndexedAccess` : l'index vient d'être borné, la garde rassure le type.
    if (value === undefined) {
      throw new RangeError('pick() : élément introuvable')
    }
    return value
  }

  return {
    seed,
    label,
    nextUnit,
    nextInt,
    chance,
    pick,
    fork: (child: string) => createRandom(seed, `${label}.${child}`),
    save: () => ({ seed, label, state, draws }),
  }
}

/** FNV-1a 32 bits : transforme une étiquette lisible en sel numérique stable. */
function hashLabel(label: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < label.length; index += 1) {
    hash ^= label.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** Mélange avalanche de deux entiers 32 bits (graine × étiquette). */
function mix32(a: number, b: number): number {
  let hash = (a ^ Math.imul(b, 0x9e3779b9)) >>> 0
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x21f0aaad) >>> 0
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x735a2d97) >>> 0
  hash ^= hash >>> 15
  return hash >>> 0
}
