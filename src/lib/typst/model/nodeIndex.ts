/*
 * Id lookup over a Typst document. Documents are immutable, so an index built for one document object never
 * goes stale: it is cached per document in a WeakMap and collected with it. The walker is shared by the
 * index, validation and cloning, so every consumer agrees on which lists hold nodes.
 */

// -- Type Imports --
import type {
   FlowNode, GridCell, MasterRegion, NodeId, PageMaster, ParentRef, RegionKind, TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

export interface NodeLocation {
   node:      FlowNode
   parent:    ParentRef
   /** Position in the parent list. */
   index:     number
   /** Enclosing ids, outermost first: a master id for master content, then any grid, cell, columns or
    *  placed ids down to the parent. */
   ancestors: readonly NodeId[]
   region:    RegionKind
}

export interface CellLocation {
   cell:      GridCell
   gridId:    NodeId
   index:     number
   ancestors: readonly NodeId[]
   region:    RegionKind
}

interface NodeIndex {
   nodes:   Map<NodeId, NodeLocation>
   cells:   Map<NodeId, CellLocation>
   masters: Map<NodeId, number>
}

/** Called for every node, depth first, parents before their children. */
export type NodeVisitor = (location: NodeLocation) => void

/** Called for every grid cell, before the nodes of its body. */
export type CellVisitor = (location: CellLocation) => void

// ##########
// # WALKER #
// ##########

function walkList(
   list: readonly FlowNode[],
   parent: ParentRef,
   ancestors: readonly NodeId[],
   region: RegionKind,
   visitNode: NodeVisitor,
   visitCell: CellVisitor | undefined,
): void {
   list.forEach((node, index) => {
      visitNode({ node, parent, index, ancestors, region })
      const inside = [...ancestors, node.id]
      if (node.kind === 'columns' || node.kind === 'placed') {
         walkList(node.body, { kind: 'body', nodeId: node.id }, inside, region, visitNode, visitCell)
      } else if (node.kind === 'grid') {
         node.cells.forEach((cell, cellIndex) => {
            visitCell?.({ cell, gridId: node.id, index: cellIndex, ancestors: inside, region })
            walkList(cell.body, { kind: 'cell', gridId: node.id, cellId: cell.id }, [...inside, cell.id], region, visitNode, visitCell)
         })
      }
   })
}

/** The node lists of one master, with the parent reference that addresses each. */
export function masterRegionLists(master: PageMaster): { parent: ParentRef; region: MasterRegion; list: readonly FlowNode[] }[] {
   const lists: { parent: ParentRef; region: MasterRegion; list: readonly FlowNode[] }[] = []
   const regions: MasterRegion[] = ['header', 'footer', 'items']
   for (const region of regions) {
      const list = master[region]
      if (list) lists.push({ parent: { kind: 'masterRegion', masterId: master.id, region }, region, list })
   }
   for (const region of regions) {
      const list = master.firstPage?.[region]
      if (list) lists.push({ parent: { kind: 'masterRegion', masterId: master.id, region, firstPage: true }, region, list })
   }
   return lists
}

/** Visits every node of one master, depth first. */
export function walkMaster(master: PageMaster, visitNode: NodeVisitor, visitCell?: CellVisitor): void {
   for (const { parent, region, list } of masterRegionLists(master)) {
      walkList(list, parent, [master.id], region, visitNode, visitCell)
   }
}

/** Visits every node of a list as if it sat under `parent`, depth first. */
export function walkNodes(
   list: readonly FlowNode[],
   parent: ParentRef,
   ancestors: readonly NodeId[],
   region: RegionKind,
   visitNode: NodeVisitor,
   visitCell?: CellVisitor,
): void {
   walkList(list, parent, ancestors, region, visitNode, visitCell)
}

/** Visits every node of the document: the masters in order, then the main flow. */
export function walkDocument(document: TypstDocument, visitNode: NodeVisitor, visitCell?: CellVisitor): void {
   for (const master of document.masters) walkMaster(master, visitNode, visitCell)
   walkList(document.flow, { kind: 'flow' }, [], 'flow', visitNode, visitCell)
}

// #########
// # INDEX #
// #########

const indexCache = new WeakMap<TypstDocument, NodeIndex>()

// A duplicate id keeps its first occurrence, so a lookup stays deterministic on a document that has not
// been through validation yet.
function buildIndex(document: TypstDocument): NodeIndex {
   const index: NodeIndex = { nodes: new Map(), cells: new Map(), masters: new Map() }
   document.masters.forEach((master, masterIndex) => {
      if (!index.masters.has(master.id)) index.masters.set(master.id, masterIndex)
   })
   walkDocument(
      document,
      location => { if (!index.nodes.has(location.node.id)) index.nodes.set(location.node.id, location) },
      location => { if (!index.cells.has(location.cell.id)) index.cells.set(location.cell.id, location) },
   )
   return index
}

function indexOf(document: TypstDocument): NodeIndex {
   let index = indexCache.get(document)
   if (index === undefined) {
      index = buildIndex(document)
      indexCache.set(document, index)
   }
   return index
}

export function findNode(document: TypstDocument, id: NodeId): NodeLocation | null {
   return indexOf(document).nodes.get(id) ?? null
}

export function findCell(document: TypstDocument, id: NodeId): CellLocation | null {
   return indexOf(document).cells.get(id) ?? null
}

export function findMaster(document: TypstDocument, id: NodeId): PageMaster | null {
   const masterIndex = indexOf(document).masters.get(id)
   return masterIndex === undefined ? null : document.masters[masterIndex]
}

/** True when the id names a node, a grid cell or a master anywhere in the document. */
export function isIdInUse(document: TypstDocument, id: NodeId): boolean {
   const index = indexOf(document)
   return index.nodes.has(id) || index.cells.has(id) || index.masters.has(id)
}

/** Every id a subtree carries: its nodes and grid cells. */
export function collectSubtreeIds(nodes: readonly FlowNode[]): NodeId[] {
   const ids: NodeId[] = []
   walkList(nodes, { kind: 'flow' }, [], 'flow', location => ids.push(location.node.id), location => ids.push(location.cell.id))
   return ids
}
