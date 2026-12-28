/*
 * What a drop on the Typst page reads off it, a catalog card's or a block's moved by its grip: the boxes of the node
 * regions drawn over the pages, each page's content area, the grid cells and bodies a drop can enter, the gaps of a
 * list, where a Placed item card or a Shapes card held at a point lands, and the page point under a screen point. Read live from the
 * DOM at the moment they are needed, so a scroll or a compile landing during a drag is followed.
 */

// -- Type Imports --
import type { InsertionHold } from '../../hooks/useTypstInsertion'
import type { InsertionPlace } from '../../lib/typst/catalogInsertion'
import type { ShapePreset } from '../../lib/typst/shapePresets'
import type {
   CatalogDropTarget, DropBody, HeldAnchor, PlacedCardDrop, ScreenBox, ScreenGuide, ShapeCardDrop, TemplateBandBoxes,
} from '../../lib/typst/catalogDropTarget'
import type { CatalogBlockKind, ShapeCardKind } from '../../lib/typst/blockKinds'
import type { PlacedDrop } from '../../lib/typst/placedCommit'
import type { SnapGuide } from '../../lib/typst/placedTransform'
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { FlowNodeBoxes, InsertionGap, NodeBox, PageContentArea } from '../../lib/typst/insertionGap'
import type { FlowNode, GridNode, Length, NodeId, ParentRef, RepeatNode, TypstDocument } from '../../lib/typst/model/types'
import type { PageLine } from '../../lib/typst/heldMarks'
import type { PageRect, PageSize } from '../../lib/typst/pageContentArea'

// -- Utils Imports --
import { cardEntersBands, gridCellBoxes, isTopLevelCard, loneEmptyParagraph, placeOfDrop, resolveCatalogDrop } from '../../lib/typst/catalogDropTarget'
import { insertionGaps, nearestInsertionGap } from '../../lib/typst/insertionGap'
import { findMaster, walkDocument } from '../../lib/typst/model/nodeIndex'
import { isInTemplate } from '../../lib/typst/model/repeatPlacement'
import { resolveParent } from '../../lib/typst/model/treeUpdate'
import { pageItemAtViewCenter, pageItemDrop, templateBandRects, templateZoneAt } from '../../lib/typst/templateDropTarget'
import { contentAreaOfPage } from '../../lib/typst/pageContentArea'
import { pageFrameOf, pagePointOf, type PageFrame } from '../../lib/typst/canvasPages'
import { planPlacedDrop, planShapeDrop, placedDropFrame } from '../../lib/typst/placedCommit'
import { shapeDropSizePt } from '../../lib/typst/shapeDefaults'
import { presetDropSizePt } from '../../lib/typst/shapePresets'
import { keptOnPaper, snapMove } from '../../lib/typst/placedTransform'
import { REGION_PADDING_PX } from '../../lib/typst/svgMetrics'
import { drawnColumnSpans } from '../../lib/typst/regionGeometry'
import { copyOfAttribute, regionElementsOf, regionSelector } from '../../lib/typst/copyRegions'

// #########
// # TYPES #
// #########

// ###########
// # HELPERS #
// ###########

function pageIndexOf(element: Element): number {
   return Number(element.closest('[data-page-index]')?.getAttribute('data-page-index') ?? 0)
}

