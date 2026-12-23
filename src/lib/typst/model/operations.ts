/*
 * Pure node operations over a Typst document. Each one returns the next document plus the ids it touched,
 * and returns the input document itself when nothing changed (so a caller can skip a dead undo entry). An
 * operation that would break an invariant (a reused id, a page break inside a container or opening the main
 * flow, a page number outside the page templates, a node moved into itself) is refused the same way: the input
 * comes back and nothing is touched.
 *
 * A flow node's anchored placed items (placedAnchors.ts) travel with it: moving, duplicating or removing the
 * node does the same to them in the one result, and a node moved among others lands before their anchored
 * items, so every item keeps its anchor.
 *
 * Nodes that land under another repeat's template than the one they came from (moved out of a Repeat, into one,
 * between two over different arrays, or inserted from elsewhere) lose the item chips they cannot read there in the
 * same result, which counts them (`pruned`). Their rules are kept and flagged incomplete on read.
 */

// -- Utils Imports --
import { cloneNodeWithFreshIds } from './clone'
import { JUSTIFIABLE_LEAF_TYPES } from './leafBlock'
import { withTypeBindingsOnly } from './propertyFrom'
import { collectSubtreeIds, findNode } from './nodeIndex'
import { anchorIndexIn, anchoredIndicesIn } from './placedAnchors'
import { innermostArray, pruneNodesForScope, repeatSourcesAround } from './pressScope'
import { SLOT_LEAF_TYPES } from './slotSetting'
import { flowOpensWithBreak, idsAreFresh, nodesFitParent, resolveParent, updateNodeById, updateParentList } from './treeUpdate'

