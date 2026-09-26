/*
 * Where a catalog card dropped on the page lands: in the main flow between two top-level nodes, or inside a grid
 * cell or a placed item's body when the pointer is over one. The innermost body under the pointer wins, so a cell
 * inside a placed item takes the drop. In a body the line spans the body only. A body that holds nothing but one
 * empty paragraph is filled by the drop: the new block replaces that paragraph. A page break never enters a body,
 * and a placed item card keeps to the flow. Boxes are screen rects read from the regions drawn over the pages.
 */

// -- Type Imports --
import type { CatalogBlockKind } from './blockKinds'
import type { FlowNodeBoxes, InsertionGap, NodeBox, PageContentArea } from './insertionGap'
import type { FlowNode, GridCell, GridNode, Length, NodeId, ParentRef } from './model/types'
import type { PageRect } from './pageContentArea'

// -- Utils Imports --
import { isEmptyNode } from './emptyNodes'
import { insertionGaps, nearestInsertionGap } from './insertionGap'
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
}

/** A Placed item card held over a page: the frame it lands as, on screen and in page points, the block it anchors
 *  to with the offsets from it, the anchor's box and reference point on screen, and the guides the frame snapped to
 *  (screen x of a vertical line, screen y of a horizontal one, across the page's screen extent). */
export interface PlacedCardDrop {
   page:        number
   frame:       ScreenBox
   framePt:     PageRect
   anchorId:    NodeId
   dx:          Length
   dy:          Length
   anchorBox:   ScreenBox
   anchorPoint: { x: number; y: number }
   guides:      readonly { orientation: 'vertical' | 'horizontal'; position: number; from: number; to: number }[]
}

/** A resolved drop: a gap of the main flow, a position in a body with the line drawn for it (none when the drop
 *  fills the body), or a placed item landing where the card is held. */
export type CatalogDropTarget =
   | { kind: 'flow'; gap: InsertionGap }
   | { kind: 'body'; body: DropBody; index: number; line: InsertionGap | null }
   | { kind: 'placed'; drop: PlacedCardDrop }

// ###########
// # HELPERS #
// ###########

function contains(box: ScreenBox, x: number, y: number): boolean {
   return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

function areaOf(box: ScreenBox): number {
   return (box.right - box.left) * (box.bottom - box.top)
}

// ##############
// # PUBLIC API #
// ##############

/** Whether a card's block may land inside a cell or a body. */
export function cardEntersBodies(kind: CatalogBlockKind): boolean {
   return kind !== 'page-break' && kind !== 'placed'
}

/** The id of a list's only node when it is an empty paragraph, the one a drop into the list replaces. */
export function loneEmptyParagraph(list: readonly FlowNode[]): NodeId | null {
   if (list.length !== 1) return null
   const only = list[0]
   return only.kind === 'block' && only.type === 'p' && isEmptyNode(only) ? only.id : null
}

/**
 * The screen box of each cell of `grid` drawn on one page. Across, a cell covers its tracks as the page lays them
 * out in `gridBox` (`pxPerPt` converts the model's lengths). Down, a row spans the boxes its cells' nodes draw on
 * the page (`contentOf`), from the grid's top for the first row to its bottom for the last, rows meeting halfway
 * between them. A cell whose row draws nothing on the page is left out.
 */
export function gridCellBoxes(grid: GridNode, gridBox: ScreenBox, pxPerPt: number, contentOf: (cell: GridCell) => readonly NodeBox[]): { cell: GridCell; box: ScreenBox }[] {
   if (pxPerPt <= 0) return []
   const gutterPt = grid.columnGap === undefined ? 0 : lengthToPt(grid.columnGap)
   const widthsPt = trackWidths(grid.columns, (gridBox.right - gridBox.left) / pxPerPt, gutterPt)
   const columnCount = Math.max(1, widthsPt.length)

   const cells: { cell: GridCell; row: number; left: number; right: number }[] = []
   const rowExtents = new Map<number, { top: number; bottom: number }>()
   let position = 0
   for (const cell of grid.cells) {
      const column = position % columnCount
      const span = Math.min(cell.colSpan ?? 1, columnCount - column)
      const startPt = widthsPt.slice(0, column).reduce((total, width) => total + width + gutterPt, 0)
      const widthPt = widthsPt.slice(column, column + span).reduce((total, width) => total + width, 0) + gutterPt * (span - 1)
      const row = Math.floor(position / columnCount)
      const left = gridBox.left + startPt * pxPerPt
      cells.push({ cell, row, left, right: left + widthPt * pxPerPt })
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

/** Where a drop into `body` at `pointerY` lands: the nearest gap between its nodes, the line spanning the body;
 *  or the whole body when the drop fills it. */
export function bodyDropTarget(body: DropBody, pointerY: number): CatalogDropTarget {
   if (body.replaces !== null || body.listLength === 0) return { kind: 'body', body, index: 0, line: null }
   const areas: PageContentArea[] = []
   areas[body.page] = { top: body.box.top, left: body.box.left, right: body.box.right }
   const gap = nearestInsertionGap(insertionGaps(body.children, body.listLength, areas, body.page), pointerY)
   return { kind: 'body', body, index: gap?.index ?? body.listLength, line: gap }
}

/** The drop a card released at the pointer makes: into the innermost body under it when the card may enter one,
 *  else into `flowGap`, the nearest gap of the main flow (null off the page). */
export function resolveCatalogDrop(kind: CatalogBlockKind, pointerX: number, pointerY: number, flowGap: InsertionGap | null, bodies: readonly DropBody[]): CatalogDropTarget | null {
   if (cardEntersBodies(kind)) {
      let innermost: DropBody | null = null
      for (const body of bodies) {
         if (!contains(body.box, pointerX, pointerY)) continue
         if (innermost === null || areaOf(body.box) < areaOf(innermost.box)) innermost = body
      }
      if (innermost !== null) return bodyDropTarget(innermost, pointerY)
   }
   return flowGap === null ? null : { kind: 'flow', gap: flowGap }
}
