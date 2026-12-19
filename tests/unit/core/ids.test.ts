import { describe, expect, it } from 'vitest'
import { createIds, restoreIds, type IdKind } from '@/domain/core/ids'

describe('identifiants — déterminisme', () => {
  it('produit la même suite pour la même séquence d’appels', () => {
    const first = createIds()
    const second = createIds()

    const a = [first.next('patient'), first.next('staff'), first.next('patient')]
    const b = [second.next('patient'), second.next('staff'), second.next('patient')]

    expect(a).toEqual(b)
  })

  it('numérote chaque catégorie indépendamment', () => {
    const ids = createIds()

    expect(ids.next('patient')).toBe('patient-1')
    expect(ids.next('staff')).toBe('staff-1')
    expect(ids.next('patient')).toBe('patient-2')
    expect(ids.next('room')).toBe('room-1')
  })

  it('n’émet jamais deux fois le même identifiant', () => {
    const ids = createIds()
    const emitted = new Set<string>()

    for (let index = 0; index < 5_000; index += 1) {
      emitted.add(ids.next('patient'))
    }

    expect(emitted.size).toBe(5_000)
  })
})

describe('identifiants — sauvegarde et reprise', () => {
  it('reprend la numérotation sans réutiliser un identifiant', () => {
    const ids = createIds()
    ids.next('patient')
    ids.next('patient')

    const saved = ids.save()
    const restored = restoreIds(saved)

    expect(restored.next('patient')).toBe('patient-3')
    expect(restored.next('event')).toBe('event-1')
  })

  it('conserve l’état complet dans save()', () => {
    const ids = createIds()
    ids.next('patient')
    ids.next('staff')
    ids.next('staff')

    expect(ids.save()).toEqual({
      counters: { patient: 1, staff: 2, room: 0, equipment: 0, event: 0, log: 0 },
    })
  })

  it('renvoie une copie : muter save() ne modifie pas le générateur', () => {
    const ids = createIds()
    const saved = ids.save() as { counters: Record<IdKind, number> }
    saved.counters.patient = 99

    expect(ids.count('patient')).toBe(0)
    expect(ids.next('patient')).toBe('patient-1')
  })

  it('accepte un état partiel en complétant les catégories absentes à zéro', () => {
    const restored = restoreIds({ counters: { patient: 4 } } as never)

    expect(restored.next('patient')).toBe('patient-5')
    expect(restored.next('room')).toBe('room-1')
  })

  it('refuse un compteur négatif ou fractionnaire', () => {
    expect(() =>
      restoreIds({ counters: { patient: -1 } } as never),
    ).toThrow(RangeError)
    expect(() =>
      restoreIds({ counters: { patient: 1.5 } } as never),
    ).toThrow(RangeError)
  })
})

describe('identifiants — validation', () => {
  it('refuse une catégorie inconnue', () => {
    const ids = createIds()

    expect(() => ids.next('facture' as IdKind)).toThrow(RangeError)
    expect(() => ids.count('facture' as IdKind)).toThrow(RangeError)
  })
})