function nodeBoxOf(element: Element): NodeBox {
   const rect = element.getBoundingClientRect()
   return { page: pageIndexOf(element), top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
}

/** The screen extent of each column of a grid with an `auto` column as its page drew it, read from the lines
 *  its region carries; null for a grid without one or when the lines do not match its columns. */
function drawnColumnsOf(element: Element, grid: GridNode, frame: PageFrame): { left: number; right: number }[] | null {
   if (!grid.columns.some(track => track.kind === 'auto')) return null
   const lines = element.getAttribute('data-column-lines')
   const columns = lines === null ? null : drawnColumnSpans(lines.split(' ').map(Number), grid.columns.length)
   return columns?.map(column => ({ left: frame.left + column.x * frame.pxPerPt, right: frame.left + (column.x + column.width) * frame.pxPerPt })) ?? null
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

/** Snap guides in page points as lines across the page on screen. */
function toScreenGuides(frame: PageFrame, page: PageSize, guides: readonly SnapGuide[]): ScreenGuide[] {
   const pageBox = toScreenBox(frame, { x: 0, y: 0, width: page.widthPt, height: page.heightPt })
   return guides.map(guide => guide.orientation === 'vertical'
      ? { orientation: 'vertical', position: frame.left + guide.position * frame.pxPerPt, from: pageBox.top, to: pageBox.bottom }
      : { orientation: 'horizontal', position: frame.top + guide.position * frame.pxPerPt, from: pageBox.left, to: pageBox.right })
}

/** A page element's index, size in points and page template. */
function pageFacts(typstDocument: TypstDocument, pageElement: Element): { page: number; size: PageSize; masterId: NodeId } {
   return {
      page:     Number(pageElement.getAttribute('data-page-index')),
      size:     { widthPt: Number(pageElement.getAttribute('data-page-width-pt') ?? 0), heightPt: Number(pageElement.getAttribute('data-page-height-pt') ?? 0) },
      masterId: pageElement.getAttribute('data-page-master') ?? typstDocument.masters[0].id,
   }
}

function pageElementAt(canvas: Element, pointerX: number, pointerY: number): Element | undefined {
   return Array.from(canvas.querySelectorAll('[data-page-index]')).find(element => {
      const rect = element.getBoundingClientRect()
      return pointerX >= rect.left && pointerX <= rect.right && pointerY >= rect.top && pointerY <= rect.bottom
   })
}

/** The block a drop anchors to, as the held frame points at it on screen. */
function heldAnchorOf(frame: PageFrame, drop: PlacedDrop): HeldAnchor {
   return {
      anchorId:    drop.anchorId,
      dx:          drop.dx,
      dy:          drop.dy,
      anchorBox:   toScreenBox(frame, drop.anchorBox),
      anchorPoint: { x: frame.left + drop.reference.x * frame.pxPerPt, y: frame.top + drop.reference.y * frame.pxPerPt },
   }
}

/** Every node box drawn over the pages, in its page's points: the compile's boxes as the page shows them. */
export function readRegions(canvas: Element): ClickRegion[] {
   const regions: ClickRegion[] = []
   canvas.querySelectorAll('[data-region-id]').forEach(element => {
      const page = pageIndexOf(element)
      const frame = pageFrameOf(canvas, page)
      if (frame === null) return
      const rect = toPageRect(frame, unpaddedBoxOf(element))
      const copy = copyOfAttribute(element.getAttribute('data-region-copy'))
      regions.push({ id: element.getAttribute('data-region-id') ?? '', page, ...rect, ...(copy === null ? {} : { copy }) })
   })
   return regions
}

/** The elements standing for a node on the pages, in page order: its regions (one copy of a node of a repeat's
 *  template), or a page break's marker. */
function nodeElementsOf(canvas: Element, nodeId: NodeId): Element[] {
   const regions = regionElementsOf(canvas, nodeId, null)
   return regions.length > 0 ? regions : Array.from(canvas.querySelectorAll(`[data-break-marker-id="${CSS.escape(nodeId)}"]`))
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

/** The screen boxes of every top-level flow node (a Repeat's as a whole, not its copies'). `withoutPlaced` leaves
 *  the placed items out: they sit wherever they were put, not where the text runs. */
export function readFlowBoxes(typstDocument: TypstDocument, canvas: Element, withoutPlaced = false): FlowNodeBoxes[] {
   return typstDocument.flow.flatMap((node, index) => {
      if (withoutPlaced && node.kind === 'placed') return []
      return [{ index, boxes: regionElementsOf(canvas, node.id, null).map(nodeBoxOf) }]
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

/** A Repeat's room on each page around its copies there: a drop in it lands at the end of the template. */
function repeatRoomsOf(repeat: RepeatNode, elements: readonly Element[]): DropBody[] {
   return elements.filter(element => !element.hasAttribute('data-region-copy')).flatMap(element => {
      const pageElement = element.closest('[data-page-index]')
      const copies = pageElement === null ? [] : elements.filter(copy => copy.hasAttribute('data-region-copy') && pageElement.contains(copy)).map(unpaddedBoxOf)
      if (copies.length === 0) return []
      const room: DropBody = {
         parent:     { kind: 'body', nodeId: repeat.id },
         page:       pageIndexOf(element),
         box:        unpaddedBoxOf(element),
         children:   [],
         listLength: repeat.body.length,
         replaces:   loneEmptyParagraph(repeat.body),
         inTemplate: true,
         insideOnly: true,
         copies,
      }
      return [room]
   })
}

/** The lists of one container node a drop can enter, on each page it is drawn on (in each copy for a node of a
 *  repeat's template, which `inTemplate` says it sits in): a grid's cells, a placed item's, a columns node's or a
 *  Repeat's body, a Repeat's in each of its copies and in the room around them. Nothing for any other node, nor for
 *  a shape item, which holds nothing. */
export function readBodiesOf(canvas: Element, node: FlowNode, inTemplate = false): DropBody[] {
   if (node.kind !== 'grid' && node.kind !== 'placed' && node.kind !== 'columns' && node.kind !== 'repeat') return []
   if (node.kind === 'placed' && node.shape !== undefined) return []
   const bodies: DropBody[] = []
   const elements = Array.from(canvas.querySelectorAll(regionSelector(node.id)))
   const bodyElements = node.kind === 'repeat' ? elements.filter(element => element.hasAttribute('data-region-copy')) : elements
   // What a repeat holds is its template, and what sits in a template stays in one.
   const holdsTemplate = inTemplate || node.kind === 'repeat' || (node.kind === 'grid' && node.repeat !== undefined)
   if (node.kind === 'repeat') bodies.push(...repeatRoomsOf(node, elements))
   bodyElements.forEach(element => {
      const page = pageIndexOf(element)
      const pageElement = element.closest('[data-page-index]')
      const frame = pageFrameOf(canvas, page)
      if (pageElement === null || frame === null) return
      // What the body holds is read in the body's own copy.
      const copy = copyOfAttribute(element.getAttribute('data-region-copy'))
      const boxesOn = (nodeId: NodeId): NodeBox[] => {
         const boxes: NodeBox[] = []
         pageElement.querySelectorAll(regionSelector(nodeId, copy)).forEach(child => boxes.push(nodeBoxOf(child)))
         return boxes
      }
      if (node.kind !== 'grid') {
         bodies.push({
            parent:     { kind: 'body', nodeId: node.id },
            page,
            box:        unpaddedBoxOf(element),
            children:   node.body.map((child, index) => ({ index, boxes: boxesOn(child.id) })),
            listLength: node.body.length,
            replaces:   loneEmptyParagraph(node.body),
            ...(holdsTemplate ? { inTemplate: true } : {}),
            ...(node.kind === 'repeat' ? { insideOnly: true } : {}),
         })
         return
      }
      // A cell holding nothing is boxed under its own id.
      const cells = gridCellBoxes(node, unpaddedBoxOf(element), frame.pxPerPt, cell => (cell.body.length === 0 ? boxesOn(cell.id) : cell.body.flatMap(child => boxesOn(child.id))), drawnColumnsOf(element, node, frame))
      for (const { cell, box } of cells) {
         bodies.push({
            parent:     { kind: 'cell', gridId: node.id, cellId: cell.id },
            page,
            box,
            children:   cell.body.map((child, index) => ({ index, boxes: boxesOn(child.id) })),
            listLength: cell.body.length,
            replaces:   loneEmptyParagraph(cell.body),
            ...(holdsTemplate ? { inTemplate: true } : {}),
         })
      }
   })
   return bodies
}

/** Every grid cell, placed item's body and Repeat's template of the main flow (or, `of` 'template', of the page
 *  templates), at any depth, on each page it is drawn on. */
export function readDropBodies(typstDocument: TypstDocument, canvas: Element, of: 'flow' | 'template' = 'flow'): DropBody[] {
   const bodies: DropBody[] = []
   walkDocument(typstDocument, location => {
      const { node } = location
      if ((location.region === 'flow') !== (of === 'flow') || (node.kind !== 'grid' && node.kind !== 'placed' && node.kind !== 'repeat')) return
      bodies.push(...readBodiesOf(canvas, node, isInTemplate(typstDocument, location.ancestors)))
   })
   return bodies
}

/** The gap of `parent`'s list nearest `pointerY` on page `page`, its line across the page's content area, from the
 *  boxes its nodes draw on that page. Null when the page is not drawn or the list is gone. */
export function readListGap(typstDocument: TypstDocument, canvas: Element, parent: ParentRef, page: number, pointerY: number): InsertionGap | null {
   const list = resolveParent(typstDocument, parent)?.list
   const pageElement = canvas.querySelector(`[data-page-index="${page}"]`)
   if (list === undefined || pageElement === null) return null
   const children = list.map((node, index) => ({ index, boxes: regionElementsOf(pageElement, node.id, null).map(nodeBoxOf) }))
   return nearestInsertionGap(insertionGaps(children, list.length, readPageAreas(typstDocument, canvas), page), pointerY)
}

/** What the page holds after a drop, in page points, until it shows the new block: the insertion line, the cell
 *  outlined with its line, or the body the drop fills. Null when the page is gone from the screen. */
export function holdOfDrop(canvas: Element, target: CatalogDropTarget): InsertionHold | null {
   if (target.kind === 'placed' || target.kind === 'pageItem' || target.kind === 'shape') return { page: target.drop.page, shape: { kind: 'outline', box: target.drop.framePt } }
   if (target.kind === 'flow' || target.kind === 'band') {
      const gap = target.kind === 'flow' ? target.gap : target.drop.line
      const frame = pageFrameOf(canvas, gap.page)
      return frame === null ? null : { page: gap.page, shape: { kind: 'line', line: toPageLine(frame, gap) } }
   }
   const { body, line } = target
   const frame = pageFrameOf(canvas, body.page)
   if (frame === null) return null
   const box = toPageRect(frame, body.box)
   if (line === null) return { page: body.page, shape: { kind: 'fill', box } }
   if (body.parent.kind === 'cell') return { page: body.page, shape: { kind: 'cell', box, line: toPageLine(frame, line) } }
   return { page: body.page, shape: { kind: 'line', line: toPageLine(frame, line) } }
}

/** The line an insert above or below a node holds on the page until the page shows the new block: along the top
 *  edge of the node's first box, or the bottom edge of its last. Null when the node draws nothing on screen. */
export function besideHold(canvas: Element, nodeId: NodeId, side: 'above' | 'below'): InsertionHold | null {
   const elements = nodeElementsOf(canvas, nodeId)
   const element = side === 'above' ? elements[0] : elements[elements.length - 1]
   if (element === undefined) return null
   const page = pageIndexOf(element)
   const frame = pageFrameOf(canvas, page)
   if (frame === null) return { page, shape: null }
   const box = element.hasAttribute('data-region-id') ? unpaddedBoxOf(element) : element.getBoundingClientRect()
   const line = toPageLine(frame, { left: box.left, right: box.right, y: side === 'above' ? box.top : box.bottom })
   return { page, shape: { kind: 'line', line } }
}

/** The screen rect a drop's editor window opens beside when the page never shows the new block. */
export function anchorRectOfDrop(target: CatalogDropTarget): DOMRect {
   if (target.kind === 'flow' || target.kind === 'band') {
      const gap = target.kind === 'flow' ? target.gap : target.drop.line
      return new DOMRect(gap.left, gap.y, gap.right - gap.left, 0)
   }
   const box = target.kind === 'placed' || target.kind === 'pageItem' || target.kind === 'shape' ? target.drop.frame : target.body.box
   return new DOMRect(box.left, box.top, box.right - box.left, box.bottom - box.top)
}

/** The page a node's last box is drawn on, or null when it draws nothing on screen. */
export function lastPageOf(canvas: Element, nodeId: NodeId): number | null {
   const elements = nodeElementsOf(canvas, nodeId)
   return elements.length === 0 ? null : pageIndexOf(elements[elements.length - 1])
}

/** Where a Placed item card held at the pointer lands: a frame centered on the pointer, snapped to the margins
 *  and the blocks around it (not with `free`) and held on the paper, anchored to the block under its top edge. Null off the pages, or
 *  over a page no block starts on. */
export function readPlacedDrop(typstDocument: TypstDocument, canvas: Element, pointerX: number, pointerY: number, free: boolean): PlacedCardDrop | null {
   const pageElement = pageElementAt(canvas, pointerX, pointerY)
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
   const snapped = keptOnPaper(snapMove(placedDropFrame(pointer), targets, SNAP_THRESHOLD_PX / frame.pxPerPt, free), 0, size)
   const drop = planPlacedDrop(typstDocument, page, snapped.rect, regions)
   if (drop === null) return null
   return {
      page,
      frame:   toScreenBox(frame, snapped.rect),
      framePt: snapped.rect,
      guides:  toScreenGuides(frame, size, snapped.guides),
      ...heldAnchorOf(frame, drop),
   }
}

/** The drop a Shapes card makes on one page with its frame centered on `centerOf(frame)` (a page point): snapped to the
 *  page's text area and its center lines (not with `free`), held on the paper, placed behind the text where
 *  planShapeDrop puts it. A library `preset` sets the frame's size in place of the card's. Null when the page or its template
 *  is gone, or when the open template `templateMasterId` is not the one the page is laid out with. */
function shapeDropOn(
   typstDocument:    TypstDocument,
   canvas:           Element,
   pageElement:      Element,
   templateMasterId: NodeId | null,
   kind:             ShapeCardKind,
   centerOf:         (frame: PageFrame) => { x: number; y: number },
   free:             boolean,
   preset?:          ShapePreset,
): ShapeCardDrop | null {
   const { page, size, masterId } = pageFacts(typstDocument, pageElement)
   const frame = pageFrameOf(canvas, page)
   const master = findMaster(typstDocument, masterId)
   if (frame === null || master === null || (templateMasterId !== null && masterId !== templateMasterId)) return null
   const targets = [contentAreaOfPage(master, page, size), { x: 0, y: 0, width: size.widthPt, height: size.heightPt }]
   const held = placedDropFrame(centerOf(frame), preset === undefined ? shapeDropSizePt(kind) : presetDropSizePt(preset))
   const snapped = keptOnPaper(snapMove(held, targets, SNAP_THRESHOLD_PX / frame.pxPerPt, free), 0, size)
   const inTemplate = templateMasterId !== null
   const drop = planShapeDrop(typstDocument, {
      page, frameRect: snapped.rect, pageSize: size, masterId, inTemplate, regions: inTemplate ? [] : readRegions(canvas),
   })
   const bandRects = templateMasterId === null ? null : templateBandRects(master, size)
   return {
      page,
      frame:   toScreenBox(frame, snapped.rect),
      framePt: snapped.rect,
      guides:  toScreenGuides(frame, size, snapped.guides),
      ...(drop.kind === 'anchored' ? { kind: drop.kind, ...heldAnchorOf(frame, drop) } : drop),
      bands:   bandRects === null ? null : { header: toScreenBox(frame, bandRects.header), footer: toScreenBox(frame, bandRects.footer) },
   }
}

/**
 * Where a Shapes card held at the pointer lands: its frame at its drop size, centered on the pointer, snapped to the
 * page's text area and its center lines (not with `free`) and held on the paper, anchored behind the text to the block
 * under its top edge, or a page item on a page with none. While the template `templateMasterId` is open, only over a page laid out with it. Null off the pages.
 */
export function readShapeDrop(
   typstDocument:    TypstDocument,
   canvas:           Element,
   templateMasterId: NodeId | null,
   kind:             ShapeCardKind,
   pointerX:         number,
   pointerY:         number,
   free:             boolean,
   preset?:          ShapePreset,
): ShapeCardDrop | null {
   const pageElement = pageElementAt(canvas, pointerX, pointerY)
   if (pageElement === undefined) return null
   return shapeDropOn(typstDocument, canvas, pageElement, templateMasterId, kind, frame => pagePointOf(frame, pointerX, pointerY), free, preset)
}

/** Where a Shapes card clicked lands: centered in the part of the page in view, on the page most in view (among those
 *  laid out with the open template `templateMasterId`, when one is open). Null when none is on screen. */
export function readShapeClickDrop(
   typstDocument:    TypstDocument,
   canvas:           Element,
   templateMasterId: NodeId | null,
   kind:             ShapeCardKind,
   preset?:          ShapePreset,
): ShapeCardDrop | null {
   const view = canvas.getBoundingClientRect()
   let best: { element: Element; shown: number } | null = null
   for (const element of Array.from(canvas.querySelectorAll('[data-page-index]'))) {
      if (templateMasterId !== null && (element.getAttribute('data-page-master') ?? '') !== templateMasterId) continue
      const rect = element.getBoundingClientRect()
      const shown = Math.max(0, Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top))
      if (shown > 0 && (best === null || shown > best.shown)) best = { element, shown }
   }
   if (best === null) return null
   const rect = best.element.getBoundingClientRect()
   const center = {
      x: (rect.left + rect.right) / 2,
      y: (Math.max(rect.top, view.top) + Math.min(rect.bottom, view.bottom)) / 2,
   }
   return shapeDropOn(typstDocument, canvas, best.element, templateMasterId, kind, frame => pagePointOf(frame, center.x, center.y), false, preset)
}

/** Where a click on a Shapes card, or on a library preset, inserts: the place and the mark the page holds until it
 *  shows the shape. Null when no page is in view. */
export function shapeClickPlacement(
   typstDocument:    TypstDocument,
   canvas:           Element,
   templateMasterId: NodeId | null,
   kind:             ShapeCardKind,
   preset?:          ShapePreset,
): { place: InsertionPlace; hold: InsertionHold | null } | null {
   const drop = readShapeClickDrop(typstDocument, canvas, templateMasterId, kind, preset)
   if (drop === null) return null
   const target: CatalogDropTarget = { kind: 'shape', drop }
   return { place: placeOfDrop(target), hold: holdOfDrop(canvas, target) }
}

// ##################
// # TEMPLATE DROPS #
// ##################

// How close to a band, in points, a card already counts as over it.
const BAND_TOLERANCE_PT = 3

/**
 * Where a card held at the pointer lands while the page template `masterId` is open: inside a cell of a template
 * grid or the body of a page item under the pointer, else a gap of the header or footer band's every-page flow
 * when the pointer is over that band (and the card may join a band), else a new item of the template where the
 * card is held, snapped unless `free`. Null off the pages, over a page laid out with another template, and for a
 * page break.
 */
export function readTemplateDrop(
   typstDocument: TypstDocument,
   canvas:        Element,
   masterId:      NodeId,
   kind:          CatalogBlockKind,
   pointerX:      number,
   pointerY:      number,
   free:          boolean,
): CatalogDropTarget | null {
   const pageElement = pageElementAt(canvas, pointerX, pointerY)
   const master = findMaster(typstDocument, masterId)
   if (pageElement === undefined || master === null || isTopLevelCard(kind)) return null
   const { page, size, masterId: pageMasterId } = pageFacts(typstDocument, pageElement)
   const frame = pageFrameOf(canvas, page)
   if (frame === null || pageMasterId !== masterId) return null
   const bandRects = templateBandRects(master, size)
   const bands: TemplateBandBoxes = { header: toScreenBox(frame, bandRects.header), footer: toScreenBox(frame, bandRects.footer) }
   const pointer = pagePointOf(frame, pointerX, pointerY)
   // A cell of a header grid or the body of a page item takes a card held over it, as the flow's do.
   const bodies = readDropBodies(typstDocument, canvas, 'template').filter(body => body.page === page)
   const inBody = resolveCatalogDrop(kind, pointerX, pointerY, null, bodies)
   if (inBody !== null) return inBody
   const zone = cardEntersBands(kind) ? templateZoneAt(bandRects, pointer.y, BAND_TOLERANCE_PT) : 'page'
   if (zone !== 'page') {
      const list = master[zone] ?? []
      const children = list.map((node, index) => {
         const boxes: NodeBox[] = []
         pageElement.querySelectorAll(regionSelector(node.id)).forEach(element => boxes.push(nodeBoxOf(element)))
         return { index, boxes }
      })
      const box = bands[zone]
      const areas: PageContentArea[] = []
      areas[page] = { top: box.top, left: box.left, right: box.right }
      const line = nearestInsertionGap(insertionGaps(children, list.length, areas, page), pointerY)
      if (line === null) return null
      return { kind: 'band', drop: { masterId, band: zone, page, index: line.index, line, bands } }
   }
   const area = contentAreaOfPage(master, page, size)
   const drop = pageItemDrop(pointer, size, area, SNAP_THRESHOLD_PX / frame.pxPerPt, free)
   return {
      kind: 'pageItem',
      drop: {
         masterId, page, bands, dx: drop.dx, dy: drop.dy,
         frame:   toScreenBox(frame, drop.frame),
         framePt: drop.frame,
         guides:  toScreenGuides(frame, size, drop.guides),
      },
   }
}

/** Where a card clicked while the page template `masterId` is open lands: a new item at the center of the part of
 *  the page in view, on the page most in view among those laid out with the template. Null when none is on
 *  screen. */
export function readTemplateClickDrop(
   typstDocument: TypstDocument,
   canvas:        Element,
   masterId:      NodeId,
): { page: number; framePt: PageRect; frame: ScreenBox; dx: Length; dy: Length } | null {
   const master = findMaster(typstDocument, masterId)
   if (master === null) return null
   const view = canvas.getBoundingClientRect()
   let best: { element: Element; shown: number } | null = null
   for (const element of Array.from(canvas.querySelectorAll('[data-page-index]'))) {
      if ((element.getAttribute('data-page-master') ?? '') !== masterId) continue
      const rect = element.getBoundingClientRect()
      const shown = Math.max(0, Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top))
      if (shown > 0 && (best === null || shown > best.shown)) best = { element, shown }
   }
   if (best === null) return null
   const { page, size } = pageFacts(typstDocument, best.element)
   const frame = pageFrameOf(canvas, page)
   if (frame === null) return null
   const rect = best.element.getBoundingClientRect()
   const visible = toPageRect(frame, { left: rect.left, right: rect.right, top: Math.max(rect.top, view.top), bottom: Math.min(rect.bottom, view.bottom) })
   const drop = pageItemAtViewCenter(visible, size, contentAreaOfPage(master, page, size), SNAP_THRESHOLD_PX / frame.pxPerPt)
   return { page, framePt: drop.frame, frame: toScreenBox(frame, drop.frame), dx: drop.dx, dy: drop.dy }
}
