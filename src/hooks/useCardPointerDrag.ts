/*
 * The pointer drag of a catalog card, whatever it drops on. A press on a card opens a drag session; it turns into a
 * drag once the pointer has travelled the activation distance, and from then on every move and the release go to the
 * session, with text selection off. The click a release fires on the card belongs to the drag. A session that can be
 * cancelled is cancelled by Escape or a lost pointer. Where the card lands is the session's business.
 */

// -- React Imports --
import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Utils Imports --
import { isPastDragActivation } from '../lib/dragActivation'

// #########
// # TYPES #
// #########

/** The press a drag starts from, and the widths its ghost is sized by: the card's and its catalog's. */
export interface CardDragOrigin {
   pointerX:     number
   pointerY:     number
   cardWidth:    number
   catalogWidth: number
}

/** What a press on a card does once it is a drag. */
export interface CardPointerDragSession {
   /** Every pointer move once the press has become a drag. */
   move:    (event: PointerEvent) => void
   /** The release of a press that became a drag. */
   release: (event: PointerEvent) => void
   /** Escape or a lost pointer during the drag; without it, neither ends the drag. */
   cancel?: () => void
}

export interface CardPointerDragApi<Source> {
   /** Starts tracking a press on a card; it turns into a drag past the activation distance. */
   beginDrag:     (source: Source, event: ReactPointerEvent<HTMLElement>) => void
   /** True once for the click a drag release fires on the card itself, which must not also insert. */
   takeDragClick: () => boolean
}

// ########
// # HOOK #
// ########

/** Tracks presses on catalog cards. `open` runs on the press and returns its session, or null when the press drags
 *  nothing. */
export function useCardPointerDrag<Source>(
   open: (source: Source, origin: CardDragOrigin) => CardPointerDragSession | null,
): CardPointerDragApi<Source> {
   const isDragClick = useRef(false)

   function beginDrag(source: Source, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      const startX = event.clientX
      const startY = event.clientY
      const cardWidth = event.currentTarget.getBoundingClientRect().width
      const catalogWidth = event.currentTarget.closest('[data-catalog]')?.getBoundingClientRect().width ?? cardWidth
      const session = open(source, { pointerX: startX, pointerY: startY, cardWidth, catalogWidth })
      if (session === null) return
      const { move, release, cancel } = session
      let started = false

      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         if (cancel === undefined) return
         window.removeEventListener('pointercancel', handleCancel)
         window.removeEventListener('keydown', handleEscape, true)
      }

      function handleMove(moveEvent: PointerEvent): void {
         if (!started) {
            if (!isPastDragActivation(startX, startY, moveEvent.clientX, moveEvent.clientY)) return
            started = true
            window.document.body.style.userSelect = 'none'
         }
         move(moveEvent)
      }

      function handleUp(upEvent: PointerEvent): void {
         stop()
         if (!started) return
         window.document.body.style.userSelect = ''
         // A release over the card fires its click right after this; that click belongs to the drag.
         isDragClick.current = true
         window.setTimeout(() => { isDragClick.current = false }, 0)
         release(upEvent)
      }

      function handleCancel(): void {
         stop()
         if (!started) return
         window.document.body.style.userSelect = ''
         cancel?.()
      }

      function handleEscape(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape' || !started) return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         handleCancel()
      }

      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      if (cancel === undefined) return
      window.addEventListener('pointercancel', handleCancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   function takeDragClick(): boolean {
      const wasDragClick = isDragClick.current
      isDragClick.current = false
      return wasDragClick
   }

   return { beginDrag, takeDragClick }
}
