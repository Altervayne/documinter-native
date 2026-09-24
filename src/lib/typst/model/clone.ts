/*
 * Deep copies with fresh ids, for duplicating a node and for duplicating a whole document. Asset keys are
 * shared, never copied: two leaves naming one hash show one image. List item ids are refreshed too, as the
 * Documint block duplicate does, so a copied list never shares item ids with its original.
 */

// -- Type Imports --
import type { ListItem } from '../../../types'
import type { FlowNode, NodeId, PageMaster, PlacedNode, TypstDocument } from './types'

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
   const clonePlaced = (list: readonly PlacedNode[]): PlacedNode[] => cloneList(list) as PlacedNode[]

   const masters = document.masters.map((master): PageMaster => {
      const copy: PageMaster = { ...master, id: masterIds.get(master.id) ?? newId(), items: clonePlaced(master.items) }
      if (master.header) copy.header = cloneList(master.header)
      if (master.footer) copy.footer = cloneList(master.footer)
      if (master.firstPage) {
         const firstPage: NonNullable<PageMaster['firstPage']> = {}
         if (master.firstPage.header) firstPage.header = cloneList(master.firstPage.header)
         if (master.firstPage.footer) firstPage.footer = cloneList(master.firstPage.footer)
         if (master.firstPage.items)  firstPage.items  = clonePlaced(master.firstPage.items)
         copy.firstPage = firstPage
      }
      return copy
   })

   return { ...document, masters, flow: cloneList(document.flow) }
}
