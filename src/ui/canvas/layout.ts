import type { RoomId } from '@/domain/contracts'

/** Géométrie du cabinet en unités virtuelles (le rendu met à l'échelle). */
export const WORLD_WIDTH = 1000
export const WORLD_HEIGHT = 600

export interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface RoomLayout {
  readonly id: RoomId
  readonly label: string
  readonly caption: string
  readonly rect: Rect
}

/**
 * Plan du cabinet. Les positions sont **données**, pas codées dans le renderer :
 * un changement d'agencement ne doit pas toucher au code de dessin.
 */
export const ROOMS_LAYOUT: readonly RoomLayout[] = [
  {
    id: 'salle-attente',
    label: "Salle d'attente",
    caption: '12 places',
    rect: { x: 40, y: 40, w: 380, h: 520 },
  },
  { id: 'accueil', label: 'Accueil', caption: 'Secrétariat', rect: { x: 450, y: 40, w: 200, h: 110 } },
  { id: 'cabinet-1', label: 'Cabinet 1', caption: 'Dr Martin', rect: { x: 450, y: 170, w: 200, h: 180 } },
  { id: 'cabinet-2', label: 'Cabinet 2', caption: 'Dr Benali', rect: { x: 450, y: 370, w: 200, h: 190 } },
  {
    id: 'salle-examen',
    label: "Salle d'examen",
    caption: 'ECG · Écho',
    rect: { x: 690, y: 40, w: 180, h: 180 },
  },
  { id: 'labo', label: 'Laboratoire', caption: 'Analyses', rect: { x: 690, y: 240, w: 180, h: 160 } },
  { id: 'caisse', label: 'Caisse', caption: 'Facturation', rect: { x: 690, y: 420, w: 180, h: 140 } },
]

export const EXIT_POINT = { x: 950, y: 300 } as const

const WAITING_RECT = { x: 40, y: 40, w: 380, h: 520 } as const

export function roomRect(id: RoomId): Rect {
  const found = ROOMS_LAYOUT.find((room) => room.id === id)
  return found ? found.rect : { x: 450, y: 240, w: 200, h: 120 }
}

export function roomCenter(id: RoomId): { x: number; y: number } {
  const rect = roomRect(id)
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
}

/** Position d'un patient assis dans la salle d'attente (4 colonnes, 3 rangées). */
export function waitingSlot(index: number): { x: number; y: number } {
  const safeIndex = Math.max(0, Math.min(index, 11))
  const column = safeIndex % 4
  const row = Math.floor(safeIndex / 4)
  return {
    x: WAITING_RECT.x + 62 + column * 88,
    y: WAITING_RECT.y + 96 + row * 118,
  }
}
