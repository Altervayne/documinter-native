/*
 * The Ctrl+click picker on the Typst page (Cmd on macOS). A Ctrl or Cmd click whose release never travelled reads what
 * lies under the pointer: two or more candidates open the popover, one is selected as a plain click would select it,
 * none leaves the click alone. A press that travels is the gesture's own drag. Alt and Shift keep their meanings. The
 * popover closes when the document changes under it.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { isPastDragActivation } from '../lib/dragActivation'

// -- Type Imports --
import type { ClientCandidates } from '../lib/typst/candidatesAtClient'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import type { NodeMenuCommands } from '../lib/typst/nodeMenuEntries'
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'

// #########
// # TYPES #
// #########

/** The popover as it was asked for: the pointer in viewport coordinates and what lay under it on `page`. */
export interface SelectionPickerRequest {
   x:          number
   y:          number
   page:       number
   candidates: readonly SelectionCandidate[]
}

interface SelectionPickerOptions {
   /** The scrolling canvas column, which takes the keys back once a row is picked. */
   scrollRef:     RefObject<HTMLDivElement | null>
   candidatesOf:  (target: EventTarget | null, clientX: number, clientY: number) => ClientCandidates | null
   /** True once for the click that ends a move, a divider drag or a guide drag, which is not a click. */
   takeDragClick: () => boolean
   /** A gesture holds the page: the picker stays shut. */
   isBusy:        boolean
   commands:      Pick<NodeMenuCommands, 'selectCandidate' | 'previewRing'>
}

export interface TypstSelectionPicker {
   request:  SelectionPickerRequest | null
   /** Spread on the canvas column. */
   handlers: {
      onPointerDownCapture: (event: ReactPointerEvent<HTMLElement>) => void
      onClickCapture:       (event: ReactMouseEvent<HTMLElement>) => void
   }
   pick:  (candidate: SelectionCandidate) => void
   ring:  (nodeId: NodeId | null) => void
   close: () => void
}

interface OpenedPicker extends SelectionPickerRequest {
   document: TypstDocument
}

// ###########
// # HELPERS #
// ###########

function isPickerClick(event: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean {
   return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
}

// ########
// # HOOK #
// ########

export function useTypstSelectionPicker({ scrollRef, candidatesOf, takeDragClick, isBusy, commands }: SelectionPickerOptions): TypstSelectionPicker {
   const editing = useTypstEditing()
   const [opened, setOpened] = useState<OpenedPicker | null>(null)
   const pressed = useRef<{ x: number; y: number } | null>(null)

   // An edit under the popover (an undo, a key) leaves its rows naming what is no longer there.
   if (opened !== null && opened.document !== editing.document) setOpened(null)

   function pick(candidate: SelectionCandidate): void {
      if (opened === null) return
      setOpened(null)
      scrollRef.current?.focus({ preventScroll: true })
      commands.selectCandidate(candidate, opened.page)
   }

   function handlePointerDown(event: ReactPointerEvent<HTMLElement>): void {
      pressed.current = event.button === 0 && isPickerClick(event) ? { x: event.clientX, y: event.clientY } : null
   }

   function handleClick(event: ReactMouseEvent<HTMLElement>): void {
      const start = pressed.current
      pressed.current = null
      if (start === null || isBusy || !isPickerClick(event)) return
      if (isPastDragActivation(start.x, start.y, event.clientX, event.clientY)) return
      if (takeDragClick()) {
         event.stopPropagation()
         return
      }
      const found = candidatesOf(event.target, event.clientX, event.clientY)
      if (found === null || found.candidates.length === 0) return
      event.stopPropagation()
      event.preventDefault()
      if (found.candidates.length === 1) {
         scrollRef.current?.focus({ preventScroll: true })
         commands.selectCandidate(found.candidates[0], found.page)
         return
      }
      setOpened({ x: event.clientX, y: event.clientY, page: found.page, candidates: found.candidates, document: editing.document })
   }

   return {
      request:  opened,
      handlers: { onPointerDownCapture: handlePointerDown, onClickCapture: handleClick },
      pick,
      ring:     nodeId => commands.previewRing(nodeId),
      close:    () => setOpened(null),
   }
}