// -- Type Imports --
import type { PrunedCounts } from './pressScope'
import type {
   AssetHash, BlockNode, FlowNode, FlowNodeKind, LeafBlock, NodeId, OperationResult, ParentRef, TypstAsset,
   TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

export type LeafPatch = Partial<Omit<LeafBlock, 'id'>>

/** The editable fields of one node kind: everything but its kind and id. */
export type NodePatch<Kind extends FlowNodeKind> = Partial<Omit<Extract<FlowNode, { kind: Kind }>, 'kind' | 'id'>>

export interface RemovalResult extends OperationResult {
   /** The placed items removed with their anchor without being asked for, for the caller to name. */
   carried: NodeId[]
}

// ###########
// # HELPERS #
// ###########

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

/** A result counting the item chips and the property bindings pruned on the way, each count left out when none
 *  went. */
export function withPruned(result: OperationResult, pruned: PrunedCounts): OperationResult {
   return {
      ...result,
      ...(pruned.chips === 0 ? {} : { pruned: pruned.chips }),
      ...(pruned.bindings === 0 ? {} : { prunedBindings: pruned.bindings }),
   }
}

function changesAnything(target: object, patch: object): boolean {
   const current = target as Record<string, unknown>
   return Object.entries(patch).some(([key, value]) => !Object.is(current[key], value))
}

function touchesIdentity(patch: object): boolean {
   return 'id' in patch || 'kind' in patch
}

function isValidIndex(index: number, length: number): boolean {
   return Number.isInteger(index) && index >= 0 && index <= length
}

/** Whether two parent references name the same list. */
export function sameParent(first: ParentRef, second: ParentRef): boolean {
   switch (first.kind) {
      case 'flow':
         return second.kind === 'flow'
      case 'body':
         return second.kind === 'body' && second.nodeId === first.nodeId
      case 'cell':
         return second.kind === 'cell' && second.gridId === first.gridId && second.cellId === first.cellId
      case 'masterRegion':
         return second.kind === 'masterRegion' && second.masterId === first.masterId
            && second.region === first.region && second.pages === first.pages
   }
}

/** The node a parent reference hangs under, for the "not into its own subtree" check. */
function containerIdOf(parent: ParentRef): NodeId | null {
   if (parent.kind === 'body') return parent.nodeId
   if (parent.kind === 'cell') return parent.gridId
   return null
}

function removeAt(document: TypstDocument, parent: ParentRef, index: number): TypstDocument {
   return updateParentList(document, parent, list => [...list.slice(0, index), ...list.slice(index + 1)])
}

function insertAt(document: TypstDocument, parent: ParentRef, index: number, nodes: readonly FlowNode[]): TypstDocument {
   return updateParentList(document, parent, list => [...list.slice(0, index), ...nodes, ...list.slice(index)])
}

/** The node and its anchored items, in list order, from the list it sits in. A placed node moves alone. */
function groupOf(list: readonly FlowNode[], index: number): FlowNode[] {
   if (list[index].kind === 'placed') return [list[index]]
   return [...anchoredIndicesIn(list, index).map(item => list[item]), list[index]]
}

/** Where a group lands in `list` so that it sits right before `before` (the end when null), moved back past the
 *  placed items anchored to what follows, so they keep their anchor. A placed node lands exactly. */
function landingIndex(list: readonly FlowNode[], before: FlowNode | null, movesPlaced: boolean): number {
   let index = before === null ? list.length : list.indexOf(before)
   if (index === -1) index = list.length
   if (movesPlaced) return index
   while (index > 0 && list[index - 1].kind === 'placed' && anchorIndexIn(list, index - 1) !== null) index -= 1
   return index
}

function sameOrder(first: readonly FlowNode[], second: readonly FlowNode[]): boolean {
   return first.length === second.length && first.every((node, index) => node === second[index])
}

/** Moves a node with its anchored items so that it ends right before `before` in the target list (at its end
 *  when null). `before` may be one of the moving items: the group then lands before the first node after it
 *  that stays. */
function moveGroupBefore(document: TypstDocument, id: NodeId, parent: ParentRef, before: FlowNode | null, beforeList: readonly FlowNode[]): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   const source = resolveParent(document, location.parent)
   if (source === null) return unchanged(document)
   const group = groupOf(source.list, location.index)
   const groupIds = new Set(group.map(node => node.id))

   const containerId = containerIdOf(parent)
   if (containerId !== null) {
      for (const node of group) {
         if (containerId === node.id) return unchanged(document)
         const container = findNode(document, containerId)
         if (container !== null && container.ancestors.includes(node.id)) return unchanged(document)
      }
   }

   let landing = before
   if (landing !== null && groupIds.has(landing.id)) {
      const start = beforeList.indexOf(landing)
      landing = beforeList.slice(start).find(node => !groupIds.has(node.id)) ?? null
   }
   const withoutGroup = updateParentList(document, location.parent, list => list.filter(node => !groupIds.has(node.id)))
   const target = resolveParent(withoutGroup, parent)
   if (target === null) return unchanged(document)
   const scope = innermostArray(repeatSourcesAround(withoutGroup, target.ancestors))
   const stays = scope === innermostArray(repeatSourcesAround(document, location.ancestors))
   const landed = stays ? { nodes: group, pruned: { chips: 0, bindings: 0 } } : pruneNodesForScope(group, scope)
   if (!nodesFitParent(withoutGroup, landed.nodes, target)) return unchanged(document)
   const index = landingIndex(target.list, landing, location.node.kind === 'placed')
   const next = insertAt(withoutGroup, parent, index, landed.nodes)
   if (sameParent(location.parent, parent)) {
      const moved = resolveParent(next, parent)
      if (moved !== null && sameOrder(moved.list, source.list)) return unchanged(document)
   }
   if (flowOpensWithBreak(next)) return unchanged(document)
   return withPruned({ document: next, touched: [id, ...group.filter(node => node.id !== id).map(node => node.id)] }, landed.pruned)
}

// ##############
// # OPERATIONS #
// ##############

/** The leaf without what its type does not take: a leaf that stops being a text leaf stops being a slot, and one
 *  that stops being a quote loses its source and its source placeholder. An empty source is removed, a leaf that
 *  stops being a text leaf loses its text color, one that stops being a paragraph its style, one that stops being a
 *  divider its look, and a leaf keeps only the properties its type reads from the data. */
