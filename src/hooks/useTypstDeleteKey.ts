// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from './useTypstNodeOperations'

// -- Utils Imports --
import { canDelete } from '../lib/typst/editPermissions'
import { isNodeDeleteKey, selectionAfterRemoval } from '../lib/typst/nodeDeleteKey'
import { canvasModeOf, isTemplateNode } from '../lib/typst/templateMode'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

/** The keydown handler of a surface that selects Typst nodes: Delete or Backspace removes the selected node as one
 *  undo step, through the toolbar's own Delete, then hands the selection to the node that took its place through
 *  `select`. Outside template mode that is a node of the flow; page template content is never deleted there, and
 *  the refused press is noted for the Block panel to say where it is edited. In template mode it is template
 *  content. The surface element takes focus so the next press lands on it again once the focused row or region
 *  is gone with its node. */
export function useTypstDeleteKey(select: (nodeId: NodeId | null) => void): (event: KeyboardEvent<HTMLElement>) => void {
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)
   const mode = canvasModeOf(editing.templateMode)
   return event => {
      if (operations === null) return
      if (!isNodeDeleteKey(event.nativeEvent, event.currentTarget)) return
      const nodeId = operations.location.node.id
      if (!canDelete(editing.document, nodeId, mode)) {
         if (mode === 'content' && isTemplateNode(editing.document, nodeId)) {
            event.preventDefault()
            editing.noteDeleteRefused(nodeId)
         }
         return
      }
      event.preventDefault()
      const next = selectionAfterRemoval(operations.siblings, operations.location.index)
      event.currentTarget.focus({ preventScroll: true })
      operations.remove()
      select(next)
   }
}
