/*
 * Tab and Shift+Tab in a list item typed on the page: the item goes one level in, under the item before it, or one
 * level out, after its parent. Going out, the items after it at its level come along as its own items, so the list
 * still prints in the same order. The first item of its level cannot go in and an item at the top level cannot go
 * out: nothing changes here, and the key goes on to the field crossing. Framework free.
 */

// -- Utils Imports --
import { indentListItem, unindentListItem } from '../../listItemTree'
import { findNode } from './nodeIndex'
import { withFollowersAdopted } from './textStructure'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { ListItem } from '../../../types'
import type { NodeId, OperationResult, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

/** The item's index among its siblings and how deep it sits (0 at the top level), or null when no item has the id. */
function placeOf(items: readonly ListItem[], itemId: string, depth = 0): { index: number; depth: number } | null {
   const index = items.findIndex(item => item.id === itemId)
   if (index !== -1) return { index, depth }
   for (const item of items) {
      const found = placeOf(item.children, itemId, depth + 1)
      if (found !== null) return found
   }
   return null
}

// ##############
// # PUBLIC API #
// ##############

/** Whether the item can go one level in (`step` 1) or out (`step` -1). */
export function canIndentItem(document: TypstDocument, nodeId: NodeId, itemId: string, step: 1 | -1): boolean {
   const node = findNode(document, nodeId)?.node
   if (node?.kind !== 'block' || (node.type !== 'list' && node.type !== 'checklist')) return false
   const place = placeOf(node.items ?? [], itemId)
   if (place === null) return false
   return step === 1 ? place.index > 0 : place.depth > 0
}

/** The item of a list or a checklist one level in (`step` 1) or out (`step` -1); nothing touched when it cannot go. */
export function indentItem(document: TypstDocument, nodeId: NodeId, itemId: string, step: 1 | -1): OperationResult {
   if (!canIndentItem(document, nodeId, itemId, step)) return { document, touched: [] }
   const next = updateNodeById(document, nodeId, node => {
      if (node.kind !== 'block') return node
      const items = node.items ?? []
      return { ...node, items: step === 1 ? indentListItem(items, itemId) : unindentListItem(withFollowersAdopted(items, itemId), itemId) }
   })
   return { document: next, touched: [nodeId] }
}
