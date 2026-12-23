/*
 * The structural-sharing core under every node operation: resolve a parent reference to its list, rewrite
 * that list, and copy only the chain of objects above it. Every rewrite returns the input document itself
 * when the list comes back unchanged, which is what lets an operation report "nothing changed" by identity.
 * Also holds the placement rules a list must keep (break, page number, master items, placed fields and repeats).
 */

// -- Utils Imports --
import { collectSubtreeIds, findMaster, findNode, hasBody, isIdInUse, mapMasterLists, masterList, walkNodes, withMasterList } from './nodeIndex'
import { isTopLevelOnly, repeatsFitList } from './repeatPlacement'

// -- Type Imports --
import type { FlowNode, NodeId, ParentRef, PlacedNode, RegionKind, TypstDocument } from './types'

// #########
// # TYPES #
// #########

export interface ParentContext {
   parent:    ParentRef
   region:    RegionKind
   list:      readonly FlowNode[]
   /** The ids enclosing a node placed in this list, outermost first. */
   ancestors: readonly NodeId[]
}

/** Returns the same array when nothing changed. */
type ListUpdate = (list: FlowNode[]) => FlowNode[]

// ###########
// # RESOLVE #
// ###########

/** The list a parent reference names, or null when the parent does not exist or cannot hold nodes. A master
 *  region that is absent resolves to an empty list, so a first insert creates it. */
export function resolveParent(document: TypstDocument, parent: ParentRef): ParentContext | null {
   switch (parent.kind) {
      case 'flow':
         return { parent, region: 'flow', list: document.flow, ancestors: [] }
      case 'masterRegion': {
         const master = findMaster(document, parent.masterId)
         if (master === null) return null
         const list = masterList(master, parent.region, parent.pages ?? null) ?? []
         return { parent, region: parent.region, list, ancestors: [master.id] }
      }
      case 'body': {
         const location = findNode(document, parent.nodeId)
         if (location === null) return null
         const { node } = location
         if (!hasBody(node)) return null
         return { parent, region: location.region, list: node.body, ancestors: [...location.ancestors, node.id] }
      }
      case 'cell': {
         const location = findNode(document, parent.gridId)
         if (location === null || location.node.kind !== 'grid') return null
         const cell = location.node.cells.find(candidate => candidate.id === parent.cellId)
         if (cell === undefined) return null
         return { parent, region: location.region, list: cell.body, ancestors: [...location.ancestors, parent.gridId, cell.id] }
      }
   }
}

// ###########
// # REWRITE #
// ###########

/** Rewrites the list a parent reference names. Unknown parents leave the document untouched. */
export function updateParentList(document: TypstDocument, parent: ParentRef, update: ListUpdate): TypstDocument {
   switch (parent.kind) {
      case 'flow': {
         const flow = update(document.flow)
         return flow === document.flow ? document : { ...document, flow }
      }
      case 'masterRegion': {
         const masterIndex = document.masters.findIndex(master => master.id === parent.masterId)
         if (masterIndex === -1) return document
         const master = document.masters[masterIndex]
         const pages = parent.pages ?? null
         const source = masterList(master, parent.region, pages) ?? []
         const next = update([...source])
         if (next.length === source.length && next.every((node, index) => node === source[index])) return document
         const masters = document.masters.slice()
         masters[masterIndex] = withMasterList(master, parent.region, pages, next)
         return { ...document, masters }
      }
      case 'body':
         return updateNodeById(document, parent.nodeId, node => {
            if (!hasBody(node)) return node
            const body = update(node.body)
            return body === node.body ? node : { ...node, body }
         })
      case 'cell':
         return updateNodeById(document, parent.gridId, node => {
            if (node.kind !== 'grid') return node
            const cellIndex = node.cells.findIndex(cell => cell.id === parent.cellId)
            if (cellIndex === -1) return node
            const cell = node.cells[cellIndex]
            const body = update(cell.body)
            if (body === cell.body) return node
            const cells = node.cells.slice()
            cells[cellIndex] = { ...cell, body }
            return { ...node, cells }
         })
   }
}

/** Replaces one node wherever it lives. Returns the input document when `update` returns the same node. */
export function updateNodeById(document: TypstDocument, id: NodeId, update: (node: FlowNode) => FlowNode): TypstDocument {
   const location = findNode(document, id)
   if (location === null) return document
   return updateParentList(document, location.parent, list => {
      const current = list[location.index]
      const next = update(current)
      if (next === current) return list
      const copy = list.slice()
      copy[location.index] = next
      return copy
   })
}