function withTypeKeysOnly(leaf: BlockNode): BlockNode {
   const isQuote = leaf.type === 'quote'
   let next = leaf
   if ('richAttribution' in next && (!isQuote || (next.richAttribution ?? []).length === 0)) {
      const { richAttribution: _source, ...rest } = next
      next = rest
   }
   if (next.slot !== undefined && !SLOT_LEAF_TYPES.has(next.type)) {
      const { slot: _slot, ...rest } = next
      next = rest
   } else if (next.slot?.sourcePlaceholder !== undefined && !isQuote) {
      const { sourcePlaceholder: _placeholder, ...slot } = next.slot
      next = { ...next, slot }
   }
   if (next.color !== undefined && !JUSTIFIABLE_LEAF_TYPES.has(next.type)) {
      const { color: _color, ...rest } = next
      next = rest
   }
   if (next.styleId !== undefined && next.type !== 'p') {
      const { styleId: _styleId, ...rest } = next
      next = rest
   }
   if (next.divider !== undefined && next.type !== 'hr') {
      const { divider: _divider, ...rest } = next
      next = rest
   }
   return withTypeBindingsOnly(next)
}

/** Patches a leaf. The function form receives the current leaf, so list and table edits can reuse the
 *  existing pure item and table helpers against the freshest state. What the patched type does not take is
 *  dropped (withTypeKeysOnly). */
export function updateLeaf(
   document: TypstDocument,
   id: NodeId,
   patch: LeafPatch | ((leaf: BlockNode) => LeafPatch),
): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'block') return unchanged(document)
   const leaf = location.node
   const resolved = typeof patch === 'function' ? patch(leaf) : patch
   if (touchesIdentity(resolved) || !changesAnything(leaf, resolved)) return unchanged(document)
   const next = withTypeKeysOnly({ ...leaf, ...resolved })
   return { document: updateNodeById(document, id, () => next), touched: [id] }
}

/** Patches any node of the named kind. A patch that replaces a body or the cells is checked like an insert:
 *  new ids must be fresh and every node must fit where it lands. */
export function updateNode<Kind extends FlowNodeKind>(
   document: TypstDocument,
   id: NodeId,
   kind: Kind,
   patch: NodePatch<Kind>,
): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== kind) return unchanged(document)
   if (touchesIdentity(patch) || !changesAnything(location.node, patch)) return unchanged(document)
   const next = { ...location.node, ...patch } as FlowNode
   const context = resolveParent(document, location.parent)
   if (context === null) return unchanged(document)
   const replaced = new Set(collectSubtreeIds([location.node]))
   if (!idsAreFresh(document, [next], replaced) || !nodesFitParent(document, [next], context)) return unchanged(document)
   return { document: updateNodeById(document, id, () => next), touched: [id] }
}

/** Inserts nodes into a list at `index` (0 to the list length), each pruned of the item chips it cannot read
 *  there. */
export function insertNodes(document: TypstDocument, parent: ParentRef, index: number, nodes: readonly FlowNode[]): OperationResult {
   if (nodes.length === 0) return unchanged(document)
   const context = resolveParent(document, parent)
   if (context === null || !isValidIndex(index, context.list.length)) return unchanged(document)
   const landed = pruneNodesForScope(nodes, innermostArray(repeatSourcesAround(document, context.ancestors)))
   if (!idsAreFresh(document, landed.nodes) || !nodesFitParent(document, landed.nodes, context)) return unchanged(document)
   const next = insertAt(document, parent, index, landed.nodes)
   if (flowOpensWithBreak(next)) return unchanged(document)
   return withPruned({ document: next, touched: nodes.map(node => node.id) }, landed.pruned)
}

/** Removes every listed node that exists, with its subtree and its anchored items. Unknown ids are ignored, as
 *  is an id inside a subtree already removed. A page break left opening the main flow goes too, so page one
 *  never turns blank; it is reported as touched. */
