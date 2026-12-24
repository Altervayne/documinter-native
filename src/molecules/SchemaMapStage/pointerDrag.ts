/*
 * A press follows the pointer from here on, wherever it goes: a click until it has moved a few pixels, a drag after.
 * Escape, a pointer that is taken away, or a button let go out of sight ends the drag as if it had never begun.
 */

// -- Type Imports --
import type { ClientPoint } from './mapStage'

export type DragPoint = ClientPoint & Pick<PointerEvent, 'altKey' | 'shiftKey'>

export interface PointerDrag {
   /** The first move past the threshold. */
   onStart?:  () => void
   onMove:    (point: DragPoint) => void
   onDrop?:   (point: DragPoint) => void
   /** Runs last, whether the drag was dropped or given up; not after a click. */
   onEnd?:    () => void
   /** In pixels on screen; 0 drags at once. */
   threshold?: number
}

const THRESHOLD = 4

/** The click a browser sends after a drag presses nothing. */
function swallowClick(): void {
   function swallow(event: MouseEvent): void {
      event.preventDefault()
      event.stopPropagation()
   }
   window.addEventListener('click', swallow, { capture: true, once: true })
   setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
}

/** Follows the press. Returns the way to give the drag up. */
export function startPointerDrag(press: PointerEvent, { onStart, onMove, onDrop, onEnd, threshold = THRESHOLD }: PointerDrag): () => void {
   const { pointerId, clientX, clientY } = press
   const listening = new AbortController()
   let isDragging = false

   function finish(): void {
      listening.abort()
      if (isDragging) onEnd?.()
   }
   function begin(): void {
      isDragging = true
      onStart?.()
   }
   function move(event: PointerEvent): void {
      if (event.pointerId !== pointerId) return
      if (event.buttons === 0) {
         finish()
         return
      }
      if (!isDragging && Math.hypot(event.clientX - clientX, event.clientY - clientY) < threshold) return
      if (!isDragging) begin()
      onMove(event)
   }
   function release(event: PointerEvent): void {
      if (event.pointerId !== pointerId) return
      if (isDragging) {
         swallowClick()
         onDrop?.(event)
      }
      finish()
   }
   function escape(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || !isDragging) return
      event.preventDefault()
      event.stopPropagation()
      swallowClick()
      finish()
   }
   function lose(event: PointerEvent): void {
      if (event.pointerId === pointerId) finish()
   }

   const { signal } = listening
   window.addEventListener('pointermove', move, { signal })
   window.addEventListener('pointerup', release, { signal })
   window.addEventListener('pointercancel', lose, { signal })
   window.addEventListener('keydown', escape, { signal, capture: true })
   window.addEventListener('blur', finish, { signal })
   if (threshold === 0) begin()
   return finish
}
