/*
 * Where what a grid cell holds sits in it: left, centered or right, and top, middle or bottom, as one block. A text
 * leaf in the cell with an alignment of its own keeps it; one without follows the cell. The vertical part follows
 * the grid row's Vertical align until the cell sets its own. The left, Typst's own, is stored absent, as is a
 * vertical that follows the row.
 */

// -- Utils Imports --
import { findCell, findNode } from './nodeIndex'
import { unchanged } from './pressLayer'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { GridCell, GridNode, NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type CellHorizontal = NonNullable<GridCell['align']>
export type CellVertical = NonNullable<GridCell['verticalAlign']>

/** A cell's alignment as it takes effect, and whether its vertical part is the grid row's. */
export interface CellAlign {
   horizontal: CellHorizontal
   vertical:   CellVertical
   followsRow: boolean
}

/** A change to a cell's alignment: a horizontal side, a vertical side of its own, or null to follow the row again. */
export type CellAlignChange =
   | { horizontal: CellHorizontal }
   | { vertical: CellVertical | null }

/** The cell a node sits straight in, with its grid; null for a node outside a grid cell. */
export interface CellOfNode {
   cell: GridCell
   grid: GridNode
}

// #############
// # CONSTANTS #
// #############

const HORIZONTALS: ReadonlySet<string> = new Set(['left', 'center', 'right'])
const VERTICALS: ReadonlySet<string> = new Set(['top', 'horizon', 'bottom'])

// ##############
// # PUBLIC API #
// ##############

/** The grid row's vertical alignment, which a cell follows until it sets its own. */
export function rowVerticalOf(grid: GridNode): CellVertical {
   return grid.verticalAlign ?? 'top'
}

export function cellAlignOf(cell: GridCell, grid: GridNode): CellAlign {
   return {
      horizontal: cell.align ?? 'left',
      vertical:   cell.verticalAlign ?? rowVerticalOf(grid),
      followsRow: cell.verticalAlign === undefined,
   }
}

/** The cell `nodeId` sits straight in, null when its parent is not a grid cell. */
export function cellOfNode(document: TypstDocument, nodeId: NodeId): CellOfNode | null {
   const parent = findNode(document, nodeId)?.parent
   if (parent?.kind !== 'cell') return null
   const location = findCell(document, parent.cellId)
   const grid = findNode(document, parent.gridId)?.node
   return location === null || grid?.kind !== 'grid' ? null : { cell: location.cell, grid }
}

/** Sets one part of a cell's alignment. One undo step; a value it already has changes nothing. */
export function setCellAlign(document: TypstDocument, cellId: NodeId, change: CellAlignChange): OperationResult {
   const location = findCell(document, cellId)
   if (location === null) return unchanged(document)
   const { cell, gridId } = location
   let next: GridCell
   if ('horizontal' in change) {
      if (!HORIZONTALS.has(change.horizontal) || (cell.align ?? 'left') === change.horizontal) return unchanged(document)
      const { align: _previous, ...rest } = cell
      next = change.horizontal === 'left' ? rest : { ...rest, align: change.horizontal }
   } else {
      if (change.vertical !== null && !VERTICALS.has(change.vertical)) return unchanged(document)
      if ((cell.verticalAlign ?? null) === change.vertical) return unchanged(document)
      const { verticalAlign: _previous, ...rest } = cell
      next = change.vertical === null ? rest : { ...rest, verticalAlign: change.vertical }
   }
   const updated = updateNodeById(document, gridId, node => node.kind !== 'grid' ? node : {
      ...node,
      cells: node.cells.map(candidate => (candidate.id === cellId ? next : candidate)),
   })
   return { document: updated, touched: [gridId] }
}
