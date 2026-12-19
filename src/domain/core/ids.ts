/**
 * Génération d'identifiants déterministes (issue #2).
 *
 * Aucun UUID aléatoire : un compteur par catégorie, sérialisable avec la partie.
 * Même séquence d'appels ⇒ mêmes identifiants, et une reprise depuis `localStorage`
 * ne réutilise jamais un identifiant déjà émis.
 */

/** Catégories d'entités du domaine. Ajout additif autorisé. */
export type IdKind = 'patient' | 'staff' | 'room' | 'equipment' | 'event' | 'log'

/** État sérialisable : nombre d'identifiants déjà émis par catégorie. */
export interface IdState {
  readonly counters: Readonly<Record<IdKind, number>>
}

export interface IdGenerator {
  /** Émet un identifiant unique pour la catégorie, au format `catégorie-n`. */
  next(kind: IdKind): string
  /** Nombre d'identifiants déjà émis pour la catégorie. */
  count(kind: IdKind): number
  /** Photographie de l'état, pour la sauvegarde et les tests. */
  save(): IdState
}

const KINDS: readonly IdKind[] = ['patient', 'staff', 'room', 'equipment', 'event', 'log']

function emptyCounters(): Record<IdKind, number> {
  return { patient: 0, staff: 0, room: 0, equipment: 0, event: 0, log: 0 }
}

export function createIds(): IdGenerator {
  return makeIds(emptyCounters())
}

/** Reconstruit un générateur sans réutiliser les identifiants déjà émis. */
export function restoreIds(saved: IdState): IdGenerator {
  const counters = emptyCounters()

  for (const kind of KINDS) {
    const value = saved.counters[kind] ?? 0
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`Compteur d'identifiants invalide pour « ${kind} » : ${value}`)
    }
    counters[kind] = value
  }

  return makeIds(counters)
}

function makeIds(initial: Record<IdKind, number>): IdGenerator {
  const counters: Record<IdKind, number> = { ...initial }

  const assertKind = (kind: string): IdKind => {
    if (!KINDS.includes(kind as IdKind)) {
      throw new RangeError(`Catégorie d'identifiant inconnue : ${kind}`)
    }
    return kind as IdKind
  }

  return {
    next(kind: IdKind): string {
      const safeKind = assertKind(kind)
      counters[safeKind] += 1
      return `${safeKind}-${counters[safeKind]}`
    },
    count(kind: IdKind): number {
      return counters[assertKind(kind)]
    },
    save(): IdState {
      return { counters: { ...counters } }
    },
  }
}
