/*
 * What the page chrome draws for rules on one page, in page points: the pieces of a chip or a range of text
 * carrying rules inside the selected block (outlined, with the indicator after the last piece), the rows of the
 * selected table carrying rules (the indicator beside the first of their lines on the page), and a hairline
 * where a node hidden by the active sample would print, placed from the node that follows it (or the one before
 * it) in the same list. Read from the compile's boxes, matched to the document as it is now.
 */

// -- Utils Imports --
import { findNode } from '../model/nodeIndex'
import { resolveParent } from '../model/treeUpdate'
import { tableAt } from '../model/bindingOperations'
import { chipAt, contentAt, nodeRuleSites } from '../model/ruleSites'

// -- Type Imports --
import type { AtomBox, RangeBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { RuleSite } from '../model/ruleSites'
import type { TextFieldRef } from '../model/textEdits'
import type { LeafField } from '../sourceMap'
import type { FlowNode, NodeId, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

export interface PageBox {
   x:      number
   y:      number
   width:  number
   height: number
}

/** A chip or a range carrying rules, and its pieces on this page. */
export interface RuledPieces {
   site:  RuleSite
   boxes: PageBox[]
}

/** A row range carrying rules, and the vertical middle of its first line on this page. */
export interface RuledRow {
   site: RuleSite
   y:    number
}

export interface HiddenMarker {
   nodeId: NodeId
   x:      number
   y:      number
   width:  number
}

// #############
// # CONSTANTS #
// #############

// The gap a hidden node's hairline keeps from the node it is placed against.
const MARKER_GAP = 3

// ##############
// # PUBLIC API #
// ##############

/** The text field a compiled leaf stands for in its node, or null for a list item (no chip rule is placed there). */
function textFieldOf(node: FlowNode, field: LeafField): TextFieldRef | null {
   switch (field.kind) {
      case 'body': return node.kind === 'title' ? { kind: 'title' } : node.kind === 'slot' ? { kind: 'slot' } : { kind: 'richText' }
      case 'cell': return field.header ? { kind: 'tableHeader', column: field.column } : { kind: 'tableCell', row: field.row, column: field.column }
      case 'item': return null
   }
}

function boxOf(box: PageBox): PageBox {
   return { x: box.x, y: box.y, width: box.width, height: box.height }
}

/** The chips and ranges of text carrying rules in a node, with their pieces on a page. */
export function ruledPiecesOnPage(document: TypstDocument, nodeId: NodeId, atomBoxes: readonly AtomBox[], rangeBoxes: readonly RangeBox[], page: number): RuledPieces[] {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return []
   const pieces: RuledPieces[] = []
   for (const site of nodeRuleSites(node)) {
      const target = site.target
      if (target.kind === 'chip') {
         const boxes = atomBoxes.filter(box => {
            if (box.nodeId !== nodeId || box.page !== page || box.offset !== target.offset) return false
            const field = textFieldOf(node, box.field)
            if (field === null || JSON.stringify(field) !== JSON.stringify(target.field)) return false
            const content = contentAt(node, field)
            return content !== null && chipAt(content, box.offset)?.rules !== undefined
         })
         if (boxes.length > 0) pieces.push({ site, boxes: boxes.map(boxOf) })
      } else if (target.kind === 'range') {
         const boxes = rangeBoxes.filter(box => box.nodeId === nodeId && box.page === page && box.range === target.range)
         if (boxes.length > 0) pieces.push({ site, boxes: boxes.map(boxOf) })
      }
   }
   return pieces
}

/** The row ranges of a table carrying rules, placed at the first of their lines that prints a value on a page. A
 *  row printing no value has no box to place it by. */
export function ruledRowsOnPage(document: TypstDocument, tableId: NodeId, atomBoxes: readonly AtomBox[], page: number): RuledRow[] {
   const table = tableAt(document, tableId)
   if (table === null) return []
   const rows: RuledRow[] = []
   for (const site of nodeRuleSites(table)) {
      const target = site.target
      if (target.kind !== 'rows') continue
      const binding = table.rowBindings?.find(candidate => candidate.row === target.row)
      const end = target.row + (binding?.rowCount ?? 1)
      const boxes = atomBoxes.filter(box => box.nodeId === tableId && box.page === page && box.field.kind === 'cell' && !box.field.header
         && box.field.row >= target.row && box.field.row < end)
      if (boxes.length === 0) continue
      const first = boxes.reduce((top, box) => (box.y < top.y ? box : top))
      rows.push({ site, y: first.y + first.height / 2 })
   }
   return rows
}

/** A hairline for each hidden node, where it would print: just above the next node of its list that prints on
 *  this page, else just below the one before it. */
export function hiddenMarkersOnPage(document: TypstDocument, hidden: ReadonlySet<NodeId>, clickMap: readonly ClickRegion[], page: number): HiddenMarker[] {
   const markers: HiddenMarker[] = []
   const regionOf = (nodeId: NodeId): ClickRegion | undefined => clickMap.find(region => region.id === nodeId && region.page === page)
   for (const nodeId of hidden) {
      const location = findNode(document, nodeId)
      const list = location === null ? null : resolveParent(document, location.parent)?.list ?? null
      if (location === null || list === null) continue
      const after = list.slice(location.index + 1).map(node => regionOf(node.id)).find(region => region !== undefined)
      if (after !== undefined) {
         markers.push({ nodeId, x: after.x, y: after.y - MARKER_GAP, width: after.width })
         continue
      }
      const before = list.slice(0, location.index).reverse().map(node => regionOf(node.id)).find(region => region !== undefined)
      if (before !== undefined) markers.push({ nodeId, x: before.x, y: before.y + before.height + MARKER_GAP, width: before.width })
   }
   return markers
}
