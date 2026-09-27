/*
 * A refused drag on a page template item outside template mode. The item stays put; once the press travels, a
 * label by the pointer says what holds it ("Position locked", "Locked") for a moment, and the item shows a
 * not-allowed cursor meanwhile. A refused gesture always says why.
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

/** The refusal on show: the item, the page and page point by the pointer, and the lock that holds it. */
export interface LockRefusal {
   itemId: NodeId
   page:   number
   x:      number
   y:      number
   lock:   PlacedLock
}

export interface TypstLockRefusal {
   refusal: LockRefusal | null
   /** Watches a press on an item that may not move; a drag past a few pixels shows the refusal. */
   watch:   (itemId: NodeId, lock: PlacedLock, page: number, event: ReactPointerEvent<HTMLElement>) => void
}

// ########
// # HOOK #
// ########

export function useTypstLockRefusal(canvasRef: RefObject<HTMLElement | null>): TypstLockRefusal {
   const [refusal, setRefusal] = useState<LockRefusal | null>(null)
   const timer = useRef(0)

   useEffect(() => () => window.clearTimeout(timer.current), [])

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
         const point = pagePointOf(frame, moveEvent.clientX, moveEvent.clientY)
         setRefusal({ itemId, page, x: point.x, y: point.y, lock })
         window.clearTimeout(timer.current)
         timer.current = window.setTimeout(() => setRefusal(null), VISIBLE_MS)
      }
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
   }

   return { refusal, watch }
}
