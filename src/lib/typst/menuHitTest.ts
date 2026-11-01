/*
 * What a right-click on the Typst page is about, read off the element under the pointer, the same element a left
 * click there lands on: a node of the page (its region, a page break's marker, a hidden node's hairline, a data
 * underline, which sits over the regions), a control of the page's chrome that keeps the press to itself (Go to
 * error, the selection's toolbar and handles), empty space on a page, or the canvas around the pages. A guide strip,
 * the Custom lines chrome and the rulers open their own menus before the press gets here.
 *
 * Inside the node, what the pointer is on (a table's row and cell, a printed field) is read from the last good
 * compile's boxes, never from the element under the pointer: the data underlines lie over the regions and take the
 * press. Those boxes were laid out from the document the page was compiled from, so they are offered only while the
 * node is the same object there and in the document being edited; any edit to the node since gives none.
 */

// -- Utils Imports --
import { chipPathOfBox, textFieldOf } from './atomBoxes'
import { regionsOfCopy, sameCopy } from './copyRegions'
import { tableAt, treeRangeOf } from './model/bindingOperations'
import { findNode } from './model/nodeIndex'
import { repeatedRangeOf } from './model/tableLines'
import { tableShapeKey } from './model/tableShape'
import { cellAt, cellTextsOf, tableLinesParts, tableLinesShapeOf } from './tableLinesGeometry'

// -- Type Imports --
import type { AtomBox } from './atomBoxes'
import type { ClickRegion } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { DataPath, NodeId, TypstDocument } from './model/types'
import type { NodeMenuSubTargets } from './nodeMenuEntries'
import type { PageRect } from './pageContentArea'

// #########
// # TYPES #
// #########

/** A page element's facts: its 0-based index and the page template it is laid out with. */
export interface MenuPage {
   page:     number
   masterId: NodeId
}

export type CanvasMenuTarget =
   /** A node: `id` is a region's id (an empty grid cell's stands for its grid), selected as a left click there
    *  selects it, or with `direct` a node selected as itself (a hidden node's hairline). */
   | { kind: 'node'; id: string; direct: boolean; element: Element; at: MenuPage }
   | { kind: 'page'; at: MenuPage }
   | { kind: 'chrome' }
   | { kind: 'outside' }

/** The last good compile: the document it was laid out from, its node boxes and the boxes of its printed values. */
export interface DrawnBoxes {
   document:  TypstDocument | null
   clickMap:  readonly ClickRegion[]
   atomBoxes: readonly AtomBox[]
}

/** A sub-target outlined on its page while its menu is open, in page points. */
export interface SubTargetMark {
   look: 'row' | 'cell' | 'field'
   page: number
   box:  PageRect
}

/** What the pointer is on inside a node, and how the page outlines it. */
export interface SubTargetHit {
   sub:   NodeMenuSubTargets
   marks: SubTargetMark[]
}

// #############
// # CONSTANTS #
// #############

/** The elements on a page that stand for a node, and whether the node is selected as itself. */
const NODE_SELECTORS: readonly { attribute: string; direct: boolean }[] = [
   { attribute: 'data-mark-node-id', direct: false },
   { attribute: 'data-hidden-node-id', direct: true },
   { attribute: 'data-region-id', direct: false },
   { attribute: 'data-break-marker-id', direct: false },
]

/** The page chrome that takes a press for itself: a right-click there opens nothing. */
const CHROME_SELECTOR = [
   'button', 'a', 'input', 'textarea', '[role="button"]', '[data-selection-toolbar]', '[data-placed-handle]', '[data-width-handle]',
   '[data-column-divider]', '[data-column-divider-unresolved]', '[data-column-chip]', '.page-rule-badge',
].join(', ')

// ##############
// # PUBLIC API #
// ##############

/** What a right-click at `target` opens a menu for. */
export function canvasMenuTargetAt(target: EventTarget | null): CanvasMenuTarget {
   if (!(target instanceof Element)) return { kind: 'outside' }
   const pageElement = target.closest('[data-page-index]')
   if (pageElement === null) return target.closest(CHROME_SELECTOR) === null ? { kind: 'outside' } : { kind: 'chrome' }
   const at: MenuPage = {
      page:     Number(pageElement.getAttribute('data-page-index')),
      masterId: pageElement.getAttribute('data-page-master') ?? '',
   }
   const nodeElement = target.closest(NODE_SELECTORS.map(selector => `[${selector.attribute}]`).join(', '))
   // The nearest one wins, and only inside this page.
   if (nodeElement !== null && pageElement.contains(nodeElement)) {
      for (const { attribute, direct } of NODE_SELECTORS) {
         const id = nodeElement.getAttribute(attribute)
         if (id !== null) return { kind: 'node', id, direct, element: nodeElement, at }
      }
   }
   if (target.closest(CHROME_SELECTOR) !== null) return { kind: 'chrome' }
   return { kind: 'page', at }
}

// ###############
// # SUB-TARGETS #
// ###############

function contains(box: PageRect, point: { x: number; y: number }): boolean {
   return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height
}

