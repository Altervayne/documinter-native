// -- React Imports --
import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Utils Imports --
import { insertionGaps, nearestInsertionGap, type FlowNodeBoxes, type InsertionGap, type NodeBox, type PageContentArea } from '../../lib/typst/insertionGap'
import { findMaster } from '../../lib/typst/model/nodeIndex'
import { contentAreaOfPage } from '../../lib/typst/pageContentArea'

// -- Type Imports --
import type { CatalogBlockKind } from '../../lib/typst/blockKinds'
import type { TypstDocument } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

// Pointer travel before a card press becomes a drag; below it the press stays a click (an insert).
const ACTIVATION_DISTANCE_PX = 5

// #########
// # TYPES #
// #########

/** A card on its way to the page: the kind it inserts, the pointer, the card's and the catalog's widths (its
 *  ghost is sized like the card it lifts), and the gap it would land in, null while the pointer is off the
 *  page. */
export interface CatalogCardDrag {
   kind:      CatalogBlockKind
   pointerX:  number
   pointerY:  number
   cardWidth: number
   catalogWidth: number
   gap:       InsertionGap | null
}

export interface CatalogCardDragApi {
   drag:        CatalogCardDrag | null
   /** Starts tracking a press on a card; it turns into a drag past the activation distance. */
   beginDrag:   (kind: CatalogBlockKind, event: ReactPointerEvent<HTMLElement>) => void
   /** True once for the click a drag release fires on the card itself, which must not also insert. */
   takeDragClick: () => boolean
}

// ############
// # GEOMETRY #
// ############

function pointerInside(rect: DOMRect, x: number, y: number): boolean {
   return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

/** The screen boxes of every top-level flow node, read live from the regions drawn over the pages. */
function readFlowBoxes(typstDocument: TypstDocument, canvas: Element): FlowNodeBoxes[] {
   return typstDocument.flow.map((node, index) => {
      const boxes: NodeBox[] = []
      canvas.querySelectorAll(`[data-region-id="${CSS.escape(node.id)}"]`).forEach(element => {
         const rect = element.getBoundingClientRect()
         const page = Number(element.closest('[data-page-index]')?.getAttribute('data-page-index') ?? 0)
         boxes.push({ page, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right })
      })
      return { index, boxes }
   })
}

/** Each page's content area, by page index, from the page template each page is marked with. */
function readPageAreas(typstDocument: TypstDocument, canvas: Element): PageContentArea[] {
   const areas: PageContentArea[] = []
   canvas.querySelectorAll('[data-page-index]').forEach(page => {
      const pageIndex = Number(page.getAttribute('data-page-index'))
      const master = findMaster(typstDocument, page.getAttribute('data-page-master') ?? '') ?? typstDocument.masters[0]
      const size = { widthPt: Number(page.getAttribute('data-page-width-pt') ?? 0), heightPt: Number(page.getAttribute('data-page-height-pt') ?? 0) }
      const rect = page.getBoundingClientRect()
      const pxPerPt = size.widthPt > 0 ? rect.width / size.widthPt : 0
      const area = contentAreaOfPage(master, pageIndex, size)
      areas[pageIndex] = {
         top:   rect.top + area.y * pxPerPt,
         left:  rect.left + area.x * pxPerPt,
         right: rect.left + (area.x + area.width) * pxPerPt,
      }
   })
   return areas
}

/** The gap a drop at the pointer lands in, or null off the page. Resolved against the live page geometry, so a
 *  scroll during the drag is followed. */
function gapUnderPointer(typstDocument: TypstDocument, pointerX: number, pointerY: number): InsertionGap | null {
   const canvas = window.document.querySelector('[data-typst-canvas]')
   if (canvas === null || !pointerInside(canvas.getBoundingClientRect(), pointerX, pointerY)) return null
   const gaps = insertionGaps(readFlowBoxes(typstDocument, canvas), typstDocument.flow.length, readPageAreas(typstDocument, canvas))
   return nearestInsertionGap(gaps, pointerY)
}

// ########
// # HOOK #
// ########

/** Drags a catalog card onto the page: a ghost of the card follows the pointer and, over the page, the
 *  insertion line snaps to the nearest gap between flow blocks. A release on a gap calls `onDrop`. */
export function useCatalogCardDrag(
   typstDocument: TypstDocument,
   onDrop:        (kind: CatalogBlockKind, gap: InsertionGap) => void,
): CatalogCardDragApi {
   const [drag, setDrag] = useState<CatalogCardDrag | null>(null)
   const isDragClick = useRef(false)

   function beginDrag(kind: CatalogBlockKind, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      const startX = event.clientX
      const startY = event.clientY
      const cardWidth = event.currentTarget.getBoundingClientRect().width
      const catalogWidth = event.currentTarget.closest('[data-catalog]')?.getBoundingClientRect().width ?? cardWidth
      let started = false

      function handleMove(moveEvent: PointerEvent): void {
         const { clientX, clientY } = moveEvent
         if (!started) {
            if (Math.abs(clientX - startX) < ACTIVATION_DISTANCE_PX && Math.abs(clientY - startY) < ACTIVATION_DISTANCE_PX) return
            started = true
            window.document.body.style.userSelect = 'none'
         }
         setDrag({ kind, pointerX: clientX, pointerY: clientY, cardWidth, catalogWidth, gap: gapUnderPointer(typstDocument, clientX, clientY) })
      }

      function handleUp(upEvent: PointerEvent): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         if (!started) return
         window.document.body.style.userSelect = ''
         // A release over the card fires its click right after this; that click belongs to the drag.
         isDragClick.current = true
         window.setTimeout(() => { isDragClick.current = false }, 0)
         const gap = gapUnderPointer(typstDocument, upEvent.clientX, upEvent.clientY)
         setDrag(null)
         if (gap !== null) onDrop(kind, gap)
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
