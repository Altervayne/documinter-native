/*
 * Where a catalog card dropped on the page lands: in the main flow between two top-level nodes, or inside a grid
 * cell, a placed item's body or a Repeat's template when the pointer is over one or near it. The innermost body
 * under the pointer wins, so a cell inside a placed item takes the drop, and a cell holding nothing takes it as its
 * content. In a cell the line spans the cell only, inside the cell's outline; a placed item's body that holds
 * nothing but one empty paragraph is filled by the drop instead. Either way the new block replaces a lone empty
 * paragraph. A Repeat's template is drawn once per copy: a drop inside a copy lands in the template where it falls
 * in that copy, a drop in the room between copies at the template's end, and above the first copy or below the last
 * one in the Repeat's own list. A page break never enters a body, a placed item card keeps to the flow, and a Repeat
 * card never enters a template. Boxes are screen rects read from the regions drawn over the pages.
 */

// -- Type Imports --
import type { CatalogBlockKind } from './blockKinds'
import type { InsertionPlace } from './catalogInsertion'
import type { FlowNodeBoxes, InsertionGap, NodeBox, PageContentArea } from './insertionGap'
import type { FlowNode, GridCell, GridNode, Length, MasterPages, NodeId, ParentRef, PlacedLock } from './model/types'
import type { PageRect } from './pageContentArea'
import type { TemplateBand } from './templateDropTarget'

// -- Utils Imports --
import { isShapeCardKind } from './blockKinds'
import { isEmptyNode } from './emptyNodes'
import { insertionGaps, nearestInsertionGap } from './insertionGap'
import { masterRegionParent } from './model/nodeIndex'
import { lengthToPt } from './pageContentArea'
import { trackWidths } from './regionGeometry'

// #########
// # TYPES #
// #########

/** A rect on screen, in viewport pixels. */
export interface ScreenBox {
   left:   number
   top:    number
   right:  number
   bottom: number
}

/** The lists a drop can enter besides the main flow. */
export type BodyParent = Extract<ParentRef, { kind: 'cell' } | { kind: 'body' }>

/** A grid cell or a placed item's body drawn on one page: its box, and the boxes its nodes draw there. */
export interface DropBody {
   parent:     BodyParent
   page:       number
   box:        ScreenBox
   children:   readonly FlowNodeBoxes[]
   listLength: number
   /** The lone empty paragraph a drop replaces, null when the body holds anything else. */
   replaces:   NodeId | null
   /** A body of a repeat's template (a Repeat's copy, a cell of a repeated row, anything inside them). */
   inTemplate?: boolean
   /** A Repeat's copy or its room: it takes the pointer only inside its box, so the room between copies is the
    *  Repeat's own and a pointer above or below the copies is the flow's. */
   insideOnly?: boolean
   /** The room of a Repeat on a page around its copies there (`box` its whole extent): a drop lands at the end of
    *  the template, its line under the copy nearest the pointer. */
   copies?:    readonly ScreenBox[]
}

/** The block a held frame anchors to, with the offsets from it, its box and its reference point on screen. */
export interface HeldAnchor {
   anchorId:    NodeId
   dx:          Length
   dy:          Length
   anchorBox:   ScreenBox
   anchorPoint: { x: number; y: number }
}

/** A Placed item card held over a page: the frame it lands as, on screen and in page points, the block it anchors
 *  to, and the guides the frame snapped to (screen x of a vertical line, screen y of a horizontal one, across the
 *  page's screen extent). */
export interface PlacedCardDrop extends HeldAnchor {
   page:        number
   frame:       ScreenBox
   framePt:     PageRect
   guides:      readonly ScreenGuide[]
}

/** A guide a held frame snapped to, on screen: the x of a vertical line or the y of a horizontal one, across the
 *  page's screen extent. */
export interface ScreenGuide {
   orientation: 'vertical' | 'horizontal'
   position:    number
   from:        number
   to:          number
}

/** The header and footer bands of the page a card is held over while its template is open, on screen. */
export interface TemplateBandBoxes {
   header: ScreenBox
   footer: ScreenBox
}

/** A card held over a band of the open template: the gap of the band's every-page flow it lands in. */
export interface TemplateBandDrop {
   masterId: NodeId
   band:     TemplateBand
   page:     number
   index:    number
   line:     InsertionGap
   bands:    TemplateBandBoxes
}