/** Whether the page's boxes still stand for the node: the same object in the drawn and the current document. */
export function isDrawnFresh(current: TypstDocument, drawn: TypstDocument | null, nodeId: NodeId): boolean {
   const node = drawn === null ? undefined : findNode(drawn, nodeId)?.node
   return node !== undefined && node === findNode(current, nodeId)?.node
}

/** The table cell under a page point: its body row (every item of a repeated row maps to its template row) or the
 *  header, and its column, with the row's band and the cell outlined. Null off the table's cells. */
export function tableCellUnder(
   drawn:     DrawnBoxes,
   tableId:   NodeId,
   page:      number,
   point:     { x: number; y: number },
   itemCount: (array: DataPath) => number,
): { cell: NonNullable<NodeMenuSubTargets['cell']>; marks: SubTargetMark[] } | null {
   const document = drawn.document
   const table = document === null ? null : tableAt(document, tableId)
   const shape = document === null ? null : tableShapeKey(document, tableId)
   if (document === null || table === null || shape === null) return null
   const linesShape = tableLinesShapeOf(table, document.press !== undefined)
   // A table in a Repeat's template prints once per copy: the copy under the pointer is read as a table of its own. A
   // tree prints each line as a copy too, but only the table as a whole carries the column and row lines.
   const under = drawn.clickMap.find(region => region.id === tableId && region.page === page && contains(region, point))
   const regions = regionsOfCopy(drawn.clickMap, tableId, treeRangeOf(table) !== null ? null : under?.copy ?? null)
   const array = linesShape.range === null ? undefined : repeatedRangeOf(table)?.repeat
   const parts = tableLinesParts(linesShape, regions, cellTextsOf(drawn.atomBoxes, tableId), array === undefined ? 0 : itemCount(array))
   const printed = cellAt(parts, page, point.x, point.y, false)
   const part = parts.find(candidate => candidate.page === page)
   if (printed === null || part === undefined) return null
   const band = part.rows[printed.rowIndex]
   const left = part.columns[0]
   const cellLeft = part.columns[printed.column]
   const height = band.bottom - band.top
   return {
      cell:  { row: printed.row, column: printed.column, shape },
      marks: [
         { look: 'row', page, box: { x: left, y: band.top, width: part.columns[part.columns.length - 1] - left, height } },
         { look: 'cell', page, box: { x: cellLeft, y: band.top, width: part.columns[printed.column + 1] - cellLeft, height } },
      ],
   }
}

/** The printed field of a node under a page point: its chip as a rule target and its path, with its printed piece
 *  outlined. Null where no value of the node prints, or in a list item (no chip rule is placed there). */
export function fieldUnder(
   drawn:  DrawnBoxes,
   nodeId: NodeId,
   page:   number,
   point:  { x: number; y: number },
): { field: NonNullable<NodeMenuSubTargets['field']>; marks: SubTargetMark[] } | null {
   const document = drawn.document
   const node = document === null ? undefined : findNode(document, nodeId)?.node
   if (document === null || node === undefined) return null
   const box = drawn.atomBoxes.find(candidate => candidate.nodeId === nodeId && candidate.page === page && candidate.width > 0 && contains(candidate, point))
   const path = box === undefined ? null : chipPathOfBox(document, box)
   const field = box === undefined ? null : textFieldOf(node, box.field)
   if (box === undefined || path === null || field === null) return null
   return {
      field: { target: { kind: 'chip', nodeId, field, offset: box.offset }, path },
      marks: [{ look: 'field', page, box: { x: box.x, y: box.y, width: box.width, height: box.height } }],
   }
}

/** What the pointer is on inside the node a right-click selected, read from the last good compile's boxes; nothing
 *  while that compile trails an edit of the node. A node of a repeat's template is read in the copy the right-click
 *  landed in (`copy`): the boxes of the other copies are left out. */
export function subTargetsAt(
   current:   TypstDocument,
   drawn:     DrawnBoxes,
   nodeId:    NodeId,
   page:      number,
   point:     { x: number; y: number },
   itemCount: (array: DataPath) => number,
   copy:      CopyTrail | null = null,
): SubTargetHit {
   if (!isDrawnFresh(current, drawn.document, nodeId)) return { sub: {}, marks: [] }
   // A tree's cell is found from the whole table's lines and every line's text, not the clicked line's copy alone.
   const table = tableAt(current, nodeId)
   const inCopy: DrawnBoxes = copy === null || (table !== null && treeRangeOf(table) !== null) ? drawn : {
      document:  drawn.document,
      clickMap:  drawn.clickMap.filter(region => region.id !== nodeId || sameCopy(region.copy, copy)),
      atomBoxes: drawn.atomBoxes.filter(box => box.nodeId !== nodeId || sameCopy(box.copy, copy)),
   }
   const cell = tableCellUnder(inCopy, nodeId, page, point, itemCount)
   const field = fieldUnder(inCopy, nodeId, page, point)
   return {
      sub:   { ...(cell === null ? {} : { cell: cell.cell }), ...(field === null ? {} : { field: field.field }) },
      marks: [...cell?.marks ?? [], ...field?.marks ?? []],
   }
}
