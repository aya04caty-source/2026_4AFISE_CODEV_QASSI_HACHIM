import type { PatientView, Snapshot } from '@/domain/contracts'
import { EXIT_POINT, ROOMS_LAYOUT, WORLD_HEIGHT, WORLD_WIDTH, roomCenter, waitingSlot } from './layout'

export interface Point {
  x: number
  y: number
}

const PRIORITY_COLORS: Readonly<Record<number, string>> = {
  1: '#ef4444',
  2: '#f97316',
  3: '#eab308',
  4: '#22c55e',
  5: '#94a3b8',
}

export const PATIENT_RADIUS = 9

export function targetPosition(patient: PatientView, queueIndex: number): Point {
  switch (patient.phase) {
    case 'waiting':
      return waitingSlot(queueIndex)
    case 'reception':
      return roomCenter('accueil')
    case 'consulting':
      return roomCenter(patient.roomId ?? 'cabinet-1')
    case 'exam':
      return roomCenter('salle-examen')
    case 'billing':
      return roomCenter('caisse')
    case 'leaving':
    case 'left':
      return { x: EXIT_POINT.x, y: EXIT_POINT.y }
    case 'arriving':
    default:
      return roomCenter('accueil')
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawRooms(ctx: CanvasRenderingContext2D): void {
  for (const room of ROOMS_LAYOUT) {
    const { x, y, w, h } = room.rect

    const gradient = ctx.createLinearGradient(x, y, x, y + h)
    gradient.addColorStop(0, '#18222e')
    gradient.addColorStop(1, '#141c26')

    roundRect(ctx, x, y, w, h, 14)
    ctx.fillStyle = gradient
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#2b3441'
    ctx.stroke()

    ctx.fillStyle = '#c8d4e2'
    ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif'
    ctx.textBaseline = 'top'
    ctx.fillText(room.label, x + 14, y + 12)

    if (room.caption) {
      ctx.fillStyle = '#6d7b8d'
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif'
      ctx.fillText(room.caption, x + 14, y + 30)
    }
  }

  // Repères des places assises
  ctx.fillStyle = '#1f2a37'
  for (let seat = 0; seat < 12; seat += 1) {
    const slot = waitingSlot(seat)
    ctx.beginPath()
    ctx.arc(slot.x, slot.y, 16, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawPatient(
  ctx: CanvasRenderingContext2D,
  patient: PatientView,
  position: Point,
  selected: boolean,
): void {
  const color = PRIORITY_COLORS[patient.priority] ?? '#94a3b8'

  ctx.beginPath()
  ctx.arc(position.x, position.y, PATIENT_RADIUS, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#0b1219'
  ctx.stroke()

  // Jauge de patience : arc autour du sprite
  if (patient.phase === 'waiting') {
    const ratio = Math.max(0, Math.min(1, patient.patience / 100))
    ctx.beginPath()
    ctx.arc(position.x, position.y, PATIENT_RADIUS + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
    ctx.lineWidth = 2.5
    ctx.strokeStyle = ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#fbbf24' : '#f87171'
    ctx.stroke()
  }

  if (selected) {
    ctx.beginPath()
    ctx.arc(position.x, position.y, PATIENT_RADIUS + 9, 0, Math.PI * 2)
    ctx.lineWidth = 2
    ctx.strokeStyle = '#2dd4bf'
    ctx.stroke()
  }
}

export function drawScene(
  ctx: CanvasRenderingContext2D,
  snapshot: Snapshot,
  positions: ReadonlyMap<string, Point>,
  selectedId: string | null,
): void {
  ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  roundRect(ctx, 0, 0, WORLD_WIDTH, WORLD_HEIGHT, 20)
  ctx.fillStyle = '#0f151d'
  ctx.fill()

  drawRooms(ctx)

  for (const patient of snapshot.patients) {
    if (patient.phase === 'left') continue
    const position = positions.get(patient.id)
    if (!position) continue
    drawPatient(ctx, patient, position, patient.id === selectedId)
  }
}

/** Retourne le patient le plus proche d'un point, dans un rayon donné. */
export function pickPatient(
  snapshot: Snapshot,
  positions: ReadonlyMap<string, Point>,
  point: Point,
  radius = 16,
): PatientView | null {
  let best: PatientView | null = null
  let bestDistance = radius * radius

  for (const patient of snapshot.patients) {
    if (patient.phase === 'left') continue
    const position = positions.get(patient.id)
    if (!position) continue
    const dx = position.x - point.x
    const dy = position.y - point.y
    const distance = dx * dx + dy * dy
    if (distance <= bestDistance) {
      bestDistance = distance
      best = patient
    }
  }

  return best
}
