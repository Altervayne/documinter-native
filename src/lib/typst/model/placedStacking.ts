/*
 * The stacking order of page items: the order of their list, which is the order they paint in, each layer on its
 * own (behind the text, then in front of it). Bring forward and Send back pass one item of the item's own layer,
 * To front and To back pass them all, and items of the other layer are stepped over, since they never paint
 * against it. A flow item is refused: its order follows its anchor. Each change is one undo step.
 */

// -- Utils Imports --
import { findMaster, findNode, masterList } from './nodeIndex'
import { unchanged } from './pressLayer'
import { updateParentList } from './treeUpdate'

// -- Type Imports --
import type { FlowNode, NodeId, OperationResult, ParentRef, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export type StackStep = 'forward' | 'backward' | 'front' | 'back'

// ###########
// # HELPERS #
// ###########

function layerOf(node: FlowNode): 'background' | 'foreground' {
   return node.kind === 'placed' && node.layer === 'background' ? 'background' : 'foreground'
}

/** A page item's list, where it sits in it and the list's reference, or null for anything else. */
function pageItemAt(document: TypstDocument, id: NodeId): { parent: ParentRef; list: readonly FlowNode[]; index: number } | null {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'placed') return null
   const { parent } = location
   if (parent.kind !== 'masterRegion' || parent.region !== 'items') return null
   const master = findMaster(document, parent.masterId)
   const list = master === null ? undefined : masterList(master, 'items', parent.pages ?? null)
   return list === undefined ? null : { parent, list, index: location.index }
}

/** The index the item takes in its list for a step, or null when it is already at that end of its layer. */
function steppedIndex(list: readonly FlowNode[], index: number, step: StackStep): number | null {
   const layer = layerOf(list[index])
   const sameLayer = list.flatMap((node, position) => (position !== index && layerOf(node) === layer ? [position] : []))
   const after = sameLayer.filter(position => position > index)
   const before = sameLayer.filter(position => position < index)
   switch (step) {
      case 'forward':  return after.length === 0 ? null : after[0]
      case 'front':    return after.length === 0 ? null : after[after.length - 1]
      case 'backward': return before.length === 0 ? null : before[before.length - 1]
      case 'back':     return before.length === 0 ? null : before[0]
   }
}

/** The list with the item at `from` moved to `to`, both indices of the list as it is. */
function moved(list: readonly FlowNode[], from: number, to: number): FlowNode[] {
   const next = list.filter((_, position) => position !== from)
   next.splice(to, 0, list[from])
   return next
}

// ##############
// # PUBLIC API #
// ##############

/** Moves a page item one step or to the end of its layer within its own list. Unchanged at that end already. */
export function restackPlaced(document: TypstDocument, id: NodeId, step: StackStep): OperationResult {
   const found = pageItemAt(document, id)
   if (found === null) return unchanged(document)
   const target = steppedIndex(found.list, found.index, step)
   if (target === null) return unchanged(document)
   return movePlacedTo(document, id, target)
}

/** Moves a page item to `index` of its own list (the index it has once moved). */
export function movePlacedTo(document: TypstDocument, id: NodeId, index: number): OperationResult {
   const found = pageItemAt(document, id)
   if (found === null) return unchanged(document)
   if (!Number.isInteger(index) || index < 0 || index >= found.list.length || index === found.index) return unchanged(document)
   return { document: updateParentList(document, found.parent, list => moved(list, found.index, index)), touched: [id] }
}
