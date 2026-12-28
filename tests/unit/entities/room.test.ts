import { describe, expect, it } from 'vitest'
import {
  admitPatient,
  assertRoomInvariants,
  canAdmit,
  closeRoom,
  createRoom,
  dischargePatient,
  isSaturated,
  openRoom,
  type NewRoom,
  type Room,
} from '@/domain/entities/room'
import { InvariantError } from '@/domain/core/errors'

function cabinet(overrides: Partial<NewRoom> = {}): Room {
  return createRoom({ id: 'cabinet-1', kind: 'cabinet', ...overrides })
}

function waitingRoom(capacity = 2): Room {
  return createRoom({ id: 'salle-attente', kind: 'salle_attente', capacity })
}

describe('salle — création et invariants', () => {
  it('crée une salle ouverte et vide, capacité 1 par défaut hors salle d’attente', () => {
    const room = cabinet()

    expect(room.open).toBe(true)
    expect(room.capacity).toBe(1)
    expect(room.occupantIds).toEqual([])
  })

  it('exige une capacité explicite pour la salle d’attente', () => {
    expect(() => createRoom({ id: 'salle-attente', kind: 'salle_attente' })).toThrow(InvariantError)
    expect(waitingRoom(12).capacity).toBe(12)
  })

  it('interdit plus d’un patient dans une salle autre que la salle d’attente', () => {
    expect(() => cabinet({ capacity: 2 })).toThrow(InvariantError)
    expect(() => createRoom({ id: 'examen', kind: 'salle_examen', capacity: 3 })).toThrow(
      InvariantError,
    )
  })

  it('refuse un identifiant vide ou une capacité invalide', () => {
    expect(() => cabinet({ id: ' ' })).toThrow(InvariantError)
    expect(() => waitingRoom(0)).toThrow(InvariantError)
    expect(() => waitingRoom(2.5)).toThrow(InvariantError)
  })

  it('refuse un état incohérent (doublons, capacité dépassée)', () => {
    const room = cabinet()

    expect(() => assertRoomInvariants({ ...room, occupantIds: ['patient-1', 'patient-1'] })).toThrow(
      InvariantError,
    )
    expect(() => assertRoomInvariants({ ...room, occupantIds: ['patient-1', 'patient-2'] })).toThrow(
      InvariantError,
    )
  })
})

describe('salle — un cabinet = un patient', () => {
  it('fait entrer un patient puis refuse le second', () => {
    const occupied = admitPatient(cabinet(), 'patient-1')

    expect(occupied.occupantIds).toEqual(['patient-1'])
    expect(canAdmit(occupied)).toBe(false)
    expect(() => admitPatient(occupied, 'patient-2')).toThrow(InvariantError)
  })

  it('ne mute jamais la salle d’origine', () => {
    const room = cabinet()

    admitPatient(room, 'patient-1')

    expect(room.occupantIds).toEqual([])
  })

  it('refuse un patient déjà présent', () => {
    const occupied = admitPatient(cabinet(), 'patient-1')

    expect(() => admitPatient(occupied, 'patient-1')).toThrow(InvariantError)
  })

  it('libère la place au départ du patient', () => {
    const occupied = admitPatient(cabinet(), 'patient-1')
    const freed = dischargePatient(occupied, 'patient-1')

    expect(freed.occupantIds).toEqual([])
    expect(canAdmit(freed)).toBe(true)
    expect(() => dischargePatient(freed, 'patient-1')).toThrow(InvariantError)
  })
})

describe('salle — salle d’attente et fermeture', () => {
  it('accueille plusieurs patients jusqu’à sa capacité', () => {
    const one = admitPatient(waitingRoom(2), 'patient-1')
    const full = admitPatient(one, 'patient-2')

    expect(full.occupantIds).toEqual(['patient-1', 'patient-2'])
    expect(isSaturated(full)).toBe(true)
    expect(canAdmit(full)).toBe(false)
    expect(() => admitPatient(full, 'patient-3')).toThrow(InvariantError)
  })

  it('refuse de fermer une salle occupée, puis l’autorise une fois vide', () => {
    const occupied = admitPatient(cabinet(), 'patient-1')

    expect(() => closeRoom(occupied)).toThrow(InvariantError)

    const closed = closeRoom(dischargePatient(occupied, 'patient-1'))
    expect(closed.open).toBe(false)
    expect(canAdmit(closed)).toBe(false)
    expect(() => admitPatient(closed, 'patient-2')).toThrow(InvariantError)
  })

  it('rouvre une salle fermée', () => {
    const reopened = openRoom(closeRoom(cabinet()))

    expect(reopened.open).toBe(true)
    expect(canAdmit(reopened)).toBe(true)
  })
})
