/*
 * Dragging an end of a selected line on the Typst page. The other end stays; the dragged one snaps to the boxes and
 * guides around it (Alt frees it, Shift steps the angle by 45 degrees). While it runs nothing compiles: the chrome
 * draws the line's new frame over the page. The release commits once, as one undo step, and the frame is held until
 * the page carrying it lands. Escape cancels, and an undo during the drag ends it. Boxes are taken when the drag
 * starts, so a compile landing in between moves nothing under the pointer.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditingActions } from '../contexts/TypstEditingContext'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { LineEnd, LineEnds } from '../lib/typst/lineEnds'
import type { TypstDocument } from '../lib/typst/model/types'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { PlacedCanvasTarget } from '../lib/typst/placedCanvasTarget'
import type { PlacedGestureState } from '../lib/typst/placedChromeView'
import type { TypstHeldMarks } from './useTypstHeldMarks'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { canResize } from '../lib/typst/editPermissions'
import { draggedLineEnds, lineEndsOf, lineFrameOf, lineGeometry } from '../lib/typst/lineEnds'
import { findNode } from '../lib/typst/model/nodeIndex'
import { setPlacedGeometry } from '../lib/typst/model/placedOperations'
import { typstPlacedFrameUndoKind } from '../lib/typst/model/undoKinds'
import { contentAreasOfPages } from '../lib/typst/pageBreakMarkers'
import { placedRingFrame, snapTargets, unrotatedRect } from '../lib/typst/placedGeometry'

// #########
// # TYPES #
// #########

interface LineEndGestureOptions {
   document:      TypstDocument
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   pages:         readonly TypstPageDescriptor[]
   regions:       readonly ClickRegion[]
   canvasRef:     RefObject<HTMLDivElement | null>
   /** The Snap toggle; Alt frees a drag from snapping either way. */
   snapping:      boolean
   held:          TypstHeldMarks
   mode:          CanvasMode
   /** The guides shown on a page, as boxes with no thickness an end snaps to as well. */
   guideBoxesOn:  (page: number) => readonly PageRect[]
}

/** A line's end on its way: the line, and where its ends are now. */
export interface LineEndDrag {
   target: PlacedCanvasTarget
   state:  Extract<PlacedGestureState, { kind: 'lineEnd' }>
}

export interface TypstLineEndGesture {
   drag:      LineEndDrag | null
   /** A press on one end of the selected line: the drag runs until release or Escape. */
   beginEnd:  (target: PlacedCanvasTarget, end: LineEnd, event: ReactPointerEvent<HTMLElement>) => void
   /** True once for the click that ends a drag, which must not select what is under the pointer. */
   takeClick: () => boolean
}

// #############
// # CONSTANTS #
// #############

// How close on screen an end has to come to a line to be caught by it.
const SNAP_THRESHOLD_PX = 6

// ###########
// # HELPERS #
// ###########

/** Stops the page's text from being selected while an end is dragged over it. */
function setTextSelectable(isSelectable: boolean): void {
   window.document.body.style.userSelect = isSelectable ? '' : 'none'
}

// ########
// # HOOK #
// ########

export function useTypstLineEndGesture({
   document, drawnDocument, pages, regions, canvasRef, snapping, held, mode, guideBoxesOn,
}: LineEndGestureOptions): TypstLineEndGesture {
   const editing = useTypstEditingActions()
   const [drag, setDrag] = useState<LineEndDrag | null>(null)
   const documentRef = useRef(document)
   const clickTaken = useRef(false)

   useEffect(() => {
      documentRef.current = document
   })

   function beginEnd(target: PlacedCanvasTarget, end: LineEnd, event: ReactPointerEvent<HTMLElement>): void {
      event.stopPropagation()
      event.preventDefault()
      const canvas = canvasRef.current
      if (event.button !== 0 || canvas === null || drawnDocument === null || !canResize(document, target.id, mode)) return
      const item = target
      const startEnds = lineEndsOf(item.box)
      const startNode = findNode(document, item.id)?.node
      const size = pages[item.page]
      const area = contentAreasOfPages(drawnDocument, regions, pages)[item.page]
      const targets = size === undefined || area === undefined
         ? []
         : [...snapTargets(drawnDocument, item.id, item.page, size, area, regions, mode), ...guideBoxesOn(item.page)]
      const isSnapping = snapping
      let last: LineEnds | null = null
      clickTaken.current = true

      const isStale = (): boolean => findNode(documentRef.current, item.id)?.node !== startNode

      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('pointercancel', cancel)
         window.removeEventListener('keydown', handleEscape, true)
         setTextSelectable(true)
         // The click the release fires lands on whatever is under the pointer then; it belongs to the drag.
         window.setTimeout(() => { clickTaken.current = false }, 0)
      }

      function cancel(): void {
         stop()
         setDrag(null)
      }

      function handleMove(moveEvent: PointerEvent): void {
         if (isStale()) {
            cancel()
            return
         }
         const frame = canvas === null ? null : pageFrameOf(canvas, item.page)
         if (frame === null) return
         const dragged = draggedLineEnds(startEnds, end, pagePointOf(frame, moveEvent.clientX, moveEvent.clientY), {
            shiftKey:    moveEvent.shiftKey,
            free:        moveEvent.altKey || !isSnapping,
            targets,
            thresholdPt: SNAP_THRESHOLD_PX / frame.pxPerPt,
         })
         last = dragged.ends
         setDrag({ target: item, state: { kind: 'lineEnd', end, ends: dragged.ends, guides: dragged.guides } })
      }

      function handleUp(): void {
         stop()
         setDrag(null)
         if (last === null || isStale()) return
         const frame = lineFrameOf(last)
         const geometry = lineGeometry(item.reference, frame)
         const before = documentRef.current
         const touched = editing.commit(typstPlacedFrameUndoKind(item.id), current => setPlacedGeometry(current, item.id, geometry), { coalesce: false })
         if (touched.length === 0) return
         // Held around the box the compile will give the line, where the page's ring lands with it.
         const ring = placedRingFrame(item.drawn, frame)
         held.hold(`placed:${item.id}`, item.page, { kind: 'outline', box: unrotatedRect(ring), rotation: ring.rotation }, before)
      }

      function handleEscape(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape') return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         cancel()
      }

      setTextSelectable(false)
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', cancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   function takeClick(): boolean {
      const wasTaken = clickTaken.current
      clickTaken.current = false
      return wasTaken
   }

   return { drag, beginEnd, takeClick }
}