export function removeNodes(document: TypstDocument, ids: readonly NodeId[]): RemovalResult {
   const requested = new Set(ids)
   let next = document
   const touched: NodeId[] = []
   const carried: NodeId[] = []
   for (const id of requested) {
      const location = findNode(next, id)
      if (location === null) continue
      const list = resolveParent(next, location.parent)?.list ?? []
      const group = groupOf(list, location.index)
      const groupIds = new Set(group.map(node => node.id))
      next = updateParentList(next, location.parent, current => current.filter(node => !groupIds.has(node.id)))
      touched.push(id)
      for (const node of group) {
         if (node.id === id || requested.has(node.id)) continue
         touched.push(node.id)
         carried.push(node.id)
      }
   }
   while (flowOpensWithBreak(next)) {
      touched.push(next.flow[0].id)
      next = { ...next, flow: next.flow.slice(1) }
   }
   return { document: next, touched, carried }
}

/** Moves a node so it ends at `index` in the target list, counted after the node has left its old place, its
 *  anchored items right before it. Refuses a move into the node's own subtree. */
export function moveNode(document: TypstDocument, id: NodeId, parent: ParentRef, index: number): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   if (sameParent(location.parent, parent) && location.index === index) return unchanged(document)
   const withoutNode = removeAt(document, location.parent, location.index)
   const context = resolveParent(withoutNode, parent)
   if (context === null || !isValidIndex(index, context.list.length)) return unchanged(document)
   return moveGroupBefore(document, id, parent, context.list[index] ?? null, context.list)
}

/** Moves a node one step up or down its list. A flow node steps past the neighbor and that neighbor's anchored
 *  items, its own items with it; a placed node steps past one sibling. */
export function moveNodeStep(document: TypstDocument, id: NodeId, direction: 'up' | 'down'): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   const list = resolveParent(document, location.parent)?.list ?? []
   const { index, parent } = location
   if (location.node.kind === 'placed') {
      const target = direction === 'up' ? index - 1 : index + 1
      return target < 0 || target >= list.length ? unchanged(document) : moveNode(document, id, parent, target)
   }
   const groupIds = new Set(groupOf(list, index).map(node => node.id))
   if (direction === 'up') {
      const neighbor = list.slice(0, index).findLastIndex(node => !groupIds.has(node.id))
      if (neighbor === -1) return unchanged(document)
      const start = Math.min(neighbor, ...anchoredIndicesIn(list, neighbor))
      return moveGroupBefore(document, id, parent, list[start], list)
   }
   const offset = list.slice(index + 1).findIndex(node => !groupIds.has(node.id))
   if (offset === -1) return unchanged(document)
   const neighbor = index + 1 + offset
   const owner = list[neighbor].kind === 'placed' ? anchorIndexIn(list, neighbor) ?? neighbor : neighbor
   return moveGroupBefore(document, id, parent, list[owner + 1] ?? null, list)
}

/** Inserts a deep copy right after the node, every id in it fresh, its anchored items copied with it. Asset
 *  keys are shared. The copy of the node itself is the first id touched. */
export function duplicateNode(document: TypstDocument, id: NodeId, newId: () => NodeId): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   const list = resolveParent(document, location.parent)?.list ?? []
   const group = groupOf(list, location.index)
   const copy = cloneNodeWithFreshIds(location.node, newId)
   const itemCopies = group.slice(0, -1).map(item => cloneNodeWithFreshIds(item, newId))
   const copies = [...itemCopies, copy]
   if (!idsAreFresh(document, copies)) return unchanged(document)
   return { document: insertAt(document, location.parent, location.index + 1, copies), touched: [copy.id, ...itemCopies.map(item => item.id)] }
}

/** Registers image bytes under their hash. A hash already present keeps its first bytes. */
export function addAsset(document: TypstDocument, hash: AssetHash, asset: TypstAsset): OperationResult {
   if (Object.hasOwn(document.assets, hash)) return unchanged(document)
   return { document: { ...document, assets: { ...document.assets, [hash]: asset } }, touched: [] }
}
