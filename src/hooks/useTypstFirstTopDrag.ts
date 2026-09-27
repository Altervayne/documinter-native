/*
 * The top edge of page one's veil in template mode, dragged to set where the text starts on the first page. The
 * edge and its readout follow the pointer; the release writes the page template's first-page content start as one
 * undo step, and the text moves when the page carrying it lands. Escape cancels.
 */

// -- React Imports --
import { useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { findMaster } from '../lib/typst/model/nodeIndex'
import { setFirstContentTop } from '../lib/typst/model/masters'
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { clampedFirstTopMm } from '../lib/typst/templateVeil'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

export interface TypstFirstTopDrag {
   /** Where the dragged edge is, in millimetres from the top of the paper; null while nothing is dragged. */
   draggedMm: number | null
   begin:     (masterId: NodeId, pageHeightPt: number, event: ReactPointerEvent<HTMLElement>) => void
}

// ########
// # HOOK #
// ########

export function useTypstFirstTopDrag(canvasRef: RefObject<HTMLElement | null>): TypstFirstTopDrag {
   const editing = useTypstEditing()
   const [draggedMm, setDraggedMm] = useState<number | null>(null)

   function begin(masterId: NodeId, pageHeightPt: number, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      const found = findMaster(editing.document, masterId)
      if (found === null) return
      const master = found
      let last: number | null = null

      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('pointercancel', cancel)
         window.removeEventListener('keydown', handleEscape, true)
         window.document.body.style.userSelect = ''
      }
      function cancel(): void {
         stop()
         setDraggedMm(null)
      }
      function handleMove(moveEvent: PointerEvent): void {
         const canvas = canvasRef.current
         const frame = canvas === null ? null : pageFrameOf(canvas, 0)
         if (frame === null) return
         const pointer = pagePointOf(frame, moveEvent.clientX, moveEvent.clientY)
         last = clampedFirstTopMm(pointer.y / PT_PER_MM, master, pageHeightPt / PT_PER_MM)
         setDraggedMm(last)
      }
      function handleUp(): void {
         stop()
         setDraggedMm(null)
         if (last === null) return
         const value = last
         editing.commit(typstMasterUndoKind(masterId, 'firstContentTop'), document => setFirstContentTop(document, masterId, { unit: 'mm', value }), { coalesce: false })
      }
      function handleEscape(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape') return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         cancel()
      }
      window.document.body.style.userSelect = 'none'
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', cancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   return { draggedMm, begin }
}
