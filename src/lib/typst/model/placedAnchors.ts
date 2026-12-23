/*
 * Which node a flow placed item is anchored to. A flow item is written right before its anchor and travels
 * with it, so the anchor is read off the list: the first node after the item that can carry one, past the placed
 * items and headings in between. A heading is kept with the node after it, so an item sitting before one belongs
 * to that node. A page break ends the search: an item before a break stays at the end of the page the break
 * ends, anchored to nothing, and so is an item with nothing after it. Page items are anchored to the page and
 * never to a node.
 */

// -- Utils Imports --
import { sideOfAlign } from './leafBlock'
import { findNode } from './nodeIndex'
import { resolveParent } from './treeUpdate'

// -- Type Imports --
import type { FlowNode, NodeId, TypstDocument } from './types'

/** The side of its container a flow item's horizontal offset counts from. */
export type HorizontalSide = 'left' | 'center' | 'right'

// ###########
// # HELPERS #
// ###########

export function isHeading(node: FlowNode): boolean {
   return node.kind === 'block' && (node.type === 'h2' || node.type === 'h3' || node.type === 'h4')
}

/** Whether a node can carry anchored items: anything but a placed item, a heading or a break. */
export function canAnchor(node: FlowNode): boolean {
   return node.kind !== 'placed' && node.kind !== 'break' && !isHeading(node)
}

/** The index of the anchor of the placed item at `index` in `list`, or null when it has none. */
export function anchorIndexIn(list: readonly FlowNode[], index: number): number | null {
   for (let next = index + 1; next < list.length; next += 1) {
      const node = list[next]
      if (node.kind === 'break') return null
      if (canAnchor(node)) return next
   }
   return null
}

/** The indices of the placed items anchored to the node at `index` in `list`, in list order. */
export function anchoredIndicesIn(list: readonly FlowNode[], index: number): number[] {
   if (!canAnchor(list[index])) return []
   const indices: number[] = []
   for (let previous = index - 1; previous >= 0; previous -= 1) {
      const node = list[previous]
      if (node.kind === 'placed') indices.unshift(previous)
      else if (!isHeading(node)) break
   }
   return indices
}

/** The side a node sits on in its container: its own alignment, an image centered by default. */
export function sideOfNode(node: FlowNode): HorizontalSide {
   if (node.kind === 'contents') return node.align ?? 'left'
   if (node.kind !== 'block') return 'left'
   return sideOfAlign(node.align) ?? (node.type === 'image' ? 'center' : 'left')
}

/** The side the flow item at `index` counts its horizontal offset from: its anchor's, else the left. */
export function flowItemSideIn(list: readonly FlowNode[], index: number): HorizontalSide {
   const anchor = anchorIndexIn(list, index)
   return anchor === null ? 'left' : sideOfNode(list[anchor])
}

// ##############
// # PUBLIC API #
// ##############

/** The node a flow placed item is anchored to, or null for a page item, an item anchored to nothing, or an
 *  id that names no placed node. */
export function anchorOf(document: TypstDocument, placedId: NodeId): NodeId | null {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return null
   if (location.parent.kind === 'masterRegion' && location.parent.region === 'items') return null
   const list = siblingList(document, placedId)
   const anchor = anchorIndexIn(list, location.index)
   return anchor === null ? null : list[anchor].id
}

/** The ids of the placed items anchored to a node, in list order: what moves, duplicates and is deleted with
 *  it. Empty for a node that cannot anchor. */
export function anchoredRunOf(document: TypstDocument, nodeId: NodeId): NodeId[] {
   const location = findNode(document, nodeId)
   if (location === null) return []
   const list = siblingList(document, nodeId)
   return anchoredIndicesIn(list, location.index).map(index => list[index].id)
}

/** The side a flow placed item counts its horizontal offset from, or null for a page item or an unknown id. */
export function flowItemSide(document: TypstDocument, placedId: NodeId): HorizontalSide | null {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return null
   if (location.parent.kind === 'masterRegion' && location.parent.region === 'items') return null
   return flowItemSideIn(siblingList(document, placedId), location.index)
}

/** The list a node sits in, empty for an unknown id. */
export function siblingList(document: TypstDocument, nodeId: NodeId): readonly FlowNode[] {
   const location = findNode(document, nodeId)
   return location === null ? [] : resolveParent(document, location.parent)?.list ?? []
}
