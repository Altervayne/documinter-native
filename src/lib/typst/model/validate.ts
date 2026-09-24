/*
 * Invariant repair for a structurally sound Typst document: what a reader fixes rather than refuses. A
 * duplicate id is given a fresh one (its first occurrence keeps it), a page break naming a master that does
 * not exist loses the switch, and an image leaf naming an absent asset is kept and reported, never dropped:
 * the emitter prints it as a missing image. Structural faults are the parser's to refuse.
 */

// -- Utils Imports --
import { walkDocument } from './nodeIndex'

// -- Type Imports --
import type { AssetHash, FlowNode, NodeId, PageMaster, PlacedNode, TypstDocument } from './types'

export type ValidationNotice =
   | { kind: 'duplicateIdReplaced'; id: NodeId; replacement: NodeId }
   | { kind: 'breakMasterCleared'; nodeId: NodeId; master: NodeId }
   | { kind: 'missingAsset'; nodeId: NodeId; asset: AssetHash }

export interface ValidationResult {
   /** The input itself when nothing needed repair. */
   document: TypstDocument
   notices:  ValidationNotice[]
}

// ##############
// # DUPLICATES #
// ##############

function hasDuplicateIds(document: TypstDocument): boolean {
   const seen = new Set<NodeId>()
   let duplicate = false
   const claim = (id: NodeId): void => {
      if (seen.has(id)) duplicate = true
      seen.add(id)
   }
   for (const master of document.masters) claim(master.id)
   walkDocument(document, location => claim(location.node.id), location => claim(location.cell.id))
   return duplicate
}

// The rebuild claims ids in the same order walkDocument visits them, so "first occurrence" means the same
// thing for the check above and for the repair.
function replaceDuplicateIds(document: TypstDocument, newId: () => NodeId, notices: ValidationNotice[]): TypstDocument {
   const seen = new Set<NodeId>()
   const claim = (id: NodeId): NodeId => {
      if (!seen.has(id)) {
         seen.add(id)
         return id
      }
      let replacement = newId()
      while (seen.has(replacement)) replacement = newId()
      seen.add(replacement)
      notices.push({ kind: 'duplicateIdReplaced', id, replacement })
      return replacement
   }
   const mapList = (list: readonly FlowNode[]): FlowNode[] => list.map(mapNode)
   const mapPlaced = (list: readonly PlacedNode[]): PlacedNode[] => mapList(list) as PlacedNode[]
   function mapNode(node: FlowNode): FlowNode {
      const id = claim(node.id)
      switch (node.kind) {
         case 'grid':
            return { ...node, id, cells: node.cells.map(cell => {
               const cellId = claim(cell.id)
               return { ...cell, id: cellId, body: mapList(cell.body) }
            }) }
         case 'columns':
         case 'placed':
            return { ...node, id, body: mapList(node.body) }
         default:
            return { ...node, id }
      }
   }

   const masterIds = document.masters.map(master => claim(master.id))
   const masters = document.masters.map((master, index): PageMaster => {
      const copy: PageMaster = { ...master, id: masterIds[index] }
      if (master.header) copy.header = mapList(master.header)
      if (master.footer) copy.footer = mapList(master.footer)
      copy.items = mapPlaced(master.items)
      if (master.firstPage) {
         const firstPage: NonNullable<PageMaster['firstPage']> = {}
         if (master.firstPage.header) firstPage.header = mapList(master.firstPage.header)
         if (master.firstPage.footer) firstPage.footer = mapList(master.firstPage.footer)
         if (master.firstPage.items)  firstPage.items  = mapPlaced(master.firstPage.items)
         copy.firstPage = firstPage
      }
      return copy
   })
   return { ...document, masters, flow: mapList(document.flow) }
}

// ##########
// # REPAIR #
// ##########

export function validateTypstDocument(document: TypstDocument, newId: () => NodeId): ValidationResult {
   const notices: ValidationNotice[] = []
   let next = hasDuplicateIds(document) ? replaceDuplicateIds(document, newId, notices) : document

   const masterIds = new Set(next.masters.map(master => master.id))
   if (next.flow.some(node => node.kind === 'break' && node.master !== undefined && !masterIds.has(node.master))) {
      next = {
         ...next,
         flow: next.flow.map(node => {
            if (node.kind !== 'break' || node.master === undefined || masterIds.has(node.master)) return node
            notices.push({ kind: 'breakMasterCleared', nodeId: node.id, master: node.master })
            const { master: _dangling, ...unswitched } = node
            return unswitched
         }),
      }
   }

   walkDocument(next, location => {
      const { node } = location
      if (node.kind === 'block' && node.asset !== undefined && !Object.hasOwn(next.assets, node.asset)) {
         notices.push({ kind: 'missingAsset', nodeId: node.id, asset: node.asset })
      }
   })

   return { document: next, notices }
}