/** A card held over the page of the open template, outside the bands: the page item it makes there. */
export interface TemplatePageDrop {
   masterId: NodeId
   page:     number
   frame:    ScreenBox
   framePt:  PageRect
   dx:       Length
   dy:       Length
   guides:   readonly ScreenGuide[]
   bands:    TemplateBandBoxes
}

/** A Shapes card held over a page: the frame it lands as, on screen and in page points, the guides it snapped to,
 *  and the item it makes there, behind the text. On a document page it is anchored to the block under it, or, with
 *  none to anchor to, a page item on its template's list for that page, free; on the open template, a page item of
 *  its every-page list, position locked. `bands` while the template is open. */
export type ShapeCardDrop = {
   page:     number
   frame:    ScreenBox
   framePt:  PageRect
   guides:   readonly ScreenGuide[]
   bands:    TemplateBandBoxes | null
} & (
   | { kind: 'anchored' } & HeldAnchor
   | { kind: 'page'; masterId: NodeId; pages: MasterPages | null; dx: Length; dy: Length; lock: PlacedLock | null }
)

/** A position in a body with the line drawn for it (none when the drop fills the body) and the lone empty
 *  paragraph the dropped block takes the place of, if any. */
export interface BodyDropTarget {
   kind:     'body'
   body:     DropBody
   index:    number
   line:     InsertionGap | null
   replaces: NodeId | null
}

/** A resolved drop: a gap of the main flow, a position in a body, a placed item landing where the card is held, a
 *  new shape landing where it is held, or, while a page template is open, a gap of a header or footer band or a new item of
 *  the template. */
export type CatalogDropTarget =
   | { kind: 'flow'; gap: InsertionGap }
   | BodyDropTarget
   | { kind: 'placed'; drop: PlacedCardDrop }
   | { kind: 'band'; drop: TemplateBandDrop }
   | { kind: 'pageItem'; drop: TemplatePageDrop }
   | { kind: 'shape'; drop: ShapeCardDrop }

// #############
// # CONSTANTS #
// #############

// How far past a body's box, in screen pixels, the pointer still enters it: the page draws a node's ring and its
// empty placeholder padded around its box, and a dragged ghost hangs below the pointer.
const BODY_REACH_ACROSS_PX = 4
const BODY_REACH_ABOVE_PX = 6
const BODY_REACH_BELOW_PX = 10

// ###########
// # HELPERS #
// ###########

