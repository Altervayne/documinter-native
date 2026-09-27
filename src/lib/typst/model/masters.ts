/*
 * Page master operations. Content inside a master is edited through the node operations with a
 * `masterRegion` parent; these handle the masters themselves and their page settings. The document always
 * keeps one master, and removing a master clears every page break that switched to it.
 */

// -- Utils Imports --
import { findMaster, isIdInUse, masterRegionLists, walkMaster } from './nodeIndex'
import { idsAreFresh, nodesFitParent, updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { FlowNode, Length, NodeId, OperationResult, PageMaster, TypstDocument } from './types'

export type MasterPatch = Partial<Omit<PageMaster, 'id'>>

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

/** Whether every region of a master holds nodes that fit it, with ids fresh in the document apart from
 *  `reusable`. */
function masterContentFits(document: TypstDocument, master: PageMaster, reusable: ReadonlySet<NodeId>): boolean {
   const allNodes: FlowNode[] = []
   for (const { parent, region, list } of masterRegionLists(master)) {
      if (!nodesFitParent(document, list, { parent, region, list, ancestors: [master.id] })) return false
      allNodes.push(...list)
   }
   return idsAreFresh(document, allNodes, reusable)
}

function subtreeIdsOf(master: PageMaster): Set<NodeId> {
   const ids = new Set<NodeId>()
   walkMaster(master, location => ids.add(location.node.id), location => ids.add(location.cell.id))
   return ids
}

/** Adds a master at `index` (default: last). Its id and every id inside it must be new to the document. */
export function addMaster(document: TypstDocument, master: PageMaster, index: number = document.masters.length): OperationResult {
   if (!Number.isInteger(index) || index < 0 || index > document.masters.length) return unchanged(document)
   if (isIdInUse(document, master.id) || subtreeIdsOf(master).has(master.id)) return unchanged(document)
   if (!masterContentFits(document, master, new Set())) return unchanged(document)
   const masters = [...document.masters.slice(0, index), master, ...document.masters.slice(index)]
   return { document: { ...document, masters }, touched: [master.id] }
}

/** Patches a master's own fields or replaces whole regions; a field patched to undefined is removed. Replaced
 *  regions are checked like an insert. */
export function updateMaster(document: TypstDocument, id: NodeId, patch: MasterPatch): OperationResult {
   const masterIndex = document.masters.findIndex(master => master.id === id)
   if (masterIndex === -1 || 'id' in patch) return unchanged(document)
   const current = document.masters[masterIndex]
   const changed = Object.entries(patch).some(([key, value]) => !Object.is((current as unknown as Record<string, unknown>)[key], value))
   if (!changed) return unchanged(document)
   const merged: Record<string, unknown> = { ...current, ...patch }
   for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete merged[key]
   }
   const next = merged as unknown as PageMaster
   if (!masterContentFits(document, next, subtreeIdsOf(current))) return unchanged(document)
   const masters = document.masters.slice()
   masters[masterIndex] = next
   return { document: { ...document, masters }, touched: [id] }
}

/** Sets where the flow starts on document page one, from the top edge of the paper; null returns it to the top
 *  margin. A negative length is refused. */
export function setFirstContentTop(document: TypstDocument, masterId: NodeId, top: Length | null): OperationResult {
   const masterIndex = document.masters.findIndex(master => master.id === masterId)
   if (masterIndex === -1) return unchanged(document)
   const current = document.masters[masterIndex]
   if (top === null) {
      if (current.firstContentTop === undefined) return unchanged(document)
      const { firstContentTop: _cleared, ...rest } = current
      return withMaster(document, masterIndex, rest)
   }
   if (!Number.isFinite(top.value) || top.value < 0) return unchanged(document)
   const previous = current.firstContentTop
   if (previous !== undefined && previous.unit === top.unit && previous.value === top.value) return unchanged(document)
   return withMaster(document, masterIndex, { ...current, firstContentTop: { ...top } })
}

function withMaster(document: TypstDocument, masterIndex: number, master: PageMaster): OperationResult {
   const masters = document.masters.slice()
   masters[masterIndex] = master
   return { document: { ...document, masters }, touched: [master.id] }
}

/** Removes a master unless it is the last one. Page breaks that switched to it lose their switch and are
 *  reported as touched. */
export function removeMaster(document: TypstDocument, id: NodeId): OperationResult {
   if (document.masters.length <= 1 || findMaster(document, id) === null) return unchanged(document)
   let next: TypstDocument = { ...document, masters: document.masters.filter(master => master.id !== id) }
   const touched: NodeId[] = [id]
   for (const node of document.flow) {
      if (node.kind !== 'break' || node.master !== id) continue
      next = updateNodeById(next, node.id, current => {
         if (current.kind !== 'break') return current
         const { master: _removed, ...unswitched } = current
         return unswitched
      })
      touched.push(node.id)
   }
   return { document: next, touched }
}
