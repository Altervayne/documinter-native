/*
 * Pure node operations over a Typst document. Each one returns the next document plus the ids it touched,
 * and returns the input document itself when nothing changed (so a caller can skip a dead undo entry). An
 * operation that would break an invariant (a reused id, a page break inside a container, a page number
 * outside a header or footer, a node moved into itself) is refused the same way: the input comes back and
 * nothing is touched.
 */

// -- Utils Imports --
import { cloneNodeWithFreshIds } from './clone'
import { collectSubtreeIds, findNode } from './nodeIndex'
import { idsAreFresh, nodesFitParent, resolveParent, updateNodeById, updateParentList } from './treeUpdate'

// -- Type Imports --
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

// ###########
// # HELPERS #
// ###########

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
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

function sameParent(first: ParentRef, second: ParentRef): boolean {
   switch (first.kind) {
      case 'flow':
         return second.kind === 'flow'
      case 'body':
         return second.kind === 'body' && second.nodeId === first.nodeId
      case 'cell':
         return second.kind === 'cell' && second.gridId === first.gridId && second.cellId === first.cellId
      case 'masterRegion':
         return second.kind === 'masterRegion' && second.masterId === first.masterId
            && second.region === first.region && !!second.firstPage === !!first.firstPage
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

// ##############
// # OPERATIONS #
// ##############

/** Patches a leaf. The function form receives the current leaf, so list and table edits can reuse the
 *  existing pure item and table helpers against the freshest state. */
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
   const next: BlockNode = { ...leaf, ...resolved }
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

/** Inserts nodes into a list at `index` (0 to the list length). */
export function insertNodes(document: TypstDocument, parent: ParentRef, index: number, nodes: readonly FlowNode[]): OperationResult {
   if (nodes.length === 0) return unchanged(document)
   const context = resolveParent(document, parent)
   if (context === null || !isValidIndex(index, context.list.length)) return unchanged(document)
   if (!idsAreFresh(document, nodes) || !nodesFitParent(document, nodes, context)) return unchanged(document)
   return { document: insertAt(document, parent, index, nodes), touched: nodes.map(node => node.id) }
}

/** Removes every listed node that exists, with its subtree. Unknown ids are ignored, as is an id inside a
 *  subtree already removed. */
export function removeNodes(document: TypstDocument, ids: readonly NodeId[]): OperationResult {
   let next = document
   const touched: NodeId[] = []
   for (const id of new Set(ids)) {
      const location = findNode(next, id)
      if (location === null) continue
      next = removeAt(next, location.parent, location.index)
      touched.push(id)
   }
   return { document: next, touched }
}

/** Moves a node so it ends at `index` in the target list, counted after the node has left its old place.
 *  Refuses a move into the node's own subtree. */
export function moveNode(document: TypstDocument, id: NodeId, parent: ParentRef, index: number): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   if (sameParent(location.parent, parent) && location.index === index) return unchanged(document)

   const containerId = containerIdOf(parent)
   if (containerId !== null) {
      if (containerId === id) return unchanged(document)
      const container = findNode(document, containerId)
      if (container !== null && container.ancestors.includes(id)) return unchanged(document)
   }

   const withoutNode = removeAt(document, location.parent, location.index)
   const context = resolveParent(withoutNode, parent)
   if (context === null || !isValidIndex(index, context.list.length)) return unchanged(document)
   if (!nodesFitParent(withoutNode, [location.node], context)) return unchanged(document)
   return { document: insertAt(withoutNode, parent, index, [location.node]), touched: [id] }
}

/** Inserts a deep copy right after the node, every id in it fresh. Asset keys are shared. */
export function duplicateNode(document: TypstDocument, id: NodeId, newId: () => NodeId): OperationResult {
   const location = findNode(document, id)
   if (location === null) return unchanged(document)
   const copy = cloneNodeWithFreshIds(location.node, newId)
   if (!idsAreFresh(document, [copy])) return unchanged(document)
   return { document: insertAt(document, location.parent, location.index + 1, [copy]), touched: [copy.id] }
}

/** Registers image bytes under their hash. A hash already present keeps its first bytes. */
export function addAsset(document: TypstDocument, hash: AssetHash, asset: TypstAsset): OperationResult {
   if (Object.hasOwn(document.assets, hash)) return unchanged(document)
   return { document: { ...document, assets: { ...document.assets, [hash]: asset } }, touched: [] }
}
