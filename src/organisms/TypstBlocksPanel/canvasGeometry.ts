/*
 * What the Blocks panel reads off the Typst page while it inserts: the boxes of the node regions drawn over the
 * pages, each page's content area, the grid cells and placed bodies a drop can enter, where a Placed item card held
 * at a point lands, and the page point under a screen point. Read live from the DOM at the moment they are needed,
 * so a scroll or a compile landing during a drag is followed.
 */

// -- Type Imports --
import type { InsertionHold } from '../../hooks/useTypstInsertion'
import type { CatalogDropTarget, DropBody, PlacedCardDrop, ScreenBox } from '../../lib/typst/catalogDropTarget'
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { FlowNodeBoxes, NodeBox, PageContentArea } from '../../lib/typst/insertionGap'
import type { NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { PageLine } from '../../lib/typst/heldMarks'
import type { PageRect } from '../../lib/typst/pageContentArea'

// -- Utils Imports --
import { gridCellBoxes, loneEmptyParagraph } from '../../lib/typst/catalogDropTarget'
import { findMaster, walkDocument } from '../../lib/typst/model/nodeIndex'
import { contentAreaOfPage } from '../../lib/typst/pageContentArea'
import { pageFrameOf, pagePointOf, type PageFrame } from '../../lib/typst/canvasPages'
import { planPlacedDrop, placedDropFrame } from '../../lib/typst/placedCommit'
import { snapMove } from '../../lib/typst/placedTransform'
import { REGION_PADDING_PX } from '../../lib/typst/svgMetrics'

// #########
// # TYPES #
// #########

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

// How close on screen a held frame's edge has to come to a line to be caught by it.
const SNAP_THRESHOLD_PX = 6

function toPageRect(frame: PageFrame, box: ScreenBox): PageRect {
   return {
      x:      (box.left - frame.left) / frame.pxPerPt,
      y:      (box.top - frame.top) / frame.pxPerPt,
      width:  (box.right - box.left) / frame.pxPerPt,
      height: (box.bottom - box.top) / frame.pxPerPt,
   }
}

function toScreenBox(frame: PageFrame, rect: PageRect): ScreenBox {
   return {
      left:   frame.left + rect.x * frame.pxPerPt,
      top:    frame.top + rect.y * frame.pxPerPt,
      right:  frame.left + (rect.x + rect.width) * frame.pxPerPt,
      bottom: frame.top + (rect.y + rect.height) * frame.pxPerPt,
   }
}

/** Every node box drawn over the pages, in its page's points: the compile's boxes as the page shows them. */
function readRegions(canvas: Element): ClickRegion[] {
   const regions: ClickRegion[] = []
   canvas.querySelectorAll('[data-region-id]').forEach(element => {
      const page = pageIndexOf(element)
      const frame = pageFrameOf(canvas, page)
      if (frame === null) return
      const rect = toPageRect(frame, unpaddedBoxOf(element))
      regions.push({ id: element.getAttribute('data-region-id') ?? '', page, ...rect })
   })
   return regions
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
   if (target.kind === 'placed') return { page: target.drop.page, shape: { kind: 'outline', box: target.drop.framePt } }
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
   const box = target.kind === 'placed' ? target.drop.frame : target.body.box
   return new DOMRect(box.left, box.top, box.right - box.left, box.bottom - box.top)
}

/** The page a node's last box is drawn on, or null when it draws nothing on screen. */
export function lastPageOf(canvas: Element, nodeId: NodeId): number | null {
   const id = CSS.escape(nodeId)
   const elements = canvas.querySelectorAll(`[data-region-id="${id}"], [data-break-marker-id="${id}"]`)
   return elements.length === 0 ? null : pageIndexOf(elements[elements.length - 1])
}

/** Where a Placed item card held at the pointer lands: a frame centered on the pointer, snapped to the margins
 *  and the blocks around it (not with `free`), anchored to the block under its top edge. Null off the pages, or
 *  over a page no block starts on. */
export function readPlacedDrop(typstDocument: TypstDocument, canvas: Element, pointerX: number, pointerY: number, free: boolean): PlacedCardDrop | null {
   const pageElement = Array.from(canvas.querySelectorAll('[data-page-index]')).find(element => {
      const rect = element.getBoundingClientRect()
      return pointerX >= rect.left && pointerX <= rect.right && pointerY >= rect.top && pointerY <= rect.bottom
   })
   if (pageElement === undefined) return null
   const page = Number(pageElement.getAttribute('data-page-index'))
   const frame = pageFrameOf(canvas, page)
   if (frame === null) return null
   const size = { widthPt: Number(pageElement.getAttribute('data-page-width-pt') ?? 0), heightPt: Number(pageElement.getAttribute('data-page-height-pt') ?? 0) }
   const master = findMaster(typstDocument, pageElement.getAttribute('data-page-master') ?? '') ?? typstDocument.masters[0]
   const area = contentAreaOfPage(master, page, size)
   const regions = readRegions(canvas)
   const flowBoxes = regions.filter(region => region.page === page && typstDocument.flow.some(node => node.id === region.id && node.kind !== 'placed'))
   const pointer = pagePointOf(frame, pointerX, pointerY)
   const targets = [area, { x: 0, y: 0, width: size.widthPt, height: size.heightPt }, ...flowBoxes]
   const snapped = snapMove(placedDropFrame(pointer), targets, SNAP_THRESHOLD_PX / frame.pxPerPt, free)
   const drop = planPlacedDrop(typstDocument, page, snapped.rect, regions)
   const anchor = drop === null ? undefined : regions.find(region => region.id === drop.anchorId && region.page === page)
   if (drop === null || anchor === undefined) return null
   const pageBox = toScreenBox(frame, { x: 0, y: 0, width: size.widthPt, height: size.heightPt })
   return {
      page,
      frame:       toScreenBox(frame, snapped.rect),
      framePt:     snapped.rect,
      anchorId:    drop.anchorId,
      dx:          drop.dx,
      dy:          drop.dy,
      anchorBox:   toScreenBox(frame, anchor),
      anchorPoint: { x: frame.left + drop.reference.x * frame.pxPerPt, y: frame.top + drop.reference.y * frame.pxPerPt },
      guides:      snapped.guides.map(guide => guide.orientation === 'vertical'
         ? { orientation: 'vertical', position: frame.left + guide.position * frame.pxPerPt, from: pageBox.top, to: pageBox.bottom }
         : { orientation: 'horizontal', position: frame.top + guide.position * frame.pxPerPt, from: pageBox.left, to: pageBox.right }),
   }
}
