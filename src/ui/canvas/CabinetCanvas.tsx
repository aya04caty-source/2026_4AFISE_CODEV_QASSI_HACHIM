'use client'

import { useEffect, useRef, type MouseEvent } from 'react'
import type { Snapshot } from '@/domain/contracts'
import { drawScene, pickPatient, targetPosition, type Point } from './draw'
import { WORLD_HEIGHT, WORLD_WIDTH } from './layout'

interface CabinetCanvasProps {
  snapshot: Snapshot
  selectedId: string | null
  onSelect: (id: string | null) => void
}

/**
 * Renderer Canvas 2D (issue #10 et #11).
 *
 * - une seule surface, boucle `requestAnimationFrame`
 * - animation par interpolation vers la position cible de chaque phase
 * - sélection au clic (picking) indépendante du redimensionnement
 * - aucune logique métier : tout vient de `Snapshot`
 */
export function CabinetCanvas({ snapshot, selectedId, onSelect }: CabinetCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const snapshotRef = useRef<Snapshot>(snapshot)
  const selectedRef = useRef<string | null>(selectedId)
  const positionsRef = useRef<Map<string, Point>>(new Map())
  const transformRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 })

  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  useEffect(() => {
    selectedRef.current = selectedId
  }, [selectedId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    let frame = 0
    let cssWidth = 0
    let cssHeight = 0

    const resize = () => {
      const parent = canvas.parentElement
      const box = parent ? parent.getBoundingClientRect() : canvas.getBoundingClientRect()
      cssWidth = Math.max(1, box.width)
      cssHeight = Math.max(1, box.height)
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(cssWidth * dpr)
      canvas.height = Math.round(cssHeight * dpr)
      canvas.style.width = `${cssWidth}px`
      canvas.style.height = `${cssHeight}px`
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas.parentElement ?? canvas)
    resize()

    const animate = () => {
      const current = snapshotRef.current
      const positions = positionsRef.current

      const queueIndex = new Map<string, number>()
      current.queue.forEach((id, index) => queueIndex.set(id, index))

      for (const patient of current.patients) {
        if (patient.phase === 'left') {
          positions.delete(patient.id)
          continue
        }

        const target = targetPosition(patient, queueIndex.get(patient.id) ?? 0)
        const existing = positions.get(patient.id)

        if (!existing) {
          positions.set(patient.id, { ...target })
        } else {
          existing.x += (target.x - existing.x) * 0.18
          existing.y += (target.y - existing.y) * 0.18
        }
      }

      const alive = new Set(current.patients.map((patient) => patient.id))
      for (const id of [...positions.keys()]) {
        if (!alive.has(id)) positions.delete(id)
      }

      const dpr = window.devicePixelRatio || 1
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, cssWidth, cssHeight)

      const scale = Math.min(cssWidth / WORLD_WIDTH, cssHeight / WORLD_HEIGHT)
      const offsetX = (cssWidth - WORLD_WIDTH * scale) / 2
      const offsetY = (cssHeight - WORLD_HEIGHT * scale) / 2
      transformRef.current = { scale, offsetX, offsetY }

      context.save()
      context.translate(offsetX, offsetY)
      context.scale(scale, scale)
      drawScene(context, current, positions, selectedRef.current)
      context.restore()

      frame = requestAnimationFrame(animate)
    }

    frame = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return

    const rect = canvas.getBoundingClientRect()
    const { scale, offsetX, offsetY } = transformRef.current
    const point: Point = {
      x: (event.clientX - rect.left - offsetX) / scale,
      y: (event.clientY - rect.top - offsetY) / scale,
    }

    const hit = pickPatient(snapshotRef.current, positionsRef.current, point)
    onSelect(hit ? hit.id : null)
  }

  return <canvas ref={canvasRef} onClick={handleClick} aria-label="Plan du cabinet" role="img" />
}
