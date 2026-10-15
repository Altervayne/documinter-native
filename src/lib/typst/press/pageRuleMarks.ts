/*
 * What the page chrome draws for rules on one page, in page points: the pieces of a chip or a range of text
 * carrying rules inside the selected block (outlined, with the indicator after the last piece), the rows of the
 * selected table carrying rules (the indicator beside the first of their lines on the page), and a hairline
 * where a node hidden by the active sample would print, placed from the node that follows it (or the one before
 * it) in the same list, in each copy for a node of a repeat's template. Read from the compile's boxes, matched to
 * the document as it is now.
 */

// -- Utils Imports --
import { textFieldOf } from '../atomBoxes'
import { findNode } from '../model/nodeIndex'
import { resolveParent } from '../model/treeUpdate'
import { tableAt } from '../model/bindingOperations'
import { chipAt, contentAt, nodeRuleSitesIn } from '../model/ruleSites'
import { regionOf, sameCopy } from '../copyRegions'
import { templateHolderOf } from './repeatChrome'

// -- Type Imports --
import type { AtomBox, RangeBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { CopyTrail } from '../copyRegions'
import type { RuleSite } from '../model/ruleSites'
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
   /** The copy of a repeat the hairline is drawn in, for a node of a template. */
   copy?:  CopyTrail
}

// #############
// # CONSTANTS #
// #############

// The gap a hidden node's hairline keeps from the node it is placed against.
const MARKER_GAP = 3

// ##############
// # PUBLIC API #
// ##############

function boxOf(box: PageBox): PageBox {
   return { x: box.x, y: box.y, width: box.width, height: box.height }
}

/** The chips and ranges of text carrying rules in a node, with their pieces on a page. */
export function ruledPiecesOnPage(document: TypstDocument, nodeId: NodeId, atomBoxes: readonly AtomBox[], rangeBoxes: readonly RangeBox[], page: number): RuledPieces[] {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return []
   const pieces: RuledPieces[] = []
   for (const site of nodeRuleSitesIn(document, node)) {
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
   for (const site of nodeRuleSitesIn(document, table)) {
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

/** The hairline of a node of `list` at `index`, from the regions `regionOn` reads: just above the next node of the
 *  list drawn, else just below the one before it. */
function markerBeside(nodeId: NodeId, list: readonly FlowNode[], index: number, regionOn: (nodeId: NodeId) => ClickRegion | undefined): HiddenMarker | null {
   const after = list.slice(index + 1).map(node => regionOn(node.id)).find(region => region !== undefined)
   if (after !== undefined) return { nodeId, x: after.x, y: after.y - MARKER_GAP, width: after.width }
   const before = list.slice(0, index).reverse().map(node => regionOn(node.id)).find(region => region !== undefined)
   return before === undefined ? null : { nodeId, x: before.x, y: before.y + before.height + MARKER_GAP, width: before.width }
}

/** A hairline for each hidden node, where it would print: just above the next node of its list that prints on
 *  this page, else just below the one before it. A node of a repeat's template gets one in each copy drawn on the
 *  page, placed from its neighbours in that same copy only. */
export function hiddenMarkersOnPage(document: TypstDocument, hidden: ReadonlySet<NodeId>, clickMap: readonly ClickRegion[], page: number): HiddenMarker[] {
   const markers: HiddenMarker[] = []
   for (const nodeId of hidden) {
      const location = findNode(document, nodeId)
      const list = location === null ? null : resolveParent(document, location.parent)?.list ?? null
      if (location === null || list === null) continue
      const holder = templateHolderOf(document, nodeId)
      if (holder === null || holder.id === nodeId) {
         const marker = markerBeside(nodeId, list, location.index, id => regionOf(clickMap, id, page, null))
         if (marker !== null) markers.push(marker)
         continue
      }
      const copies = clickMap.filter(region => region.id === holder.id && region.page === page && region.copy !== undefined)
      for (const { copy } of copies) {
         const marker = markerBeside(nodeId, list, location.index, id => clickMap.find(region => region.id === id && region.page === page && sameCopy(region.copy, copy)))
         if (marker !== null && copy !== undefined) markers.push({ ...marker, copy })
      }
   }
   return markers
}
