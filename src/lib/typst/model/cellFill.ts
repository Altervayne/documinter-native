/*
 * A grid cell's fill, the color behind everything the cell holds. Absent = none. A fill read from the data
 * (`from.fill`, propertyBindings.ts) prints in its place whenever the data gives a color; this one is its fallback.
 */

// -- Utils Imports --
import { findCell } from './nodeIndex'
import { unchanged } from './pressLayer'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { GridCell, NodeId, OperationResult, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

const STORED_COLOR = /^#[0-9a-f]{6}$/i

// ##############
// # PUBLIC API #
// ##############

/** Sets the fill of the cell `cellId` to a `#rrggbb` color, or takes it off (null). One undo step; a fill it
 *  already has, and anything that is not a hex color, change nothing. */
export function setCellFill(document: TypstDocument, cellId: NodeId, fill: string | null): OperationResult {
   const location = findCell(document, cellId)
   if (location === null) return unchanged(document)
   const { cell, gridId } = location
   if ((cell.fill ?? null) === fill || (fill !== null && !STORED_COLOR.test(fill))) return unchanged(document)
   const { fill: _previous, ...rest } = cell
   const next: GridCell = fill === null ? rest : { ...rest, fill }
   const updated = updateNodeById(document, gridId, node => node.kind !== 'grid' ? node : {
      ...node,
      cells: node.cells.map(candidate => (candidate.id === cellId ? next : candidate)),
   })
   return { document: updated, touched: [gridId] }
}
