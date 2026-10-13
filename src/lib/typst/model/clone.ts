/*
 * Deep copies with fresh ids, for duplicating a node and for duplicating a whole document. Asset keys are
 * shared, never copied: two leaves naming one hash show one image. List item ids are refreshed too, as the
 * Documint block duplicate does, so a copied list never shares item ids with its original.
 */

// -- Utils Imports --
import { mapMasterLists } from './nodeIndex'

// -- Type Imports --
import type { ListItem } from '../../../types'
import type { FlowNode, NodeId, PageMaster, TypstDocument } from './types'

function cloneListItem(item: ListItem, newId: () => NodeId): ListItem {
   return { ...item, id: newId(), children: item.children.map(child => cloneListItem(child, newId)) }
}

/** A deep copy of a node whose every node, grid cell and list item carries a fresh id. A break keeps the
 *  master it names. */
export function cloneNodeWithFreshIds(node: FlowNode, newId: () => NodeId): FlowNode {
   const cloneList = (list: readonly FlowNode[]): FlowNode[] => list.map(child => cloneNodeWithFreshIds(child, newId))
   switch (node.kind) {
      case 'block': {
         const copy = { ...node, id: newId() }
         if (node.items) copy.items = node.items.map(item => cloneListItem(item, newId))
         return copy
      }
      case 'grid':
         return { ...node, id: newId(), cells: node.cells.map(cell => ({ ...cell, id: newId(), body: cloneList(cell.body) })) }
      case 'columns':
      case 'repeat':
      case 'placed':
         return { ...node, id: newId(), body: cloneList(node.body) }
      default:
         return { ...node, id: newId() }
   }
}

/** A copy of the whole document with fresh ids everywhere, masters included. Break master references
 *  follow their master's new id. */
export function cloneTypstWithFreshIds(document: TypstDocument, newId: () => NodeId): TypstDocument {
   const masterIds = new Map<NodeId, NodeId>()
   for (const master of document.masters) masterIds.set(master.id, newId())

   const cloneList = (list: readonly FlowNode[]): FlowNode[] => list.map(node => {
      const copy = cloneNodeWithFreshIds(node, newId)
      if (copy.kind === 'break' && copy.master !== undefined) {
         const mapped = masterIds.get(copy.master)
         if (mapped !== undefined) return { ...copy, master: mapped }
         const { master: _dangling, ...unassigned } = copy
         return unassigned
      }
      return copy
   })
   const masters = document.masters.map((master): PageMaster => (
      { ...mapMasterLists(master, cloneList), id: masterIds.get(master.id) ?? newId() }
   ))

   return { ...document, masters, flow: cloneList(document.flow) }
}
