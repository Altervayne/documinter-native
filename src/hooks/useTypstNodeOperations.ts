// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { findNode, type NodeLocation } from '../lib/typst/model/nodeIndex'
import { duplicateNode, moveNode, removeNodes, updateLeaf, updateNode, type LeafPatch, type NodePatch } from '../lib/typst/model/operations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind, typstTextUndoKind } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { FlowNodeKind, NodeId, ParentRef } from '../lib/typst/model/types'

/** Every edit the canvas, its toolbar and its inspector make on one node, bound to it. Structural edits
 *  record their own undo step; property and text edits coalesce per node and field. */
export interface NodeOperations {
   location:  NodeLocation
   /** The node's siblings, in order: the list it moves within. */
   siblings:  readonly { id: NodeId }[]
   moveUp:    () => void
   moveDown:  () => void
   /** Moves the node to `index` of `parent`, counted after it left its old place. */
   moveTo:    (parent: ParentRef, index: number) => void
   duplicate: () => void
   remove:    () => void
   /** Patches a leaf's fields; `property` names the undo coalescing key. */
   patchLeaf: (patch: LeafPatch, property: string) => void
   /** Patches a leaf's text, coalescing with the typing around it. */
   patchText: (patch: LeafPatch) => void
   /** Patches a node of the named kind. */
   patchNode: <Kind extends FlowNodeKind>(kind: Kind, patch: NodePatch<Kind>, property: string) => void
}

function newNodeId(): NodeId {
   return crypto.randomUUID()
}

/** The operations of the node `nodeId`, or null when it is not in the active document (nothing selected,
 *  or a selection that outlived its node). */
export function useTypstNodeOperations(nodeId: NodeId | null): NodeOperations | null {
   const editing = useTypstEditing()
   const location = nodeId === null ? null : findNode(editing.document, nodeId)
   if (nodeId === null || location === null) return null

   const siblings = siblingsOf(editing.document, location)
   const structural = { coalesce: false }
   const commitStructure = (operation: Parameters<typeof editing.commit>[1]): void => {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, structural)
   }

   return {
      location,
      siblings,
      moveUp:    () => commitStructure(document => {
         const current = findNode(document, nodeId)
         return current === null || current.index === 0 ? { document, touched: [] } : moveNode(document, nodeId, current.parent, current.index - 1)
      }),
      moveDown:  () => commitStructure(document => {
         const current = findNode(document, nodeId)
         return current === null ? { document, touched: [] } : moveNode(document, nodeId, current.parent, current.index + 1)
      }),
      moveTo:    (parent, index) => commitStructure(document => moveNode(document, nodeId, parent, index)),
      duplicate: () => {
         // One id generator per commit: the operation runs again against the freshest state, and both runs
         // must mint the same copy ids.
         const ids: NodeId[] = []
         const idFor = (index: number): NodeId => {
            while (ids.length <= index) ids.push(newNodeId())
            return ids[index]
         }
         const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
            let issued = 0
            return duplicateNode(document, nodeId, () => idFor(issued++))
         }, structural)
         if (touched[0] !== undefined) editing.select(touched[0])
      },
      remove:    () => commitStructure(document => removeNodes(document, [nodeId])),
      patchLeaf: (patch, property) => editing.commit(typstPropertyUndoKind(nodeId, property), document => updateLeaf(document, nodeId, patch)),
      patchText: patch => editing.commit(typstTextUndoKind(nodeId, { kind: 'richText' }), document => updateLeaf(document, nodeId, patch)),
      patchNode: (kind, patch, property) => editing.commit(typstPropertyUndoKind(nodeId, property), document => updateNode(document, nodeId, kind, patch)),
   }
}

/** The list a node sits in. */
function siblingsOf(document: Parameters<typeof findNode>[0], location: NodeLocation): readonly { id: NodeId }[] {
   const { parent } = location
   switch (parent.kind) {
      case 'flow':
         return document.flow
      case 'body': {
         const owner = findNode(document, parent.nodeId)?.node
         return owner !== undefined && (owner.kind === 'columns' || owner.kind === 'placed') ? owner.body : []
      }
      case 'cell': {
         const grid = findNode(document, parent.gridId)?.node
         return grid?.kind === 'grid' ? grid.cells.find(cell => cell.id === parent.cellId)?.body ?? [] : []
      }
      case 'masterRegion': {
         const master = document.masters.find(candidate => candidate.id === parent.masterId)
         const region = parent.firstPage ? master?.firstPage?.[parent.region] : master?.[parent.region]
         return region ?? []
      }
   }
}
