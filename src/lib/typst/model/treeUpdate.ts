/*
 * The structural-sharing core under every node operation: resolve a parent reference to its list, rewrite
 * that list, and copy only the chain of objects above it. Every rewrite returns the input document itself
 * when the list comes back unchanged, which is what lets an operation report "nothing changed" by identity.
 * Also holds the placement rules a list must keep (break, page number and master items).
 */

// -- Utils Imports --
import { collectSubtreeIds, findMaster, findNode, isIdInUse, walkNodes } from './nodeIndex'

// -- Type Imports --
import type { FlowNode, NodeId, PageMaster, ParentRef, PlacedNode, RegionKind, TypstDocument } from './types'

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
         const list = parent.firstPage ? master.firstPage?.[parent.region] ?? [] : master[parent.region] ?? []
         return { parent, region: parent.region, list, ancestors: [master.id] }
      }
      case 'body': {
         const location = findNode(document, parent.nodeId)
         if (location === null) return null
         const { node } = location
         if (node.kind !== 'columns' && node.kind !== 'placed') return null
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

function withMasterRegion(master: PageMaster, parent: Extract<ParentRef, { kind: 'masterRegion' }>, list: FlowNode[]): PageMaster {
   // Master items hold placed nodes only; every writer checks that before it reaches this point.
   if (parent.firstPage) {
      const firstPage = { ...master.firstPage }
      if (parent.region === 'items') firstPage.items = list as PlacedNode[]
      else firstPage[parent.region] = list
      return { ...master, firstPage }
   }
   if (parent.region === 'items') return { ...master, items: list as PlacedNode[] }
   return { ...master, [parent.region]: list }
}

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
         const current = parent.firstPage ? master.firstPage?.[parent.region] : master[parent.region]
         const source = current ?? []
         const next = update(source)
         if (next === source) return document
         const masters = document.masters.slice()
         masters[masterIndex] = withMasterRegion(master, parent, next)
         return { ...document, masters }
      }
      case 'body':
         return updateNodeById(document, parent.nodeId, node => {
            if (node.kind !== 'columns' && node.kind !== 'placed') return node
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
      const next: PageMaster = { ...master, items: mapList(master.items) }
      if (master.header !== undefined) next.header = mapList(master.header)
      if (master.footer !== undefined) next.footer = mapList(master.footer)
      if (master.firstPage !== undefined) {
         const firstPage: NonNullable<PageMaster['firstPage']> = { ...master.firstPage }
         if (master.firstPage.header !== undefined) firstPage.header = mapList(master.firstPage.header)
         if (master.firstPage.footer !== undefined) firstPage.footer = mapList(master.firstPage.footer)
         if (master.firstPage.items !== undefined) firstPage.items = mapList(master.firstPage.items)
         next.firstPage = firstPage
      }
      const same = next.items === master.items && next.header === master.header && next.footer === master.footer
         && next.firstPage?.header === master.firstPage?.header && next.firstPage?.footer === master.firstPage?.footer
         && next.firstPage?.items === master.firstPage?.items
      if (same) return master
      changed = true
      return next
   })
   const flow = mapList(document.flow)
   if (!changed && flow === document.flow) return document
   return { ...document, masters, flow }
}

// ###################
// # PLACEMENT RULES #
// ###################

/** Whether these nodes may sit in the given list: master items take placed nodes only, a break sits at the
 *  top level of the main flow and names an existing master if any, a page number sits inside a header or
 *  footer region. */
export function nodesFitParent(document: TypstDocument, nodes: readonly FlowNode[], context: ParentContext): boolean {
   if (context.parent.kind === 'masterRegion' && context.parent.region === 'items') {
      if (!nodes.every(node => node.kind === 'placed')) return false
   }
   let fits = true
   walkNodes(nodes, context.parent, context.ancestors, context.region, location => {
      const { node } = location
      if (node.kind === 'break') {
         if (location.parent.kind !== 'flow') fits = false
         if (node.master !== undefined && findMaster(document, node.master) === null) fits = false
      }
      if (node.kind === 'pageNumber' && context.region !== 'header' && context.region !== 'footer') fits = false
   })
   return fits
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
