/*
 * Moving a block on the page by its grip, into any list a drop reaches: within its own list, into a grid cell or a
 * placed item's body, out of one back into the flow, or from one cell to another, as one change through the model's
 * move, so the placed items anchored to the block travel with it. A lone empty paragraph where the block lands gives
 * it its place. A cell or a body the block leaves holds nothing: it keeps a blank line of its own on the page, so it
 * still has a box, its placeholder and a drop into it.
 */

// -- Utils Imports --
import { isLoneEmptyNode } from './catalogInsertion'
import { findNode } from './model/nodeIndex'
import { moveNode, removeNodes, sameParent } from './model/operations'

// -- Type Imports --
import type { NodeId, OperationResult, ParentRef, TypstDocument } from './model/types'

// ##############
// # PUBLIC API #
// ##############

/**
 * The index a node dropped at `listIndex` of `parent` (counted with the node where it is now) takes once it has
 * left its old place, the index the model's move counts in.
 */
export function moveIndexOf(document: TypstDocument, id: NodeId, parent: ParentRef, listIndex: number): number {
   const location = findNode(document, id)
   if (location === null || !sameParent(location.parent, parent) || location.index >= listIndex) return listIndex
   return listIndex - 1
}

/**
 * Moves a node to `index` of `parent`, counted after it left its old place, as one change. `replaces` names a lone
 * empty node of `parent` the node takes the place of; it is kept when it holds something by now or no longer stands
 * alone. Nothing changes when the model refuses the move (into the node's own subtree, a page break into a
 * container).
 */
export function moveNodeInto(document: TypstDocument, id: NodeId, parent: ParentRef, index: number, replaces: NodeId | null): OperationResult {
   if (findNode(document, id) === null) return { document, touched: [] }
   const replacing = replaces !== null && replaces !== id && isLoneEmptyNode(document, replaces, parent)
   const removal = replacing ? removeNodes(document, [replaces]) : { document, touched: [] }
   const moved = moveNode(removal.document, id, parent, replacing ? 0 : index)
   if (moved.touched.length === 0) return { document, touched: [] }
   return { document: moved.document, touched: [...moved.touched, ...removal.touched] }
}