function contains(box: ScreenBox, x: number, y: number): boolean {
   return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

function withinReach(box: ScreenBox, x: number, y: number): boolean {
   return contains({
      left:   box.left - BODY_REACH_ACROSS_PX,
      right:  box.right + BODY_REACH_ACROSS_PX,
      top:    box.top - BODY_REACH_ABOVE_PX,
      bottom: box.bottom + BODY_REACH_BELOW_PX,
   }, x, y)
}

function areaOf(box: ScreenBox): number {
   return (box.right - box.left) * (box.bottom - box.top)
}

// ##############
// # PUBLIC API #
// ##############

/** Whether a card's block sits at the top level of the main flow only. */
export function isTopLevelCard(kind: CatalogBlockKind): boolean {
   return kind === 'page-break' || kind === 'contents'
}

/** Whether a card's block may land inside a cell or a body. */
export function cardEntersBodies(kind: CatalogBlockKind): boolean {
   return !isTopLevelCard(kind) && kind !== 'placed' && !isShapeCardKind(kind)
}

/** Whether a card's block may land in this body: a Repeat never joins a template (repeats do not nest). */
function cardEntersBody(kind: CatalogBlockKind, body: DropBody): boolean {
   return kind !== 'repeat' || body.inTemplate !== true
}

/** The box among `boxes` nearest a point, by the distance from the point to each box. */
function nearestBox(boxes: readonly ScreenBox[], x: number, y: number): ScreenBox | null {
   let found: { box: ScreenBox; distance: number } | null = null
   for (const box of boxes) {
      const dx = Math.max(box.left - x, 0, x - box.right)
      const dy = Math.max(box.top - y, 0, y - box.bottom)
      const distance = dx * dx + dy * dy
      if (found === null || distance < found.distance) found = { box, distance }
   }
   return found?.box ?? null
}

/** Whether a card's block may join a header or footer band of a page template; a Placed item card and a Shapes card
 *  make a page item of it wherever they are held, and a page break or a table of contents has no place in a template. */
export function cardEntersBands(kind: CatalogBlockKind): boolean {
   return !isTopLevelCard(kind) && kind !== 'placed' && !isShapeCardKind(kind)
}

/** The id of a list's only node when it is an empty paragraph, the one a drop into the list replaces. */
export function loneEmptyParagraph(list: readonly FlowNode[]): NodeId | null {
   if (list.length !== 1) return null
   const only = list[0]
   return only.kind === 'block' && only.type === 'p' && isEmptyNode(only) ? only.id : null
}

/**
 * The screen box of each cell of `grid` drawn on one page. Across, a cell covers its tracks as the page lays them
 * out in `gridBox` (`pxPerPt` converts the model's lengths). Down, a row spans the boxes its cells draw on the page
 * (`contentOf`: a cell's nodes, or the blank line a cell holding nothing keeps), from the grid's top for the first
 * row to its bottom for the last, rows meeting halfway between them. A cell whose row draws nothing on the page is
 * left out. `drawnColumns` holds the screen extent of each column as the page drew it, which an `auto` column
 * needs; without it, an `auto` column takes a one-`fr` share.
 */
export function gridCellBoxes(
   grid:          GridNode,
   gridBox:       ScreenBox,
   pxPerPt:       number,
   contentOf:     (cell: GridCell) => readonly NodeBox[],
   drawnColumns:  readonly { left: number; right: number }[] | null = null,
): { cell: GridCell; box: ScreenBox }[] {
   if (pxPerPt <= 0) return []
   const gutterPt = grid.columnGap === undefined ? 0 : lengthToPt(grid.columnGap)
   const widthsPt = trackWidths(grid.columns, (gridBox.right - gridBox.left) / pxPerPt, gutterPt)
   const columnCount = Math.max(1, widthsPt.length)
   const drawn = drawnColumns !== null && drawnColumns.length === columnCount ? drawnColumns : null

   const cells: { cell: GridCell; row: number; left: number; right: number }[] = []
   const rowExtents = new Map<number, { top: number; bottom: number }>()
   let position = 0
   for (const cell of grid.cells) {
      const column = position % columnCount
      const span = Math.min(cell.colSpan ?? 1, columnCount - column)
      const startPt = widthsPt.slice(0, column).reduce((total, width) => total + width + gutterPt, 0)
      const widthPt = widthsPt.slice(column, column + span).reduce((total, width) => total + width, 0) + gutterPt * (span - 1)
      const row = Math.floor(position / columnCount)
      const left = drawn === null ? gridBox.left + startPt * pxPerPt : drawn[column].left
      cells.push({ cell, row, left, right: drawn === null ? left + widthPt * pxPerPt : drawn[column + span - 1].right })
      for (const box of contentOf(cell)) {
         const extent = rowExtents.get(row)
         rowExtents.set(row, extent === undefined
            ? { top: box.top, bottom: box.bottom }
            : { top: Math.min(extent.top, box.top), bottom: Math.max(extent.bottom, box.bottom) })
      }
      position += span
   }

   const rows = [...rowExtents.keys()].sort((first, second) => first - second)
   const rowBounds = new Map<number, { top: number; bottom: number }>()
   rows.forEach((row, rowPosition) => {
      const extent = rowExtents.get(row)
      const previous = rowExtents.get(rows[rowPosition - 1])
      const next = rowExtents.get(rows[rowPosition + 1])
      if (extent === undefined) return
      rowBounds.set(row, {
         top:    previous === undefined ? gridBox.top : (previous.bottom + extent.top) / 2,
         bottom: next === undefined ? gridBox.bottom : (extent.bottom + next.top) / 2,
      })
   })

   return cells.flatMap(({ cell, row, left, right }) => {
      const bounds = rowBounds.get(row)
      return bounds === undefined ? [] : [{ cell, box: { left, right, top: bounds.top, bottom: bounds.bottom } }]
   })
}

/** The body a drop at the pointer enters: among the bodies within reach of it, one whose own box holds the pointer
 *  before one it only comes near, then the innermost (the smallest). Null with none in reach. */
export function bodyAtPointer(bodies: readonly DropBody[], pointerX: number, pointerY: number): DropBody | null {
   let found: { body: DropBody; isInside: boolean } | null = null
   for (const body of bodies) {
      if (body.insideOnly === true ? !contains(body.box, pointerX, pointerY) : !withinReach(body.box, pointerX, pointerY)) continue
      const isInside = contains(body.box, pointerX, pointerY)
      const isBetter = found === null
         || (isInside && !found.isInside)
         || (isInside === found.isInside && areaOf(body.box) < areaOf(found.body.box))
      if (isBetter) found = { body, isInside }
   }
   return found?.body ?? null
}

/** Where a drop into `body` at the pointer lands. In a cell, the nearest gap between its nodes, the line spanning
 *  the cell; over a lone empty paragraph, the gap after it, the dropped block taking its place; in a cell holding
 *  nothing, its one place, the line across the middle of the cell. A placed item's body or a Repeat's template
 *  holding nothing or a lone empty paragraph is filled; else its nearest gap, as in a cell. Between a Repeat's
 *  copies, the template's end, the line under the nearest copy. */
export function bodyDropTarget(body: DropBody, pointerY: number, pointerX = body.box.left): BodyDropTarget {
   const { replaces, box } = body
   const fills = body.parent.kind === 'body' && (replaces !== null || body.listLength === 0)
   if (fills) return { kind: 'body', body, index: 0, line: null, replaces }
   if (body.copies !== undefined) {
      const copy = nearestBox(body.copies, pointerX, pointerY) ?? box
      return { kind: 'body', body, index: body.listLength, line: { index: body.listLength, page: body.page, y: copy.bottom, left: copy.left, right: copy.right }, replaces: null }
   }
   if (body.listLength === 0) {
      const line = { index: 0, page: body.page, y: (box.top + box.bottom) / 2, left: box.left, right: box.right }
      return { kind: 'body', body, index: 0, line, replaces: null }
   }
   const areas: PageContentArea[] = []
   areas[body.page] = { top: box.top, left: box.left, right: box.right }
   const gaps = insertionGaps(body.children, body.listLength, areas, body.page)
   const gap = replaces !== null ? gaps[gaps.length - 1] ?? null : nearestInsertionGap(gaps, pointerY)
   return { kind: 'body', body, index: replaces !== null ? 0 : gap?.index ?? body.listLength, line: gap, replaces }
}

/** The drop a card released at the pointer makes: into the innermost body under it when the card may enter one,
 *  else into `flowGap`, the nearest gap of the main flow (null off the page). */
export function resolveCatalogDrop(kind: CatalogBlockKind, pointerX: number, pointerY: number, flowGap: InsertionGap | null, bodies: readonly DropBody[]): CatalogDropTarget | null {
   const body = cardEntersBodies(kind) ? bodyAtPointer(bodies.filter(candidate => cardEntersBody(kind, candidate)), pointerX, pointerY) : null
   if (body !== null) return bodyDropTarget(body, pointerY, pointerX)
   return flowGap === null ? null : { kind: 'flow', gap: flowGap }
}

/** Where a resolved drop puts the new block. A page item gets its id here, so each call makes a new one. */
export function placeOfDrop(target: CatalogDropTarget): InsertionPlace {
   switch (target.kind) {
      case 'flow':     return { kind: 'flowIndex', index: target.gap.index }
      case 'placed':   return { kind: 'anchored', anchorId: target.drop.anchorId, dx: target.drop.dx, dy: target.drop.dy }
      case 'body':     return { kind: 'body', parent: target.body.parent, index: target.index, replaces: target.replaces }
      case 'band':     return { kind: 'body', parent: masterRegionParent(target.drop.masterId, target.drop.band, null), index: target.drop.index, replaces: null }
      case 'pageItem': return { kind: 'pageItem', masterId: target.drop.masterId, itemId: crypto.randomUUID(), dx: target.drop.dx, dy: target.drop.dy }
      case 'shape': {
         const { drop } = target
         if (drop.kind === 'anchored') return { kind: 'anchored', anchorId: drop.anchorId, dx: drop.dx, dy: drop.dy }
         return { kind: 'pageShape', masterId: drop.masterId, pages: drop.pages, dx: drop.dx, dy: drop.dy, lock: drop.lock }
      }
   }
}

/** The list and the index a drop inserts at, for a dry run of the insert; null for a placed item, a page item or a
 *  shape item, which join no list at a chosen index. */
export function dropListPlace(target: CatalogDropTarget): { parent: ParentRef; index: number } | null {
   switch (target.kind) {
      case 'flow':     return { parent: { kind: 'flow' }, index: target.gap.index }
      case 'body':     return { parent: target.body.parent, index: target.index }
      case 'band':     return { parent: masterRegionParent(target.drop.masterId, target.drop.band, null), index: target.drop.index }
      case 'placed':
      case 'pageItem':
      case 'shape':    return null
   }
}
