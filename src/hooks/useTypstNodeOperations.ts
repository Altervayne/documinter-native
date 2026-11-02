// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { findNode, type NodeLocation } from '../lib/typst/model/nodeIndex'
import { duplicateNode, moveNodeStep, removeNodes, updateLeaf, updateNode, type LeafPatch, type NodePatch } from '../lib/typst/model/operations'
import { anchoredRunOf, siblingList } from '../lib/typst/model/placedAnchors'
import { placedOwnName } from '../lib/typst/model/placedName'
import { moveNodeInto } from '../lib/typst/nodeMoves'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind, typstTextUndoKind } from '../lib/typst/model/undoKinds'
import { withPrunedBindings } from '../lib/typst/press/fieldMoveText'

// -- Type Imports --
import type { TypstEditing } from '../contexts/TypstEditingContext'
import type { TextFieldRef } from '../lib/typst/model/textEdits'
import type { FlowNodeKind, NodeId, ParentRef } from '../lib/typst/model/types'

/** Every edit the canvas, its toolbar and its inspector make on one node, bound to it. Structural edits
 *  record their own undo step; property and text edits coalesce per node and field. */
export interface NodeOperations {
   location:  NodeLocation
   /** The node's siblings, in order: the list it sits in. */
   siblings:  readonly { id: NodeId }[]
   moveUp:    () => void
   moveDown:  () => void
   /** Moves the node to `index` of `parent`, counted after it left its old place, in place of `replaces`, a lone
    *  empty node there. Returns the ids it touched, none when nothing moved. */
   moveInto:  (parent: ParentRef, index: number, replaces: NodeId | null) => readonly NodeId[]
   duplicate: () => void
   remove:    () => void
   /** Patches a leaf's fields; `property` names the undo coalescing key. Returns the ids it touched, none when
    *  nothing changed. */
   patchLeaf: (patch: LeafPatch, property: string) => readonly NodeId[]
   /** Patches a leaf's text, coalescing with the typing around it in the same field (its body by default). */
   patchText: (patch: LeafPatch, field?: TextFieldRef) => void
   /** Patches a node of the named kind. */
   patchNode: <Kind extends FlowNodeKind>(kind: Kind, patch: NodePatch<Kind>, property: string) => void
}

function newNodeId(): NodeId {
   return crypto.randomUUID()
}

/** The operations of the node `nodeId`, or null when it is not in the active document (nothing selected,
 *  or a selection that outlived its node). */
export function useTypstNodeOperations(nodeId: NodeId | null): NodeOperations | null {
   return nodeOperationsOf(useTypstEditing(), useLang(), useToast(), nodeId)
}

/** The operations of the node `nodeId` over an editing seam, for a caller that picks the node per call (a menu
 *  acting on the node it was opened for). The language and the toasts are read only when a delete carries
 *  anchored items or a move removes item chips: a surface may run without them. */
export function nodeOperationsOf(
   editing: TypstEditing, lang: ReturnType<typeof useLang>, toast: ReturnType<typeof useToast>, nodeId: NodeId | null,
): NodeOperations | null {
   const location = nodeId === null ? null : findNode(editing.document, nodeId)
   if (nodeId === null || location === null) return null

   const siblings = siblingList(editing.document, nodeId)
   const structural = { coalesce: false }
   const commitStructure = (operation: Parameters<typeof editing.commit>[1]): readonly NodeId[] =>
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, structural)
   // A move out of a repeat's template (or into another array's) drops the item chips and the property bindings it
   // can no longer read, in the same step; the toast says how many.
   const commitMove = (operation: Parameters<typeof editing.commit>[1]): readonly NodeId[] => {
      const planned = operation(editing.document)
      const pruned = planned.pruned ?? 0
      const touched = commitStructure(operation)
      const message = withPrunedBindings(pruned > 0 ? lang.t.typstMovePruned.replace('{count}', String(pruned)) : null, planned.prunedBindings, lang.t)
      if (touched.length > 0 && message !== null) toast.showToast(message, { type: 'success' })
      return touched
   }

   return {
      location,
      siblings,
      moveUp:    () => commitMove(document => moveNodeStep(document, nodeId, 'up')),
      moveDown:  () => commitMove(document => moveNodeStep(document, nodeId, 'down')),
      moveInto:  (parent, index, replaces) => commitMove(document => moveNodeInto(document, nodeId, parent, index, replaces)),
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
      remove:    () => {
         // The placed items anchored to a node go with it; the toast says so, and one undo brings them all back.
         const carried = location.region === 'flow' ? anchoredRunOf(editing.document, nodeId) : []
         const carriedNode = carried.length === 1 ? findNode(editing.document, carried[0])?.node : undefined
         const carriedName = carriedNode === undefined ? '' : placedOwnName(carriedNode)
         const touched = commitStructure(document => removeNodes(document, [nodeId]))
         if (touched.length === 0 || carried.length === 0) return
         const { t } = lang
         toast.showToast(carried.length > 1
            ? t.typstPlacedDeletedMany.replace('{count}', String(carried.length))
            : carriedName === '' ? t.typstPlacedDeletedOne : t.typstPlacedDeletedOneNamed.replace('{name}', () => carriedName))
      },
      patchLeaf: (patch, property) => editing.commit(typstPropertyUndoKind(nodeId, property), document => updateLeaf(document, nodeId, patch)),
      patchText: (patch, field = { kind: 'richText' }) => editing.commit(typstTextUndoKind(nodeId, field), document => updateLeaf(document, nodeId, patch)),
      patchNode: (kind, patch, property) => editing.commit(typstPropertyUndoKind(nodeId, property), document => updateNode(document, nodeId, kind, patch)),
   }
}