/** Every node of the document, masters included, passed through `map` (parents before their children),
 *  rebuilt by position rather than by id, so it also holds for a stored payload whose ids are not yet known
 *  to be unique. Returns the input document when `map` changes nothing. */
export function mapEveryNode(document: TypstDocument, map: (node: FlowNode) => FlowNode): TypstDocument {
   function mapList<Node extends FlowNode>(list: readonly Node[]): Node[] {
      let changed = false
      const next = list.map(node => {
         const mapped = mapChildren(map(node))
         if (mapped !== node) changed = true
         return mapped as Node
      })
      return changed ? next : (list as Node[])
   }
   function mapChildren(node: FlowNode): FlowNode {
      switch (node.kind) {
         case 'grid': {
            let changed = false
            const cells = node.cells.map(cell => {
               const body = mapList(cell.body)
               if (body === cell.body) return cell
               changed = true
               return { ...cell, body }
            })
            return changed ? { ...node, cells } : node
         }
         case 'columns':
         case 'repeat':
         case 'placed': {
            const body = mapList(node.body)
            return body === node.body ? node : { ...node, body }
         }
         default:
            return node
      }
   }
   let changed = false
   const masters = document.masters.map(master => {
      const next = mapMasterLists(master, list => mapList(list))
      if (next !== master) changed = true
      return next
   })
   const flow = mapList(document.flow)
   if (!changed && flow === document.flow) return document
   return { ...document, masters, flow }
}

// ###################
// # PLACEMENT RULES #
// ###################

/** Whether a placed node carries only the fields its place allows: a page item (directly in a master's items)
 *  has its alignment and a flow item none; a lock sits on page template content only. Either may have a layer. */
export function placedFitsPlace(node: PlacedNode, isPageItem: boolean, region: RegionKind): boolean {
   if (isPageItem !== (node.align !== undefined)) return false
   return region !== 'flow' || node.lock === undefined
}

/** Whether these nodes may sit in the given list: master items take placed nodes only, a shape item's body takes
 *  none, a break sits at the top level of the main flow and names an existing master if any, a page number sits in
 *  page template content, every placed node carries the fields its place allows, and repeats and templates keep
 *  their rules (repeatPlacement.ts). */
export function nodesFitParent(document: TypstDocument, nodes: readonly FlowNode[], context: ParentContext): boolean {
   if (context.parent.kind === 'masterRegion' && context.parent.region === 'items') {
      if (!nodes.every(node => node.kind === 'placed')) return false
   }
   if (context.parent.kind === 'body' && nodes.length > 0) {
      const holder = findNode(document, context.parent.nodeId)?.node
      if (holder?.kind === 'placed' && holder.shape !== undefined) return false
   }
   if (!repeatsFitList(document, nodes, context.region, context.ancestors)) return false
   let fits = true
   walkNodes(nodes, context.parent, context.ancestors, context.region, location => {
      const { node } = location
      if (isTopLevelOnly(node) && location.parent.kind !== 'flow') fits = false
      if (node.kind === 'break') {
         if (node.master !== undefined && findMaster(document, node.master) === null) fits = false
      }
      if (node.kind === 'pageNumber' && context.region === 'flow') fits = false
      if (node.kind === 'placed') {
         const isPageItem = location.parent.kind === 'masterRegion' && location.parent.region === 'items'
         if (!placedFitsPlace(node, isPageItem, context.region)) fits = false
      }
   })
   return fits
}

/** True when the main flow opens with a page break, which a document never does: page one would be blank and
 *  the first page's content start would sit on it. */
export function flowOpensWithBreak(document: TypstDocument): boolean {
   return document.flow[0]?.kind === 'break'
}

/** Whether the ids these nodes carry are distinct from each other and unused in the document, apart from
 *  `reusable` (the ids of a subtree the nodes replace). */
export function idsAreFresh(document: TypstDocument, nodes: readonly FlowNode[], reusable: ReadonlySet<NodeId> = new Set()): boolean {
   const seen = new Set<NodeId>()
   for (const id of collectSubtreeIds(nodes)) {
      if (seen.has(id)) return false
      seen.add(id)
      if (!reusable.has(id) && isIdInUse(document, id)) return false
   }
   return true
}
