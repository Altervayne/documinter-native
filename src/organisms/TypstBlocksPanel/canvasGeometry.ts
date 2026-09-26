/*
 * What the Blocks panel reads off the Typst page while it inserts: the boxes of the node regions drawn over the
 * pages, each page's content area, the grid cells and placed bodies a drop can enter, and the page point under a
 * screen point. Read live from the DOM at the moment they are needed, so a scroll or a compile landing during a
 * drag is followed.
 */

// -- Type Imports --
import type { InsertionHold } from '../../hooks/useTypstInsertion'
import type { CatalogDropTarget, DropBody, ScreenBox } from '../../lib/typst/catalogDropTarget'
import type { FlowNodeBoxes, NodeBox, PageContentArea } from '../../lib/typst/insertionGap'
import type { NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { PageLine } from '../../lib/typst/heldMarks'
import type { PageRect } from '../../lib/typst/pageContentArea'

// -- Utils Imports --
import { gridCellBoxes, loneEmptyParagraph } from '../../lib/typst/catalogDropTarget'
import { findMaster, walkDocument } from '../../lib/typst/model/nodeIndex'
import { contentAreaOfPage } from '../../lib/typst/pageContentArea'
import { REGION_PADDING_PX } from '../../lib/typst/svgMetrics'

// #########
// # TYPES #
// #########

/** Where a page sits on screen and how many pixels one of its points takes. */
interface PageFrame {
   element: Element
   left:    number
   top:     number
   pxPerPt: number
}

// ###########
// # HELPERS #
// ###########

function regionSelector(nodeId: NodeId): string {
   return `[data-region-id="${CSS.escape(nodeId)}"]`
}

function pageIndexOf(element: Element): number {
   return Number(element.closest('[data-page-index]')?.getAttribute('data-page-index') ?? 0)
}

function nodeBoxOf(element: Element): NodeBox {
   const rect = element.getBoundingClientRect()
   return { page: pageIndexOf(element), top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
}

/** A region's box without the padding its ring is drawn with: the node's own extent. */
function unpaddedBoxOf(element: Element): ScreenBox {
   const rect = element.getBoundingClientRect()
   return {
      left:   rect.left + REGION_PADDING_PX,
      top:    rect.top + REGION_PADDING_PX,
      right:  rect.right - REGION_PADDING_PX,
      bottom: rect.bottom - REGION_PADDING_PX,
   }
}

function pageFrameOf(canvas: Element, page: number): PageFrame | null {
   const element = canvas.querySelector(`[data-page-index="${page}"]`)
   if (element === null) return null
   const widthPt = Number(element.getAttribute('data-page-width-pt') ?? 0)
   const rect = element.getBoundingClientRect()
   if (widthPt <= 0 || rect.width <= 0) return null
   return { element, left: rect.left, top: rect.top, pxPerPt: rect.width / widthPt }
}

function toPageRect(frame: PageFrame, box: ScreenBox): PageRect {
   return {
      x:      (box.left - frame.left) / frame.pxPerPt,
      y:      (box.top - frame.top) / frame.pxPerPt,
      width:  (box.right - box.left) / frame.pxPerPt,
      height: (box.bottom - box.top) / frame.pxPerPt,
   }
}

function toPageLine(frame: PageFrame, line: { left: number; right: number; y: number }): PageLine {
   return { x: (line.left - frame.left) / frame.pxPerPt, y: (line.y - frame.top) / frame.pxPerPt, width: (line.right - line.left) / frame.pxPerPt }
}

// ##############
// # PUBLIC API #
// ##############

/** The scrolling Typst page column, when a Typst page is on screen. */
export function findCanvas(): Element | null {
   return window.document.querySelector('[data-typst-canvas]')
}

/** The screen boxes of every top-level flow node. `withoutPlaced` leaves the placed items out: they sit wherever
 *  they were put, not where the text runs. */
export function readFlowBoxes(typstDocument: TypstDocument, canvas: Element, withoutPlaced = false): FlowNodeBoxes[] {
   return typstDocument.flow.flatMap((node, index) => {
      if (withoutPlaced && node.kind === 'placed') return []
      const boxes: NodeBox[] = []
      canvas.querySelectorAll(regionSelector(node.id)).forEach(element => boxes.push(nodeBoxOf(element)))
      return [{ index, boxes }]
   })
}

/** Each page's content area on screen, by page index, from the page template each page is marked with. */
export function readPageAreas(typstDocument: TypstDocument, canvas: Element): PageContentArea[] {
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

/** Every grid cell and placed item's body of the main flow, at any depth, on each page it is drawn on. */
export function readDropBodies(typstDocument: TypstDocument, canvas: Element): DropBody[] {
   const bodies: DropBody[] = []
   walkDocument(typstDocument, location => {
      const { node } = location
      if (location.region !== 'flow' || (node.kind !== 'grid' && node.kind !== 'placed')) return
      canvas.querySelectorAll(regionSelector(node.id)).forEach(element => {
         const page = pageIndexOf(element)
         const pageElement = element.closest('[data-page-index]')
         const frame = pageFrameOf(canvas, page)
         if (pageElement === null || frame === null) return
         const boxesOn = (nodeId: NodeId): NodeBox[] => {
            const boxes: NodeBox[] = []
            pageElement.querySelectorAll(regionSelector(nodeId)).forEach(child => boxes.push(nodeBoxOf(child)))
            return boxes
         }
         if (node.kind === 'placed') {
            bodies.push({
               parent:     { kind: 'body', nodeId: node.id },
               page,
               box:        unpaddedBoxOf(element),
               children:   node.body.map((child, index) => ({ index, boxes: boxesOn(child.id) })),
               listLength: node.body.length,
               replaces:   loneEmptyParagraph(node.body),
            })
            return
         }
         const cells = gridCellBoxes(node, unpaddedBoxOf(element), frame.pxPerPt, cell => cell.body.flatMap(child => boxesOn(child.id)))
         for (const { cell, box } of cells) {
            bodies.push({
               parent:     { kind: 'cell', gridId: node.id, cellId: cell.id },
               page,
               box,
               children:   cell.body.map((child, index) => ({ index, boxes: boxesOn(child.id) })),
               listLength: cell.body.length,
               replaces:   loneEmptyParagraph(cell.body),
            })
         }
      })
   })
   return bodies
}

/** What the page holds after a drop, in page points, until it shows the new block: the insertion line, the cell
 *  outlined with its line, or the body the drop fills. Null when the page is gone from the screen. */
export function holdOfDrop(canvas: Element, target: CatalogDropTarget): InsertionHold | null {
   if (target.kind === 'flow') {
      const frame = pageFrameOf(canvas, target.gap.page)
      return frame === null ? null : { page: target.gap.page, shape: { kind: 'line', line: toPageLine(frame, target.gap) } }
   }
   const { body, line } = target
   const frame = pageFrameOf(canvas, body.page)
   if (frame === null) return null
   const box = toPageRect(frame, body.box)
   if (line === null) return { page: body.page, shape: { kind: 'fill', box } }
   if (body.parent.kind === 'cell') return { page: body.page, shape: { kind: 'cell', box, line: toPageLine(frame, line) } }
   return { page: body.page, shape: { kind: 'line', line: toPageLine(frame, line) } }
}

/** The screen rect a drop's editor window opens beside when the page never shows the new block. */
export function anchorRectOfDrop(target: CatalogDropTarget): DOMRect {
   if (target.kind === 'flow') return new DOMRect(target.gap.left, target.gap.y, target.gap.right - target.gap.left, 0)
   const { box } = target.body
   return new DOMRect(box.left, box.top, box.right - box.left, box.bottom - box.top)
}

/** The page a node's last box is drawn on, or null when it draws nothing on screen. */
export function lastPageOf(canvas: Element, nodeId: NodeId): number | null {
   const id = CSS.escape(nodeId)
   const elements = canvas.querySelectorAll(`[data-region-id="${id}"], [data-break-marker-id="${id}"]`)
   return elements.length === 0 ? null : pageIndexOf(elements[elements.length - 1])
}
