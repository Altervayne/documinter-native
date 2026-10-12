/*
 * A refused drag: a page template item outside template mode, or a guide of a template whose guides are locked.
 * Nothing moves; once the press travels, a label by the pointer says what holds it ("Position locked", "Locked",
 * "Guides are locked") for a moment, and a refused item shows a not-allowed cursor meanwhile. A refused gesture
 * always says why.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'

// -- Type Imports --
import type { NodeId, PlacedLock } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

// Pointer travel before a press counts as a drag.
const ACTIVATION_PX = 3

const VISIBLE_MS = 1200

// #########
// # TYPES #
// #########

/** What holds a refused drag: an item's lock, or a template's locked guides. */
export type LockRefusalReason =
   | { kind: 'item'; itemId: NodeId; lock: PlacedLock }
   | { kind: 'guides' }

/** The refusal on show: the page and page point by the pointer, and what holds the drag. */
export interface LockRefusal {
   page:   number
   x:      number
   y:      number
   reason: LockRefusalReason
}

export interface TypstLockRefusal {
   refusal: LockRefusal | null
   /** Watches a press on an item that may not move; a drag past a few pixels shows the refusal. */
   watch:   (itemId: NodeId, lock: PlacedLock, page: number, event: ReactPointerEvent<HTMLElement>) => void
   /** Shows a refusal at once, at a point of a page. */
   show:    (reason: LockRefusalReason, page: number, point: { x: number; y: number }) => void
}

// ########
// # HOOK #
// ########

export function useTypstLockRefusal(canvasRef: RefObject<HTMLElement | null>): TypstLockRefusal {
   const [refusal, setRefusal] = useState<LockRefusal | null>(null)
   const timer = useRef(0)

   useEffect(() => () => window.clearTimeout(timer.current), [])

   function show(reason: LockRefusalReason, page: number, point: { x: number; y: number }): void {
      setRefusal({ page, x: point.x, y: point.y, reason })
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setRefusal(null), VISIBLE_MS)
   }

   function watch(itemId: NodeId, lock: PlacedLock, page: number, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      const startX = event.clientX
      const startY = event.clientY
      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', stop)
         window.removeEventListener('pointercancel', stop)
      }
      function handleMove(moveEvent: PointerEvent): void {
         if (Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY) < ACTIVATION_PX) return
         stop()
         const canvas = canvasRef.current
         const frame = canvas === null ? null : pageFrameOf(canvas, page)
         if (frame === null) return
         show({ kind: 'item', itemId, lock }, page, pagePointOf(frame, moveEvent.clientX, moveEvent.clientY))
      }
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
   }

   return { refusal, watch, show }
}
