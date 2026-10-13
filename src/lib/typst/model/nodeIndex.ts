/*
 * Id lookup over a Typst document. Documents are immutable, so an index built for one document object never
 * goes stale: it is cached per document in a WeakMap and collected with it. The walker is shared by the
 * index, validation and cloning, so every consumer agrees on which lists hold nodes.
 */

// -- Type Imports --
import type {
   ColumnsNode, FlowNode, GridCell, MasterPages, MasterRegion, MasterRegions, NodeId, PageMaster, ParentRef, PlacedNode, RegionKind,
   RepeatNode, TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

export interface NodeLocation {
   node:      FlowNode
   parent:    ParentRef
   /** Position in the parent list. */
   index:     number
   /** Enclosing ids, outermost first: a master id for master content, then any grid, cell, columns, Repeat or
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

/** Whether a node holds one list of nodes, its `body`, addressed as `{ kind: 'body', nodeId }`. */
export function hasBody(node: FlowNode): node is ColumnsNode | RepeatNode | PlacedNode {
   return node.kind === 'columns' || node.kind === 'repeat' || node.kind === 'placed'
}

/** A node's direct child lists: a grid's cell bodies, or a body. */
export function childLists(node: FlowNode): readonly (readonly FlowNode[])[] {
   if (node.kind === 'grid') return node.cells.map(cell => cell.body)
   return hasBody(node) ? [node.body] : []
}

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
      if (hasBody(node)) {
         walkList(node.body, { kind: 'body', nodeId: node.id }, inside, region, visitNode, visitCell)
      } else if (node.kind === 'grid') {
         node.cells.forEach((cell, cellIndex) => {
            visitCell?.({ cell, gridId: node.id, index: cellIndex, ancestors: inside, region })
            walkList(cell.body, { kind: 'cell', gridId: node.id, cellId: cell.id }, [...inside, cell.id], region, visitNode, visitCell)
         })
      }
   })
}

const MASTER_REGIONS: readonly MasterRegion[] = ['header', 'footer', 'items']

/** The scopes of a master's lists: every page (null), then the first page, then the following pages. */
export const MASTER_SCOPES: readonly (MasterPages | null)[] = [null, 'first', 'following']

/** The list one region of one scope of a master holds, or undefined when it is absent. */
export function masterList(master: PageMaster, region: MasterRegion, pages: MasterPages | null): readonly FlowNode[] | undefined {
   return pages === null ? master[region] : master[pages]?.[region]
}

/** The address of one region of one scope of a master. */
export function masterRegionParent(masterId: NodeId, region: MasterRegion, pages: MasterPages | null): ParentRef {
   return pages === null ? { kind: 'masterRegion', masterId, region } : { kind: 'masterRegion', masterId, region, pages }
}

/** The node lists of one master, with the parent reference that addresses each, every page first. */
export function masterRegionLists(master: PageMaster): { parent: ParentRef; region: MasterRegion; pages: MasterPages | null; list: readonly FlowNode[] }[] {
   const lists: { parent: ParentRef; region: MasterRegion; pages: MasterPages | null; list: readonly FlowNode[] }[] = []
   for (const pages of MASTER_SCOPES) {
      for (const region of MASTER_REGIONS) {
         const list = masterList(master, region, pages)
         if (list) lists.push({ parent: masterRegionParent(master.id, region, pages), region, pages, list })
      }
   }
   return lists
}

/** The master with every list it holds passed through `map`, rebuilt only where a list changed. */
export function mapMasterLists(master: PageMaster, map: (list: readonly FlowNode[], region: MasterRegion) => readonly FlowNode[]): PageMaster {
   let next = master
   for (const pages of MASTER_SCOPES) {
      for (const region of MASTER_REGIONS) {
         const list = masterList(master, region, pages)
         if (list === undefined) continue
         const mapped = map(list, region)
         if (mapped !== list) next = withMasterList(next, region, pages, mapped)
      }
   }
   return next
}

/** The master with one list replaced. An emptied scoped list is dropped, and its scope with it once it holds
 *  nothing. Master items hold placed nodes only; every writer checks that first. */
export function withMasterList(master: PageMaster, region: MasterRegion, pages: MasterPages | null, list: readonly FlowNode[]): PageMaster {
   if (pages === null) return region === 'items' ? { ...master, items: list as PlacedNode[] } : { ...master, [region]: list }
   const { [region]: _replaced, ...kept }: MasterRegions = master[pages] ?? {}
   const scoped: MasterRegions = list.length === 0 ? kept : { ...kept, [region]: list }
   const { [pages]: _scope, ...rest } = master
   return Object.keys(scoped).length === 0 ? rest : { ...rest, [pages]: scoped }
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

/** The node a region of the page stands for: the node it names, or for an empty grid cell's region (boxed under
 *  the cell's id) its grid. */
export function regionNodeId(document: TypstDocument, regionId: NodeId): NodeId {
   if (findNode(document, regionId) !== null) return regionId
   return findCell(document, regionId)?.gridId ?? regionId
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
