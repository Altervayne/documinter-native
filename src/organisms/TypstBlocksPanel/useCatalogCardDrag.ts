// -- React Imports --
import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Utils Imports --
import { isPastDragActivation } from '../../lib/dragActivation'
import { insertionGaps, nearestInsertionGap, pageBreakIndices } from '../../lib/typst/insertionGap'
import { canAnchor } from '../../lib/typst/model/placedAnchors'
import { hiddenFlowIndices } from '../../lib/typst/press/hiddenNodes'
import { resolveCatalogDrop, type CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import { isShapeCardKind } from '../../lib/typst/blockKinds'
import { presetCardKind } from '../../lib/typst/shapePresets'
import { findCanvas, readDropBodies, readFlowBoxes, readPageAreas, readPlacedDrop, readShapeDrop, readTemplateDrop } from './canvasGeometry'

// -- Type Imports --
import type { CatalogBlockKind, ShapeCardKind } from '../../lib/typst/blockKinds'
import type { NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { ShapePreset } from '../../lib/typst/shapePresets'

// #########
// # TYPES #
// #########

/** A card on its way to the page: the kind it inserts, the pointer, the card's and the catalog's widths (its
 *  ghost is sized like the card it lifts), whether the pointer is over the canvas, and where it would land, null
 *  while the pointer is off the page. A library tile carries its `preset`, and `kind` is the Shapes card it routes as. */
export interface CatalogCardDrag {
   kind:      CatalogBlockKind
   preset?:   ShapePreset
   pointerX:  number
   pointerY:  number
   cardWidth: number
   catalogWidth: number
   /** Over the canvas column, pages and the gaps between them alike, the card travels as the puck. */
   isOverCanvas: boolean
   target:    CatalogDropTarget | null
   /** A Placed item card over the page of a document with no block it can anchor to: the drop is refused. */
   isRefused: boolean
}

export interface CatalogCardDragApi {
   drag:        CatalogCardDrag | null
   /** Starts tracking a press on a card or a library tile; it turns into a drag past the activation distance. */
   beginDrag:   (source: CatalogBlockKind | ShapePreset, event: ReactPointerEvent<HTMLElement>) => void
   /** True once for the click a drag release fires on the card itself, which must not also insert. */
   takeDragClick: () => boolean
}

// ###########
// # HELPERS #
// ###########

/** A Placed item moves with a block of the flow; in a document with none, its drop over the page is refused. */
export function isRefusedCardDrop(typstDocument: TypstDocument, kind: CatalogBlockKind, templateMasterId: NodeId | null, isOver: boolean): boolean {
   return kind === 'placed' && templateMasterId === null && isOver && !typstDocument.flow.some(canAnchor)
}

function pointerInside(rect: DOMRect, x: number, y: number): boolean {
   return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

function isOverCanvas(pointerX: number, pointerY: number): boolean {
   const canvas = findCanvas()
   return canvas !== null && pointerInside(canvas.getBoundingClientRect(), pointerX, pointerY)
}

/** Where a drop at the pointer lands, or null off the page. Resolved against the live page geometry, so a scroll
 *  during the drag is followed. A Placed item card lands where it is held, snapped unless Alt is down, and so does a
 *  Shapes card, always as a page item behind the text; a library `preset` lands like the Shapes card it routes as, at
 *  its own size. While a page template is open (`templateMasterId`) every card goes into it. Insert here in the page's
 *  menu lands there too. */
export function catalogDropAt(
   typstDocument:    TypstDocument,
   templateMasterId: NodeId | null,
   kind:             CatalogBlockKind | ShapeCardKind,
   pointerX:         number,
   pointerY:         number,
   altKey:           boolean,
   preset?:          ShapePreset,
): CatalogDropTarget | null {
   const canvas = findCanvas()
   if (canvas === null || !pointerInside(canvas.getBoundingClientRect(), pointerX, pointerY)) return null
   if (isShapeCardKind(kind)) {
      const drop = readShapeDrop(typstDocument, canvas, templateMasterId, kind, pointerX, pointerY, altKey, preset)
      return drop === null ? null : { kind: 'shape', drop }
   }
   if (templateMasterId !== null) return readTemplateDrop(typstDocument, canvas, templateMasterId, kind, pointerX, pointerY, altKey)
   if (kind === 'page-number') return null
   if (kind === 'placed') {
      const drop = readPlacedDrop(typstDocument, canvas, pointerX, pointerY, altKey)
      return drop === null ? null : { kind: 'placed', drop }
   }
   const gaps = insertionGaps(readFlowBoxes(typstDocument, canvas), typstDocument.flow.length, readPageAreas(typstDocument, canvas), 0, hiddenFlowIndices(typstDocument), pageBreakIndices(typstDocument.flow))
   return resolveCatalogDrop(kind, pointerX, pointerY, nearestInsertionGap(gaps, pointerY), readDropBodies(typstDocument, canvas))
}

// ########
// # HOOK #
// ########

/** Drags a catalog card onto the page: a ghost of the card follows the pointer and, over the page, the landing
 *  spot shows: the insertion line in the flow, in a grid cell or across a placed item, the whole body a drop fills,
 *  or for a Placed item card the frame it lands as with the pin to its anchor; with a page template open, the
 *  template's bands and the frame of the page item it makes. A release over the page calls `onDrop`, or `onRefused`
 *  for a Placed item card with no block to anchor to. */
export function useCatalogCardDrag(
   readDocument:     () => TypstDocument,
   templateMasterId: NodeId | null,
   onDrop:           (kind: CatalogBlockKind, target: CatalogDropTarget, preset?: ShapePreset) => void,
   onRefused:        (kind: CatalogBlockKind) => void,
): CatalogCardDragApi {
   const [drag, setDrag] = useState<CatalogCardDrag | null>(null)
   const isDragClick = useRef(false)

   function beginDrag(source: CatalogBlockKind | ShapePreset, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      const preset = typeof source === 'string' ? undefined : source
      const kind = typeof source === 'string' ? source : presetCardKind(source)
      const startX = event.clientX
      const startY = event.clientY
      const cardWidth = event.currentTarget.getBoundingClientRect().width
      const catalogWidth = event.currentTarget.closest('[data-catalog]')?.getBoundingClientRect().width ?? cardWidth
      const typstDocument = readDocument()
      let started = false

      function handleMove(moveEvent: PointerEvent): void {
         const { clientX, clientY } = moveEvent
         if (!started) {
            if (!isPastDragActivation(startX, startY, clientX, clientY)) return
            started = true
            window.document.body.style.userSelect = 'none'
         }
         const isOver = isOverCanvas(clientX, clientY)
         const target = catalogDropAt(typstDocument, templateMasterId, kind, clientX, clientY, moveEvent.altKey, preset)
         setDrag({
            kind,
            preset,
            pointerX:     clientX,
            pointerY:     clientY,
            cardWidth,
            catalogWidth,
            isOverCanvas: isOver,
            target,
            isRefused:    isRefusedCardDrop(typstDocument, kind, templateMasterId, isOver),
         })
      }

      function handleUp(upEvent: PointerEvent): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         if (!started) return
         window.document.body.style.userSelect = ''
         // A release over the card fires its click right after this; that click belongs to the drag.
         isDragClick.current = true
         window.setTimeout(() => { isDragClick.current = false }, 0)
         const target = catalogDropAt(typstDocument, templateMasterId, kind, upEvent.clientX, upEvent.clientY, upEvent.altKey, preset)
         setDrag(null)
         if (target !== null) onDrop(kind, target, preset)
         else if (isRefusedCardDrop(typstDocument, kind, templateMasterId, isOverCanvas(upEvent.clientX, upEvent.clientY))) onRefused(kind)
      }

      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
   }

   function takeDragClick(): boolean {
      const wasDragClick = isDragClick.current
      isDragClick.current = false
      return wasDragClick
   }

   return { drag, beginDrag, takeDragClick }
}
