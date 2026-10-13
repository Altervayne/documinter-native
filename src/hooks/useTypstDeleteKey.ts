// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeCommands } from './useTypstNodeCommands'

// -- Utils Imports --
import { isNodeDeleteKey } from '../lib/typst/nodeDeleteKey'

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
   const commands = useTypstNodeCommands()
   return event => {
      const nodeId = editing.selectedId
      if (nodeId === null || !isNodeDeleteKey(event.nativeEvent, event.currentTarget)) return
      // The removal lands after this handler, so the surface takes the focus while the removed node's row or
      // region still holds it.
      const outcome = commands.remove(nodeId, select)
      if (outcome === 'none') return
      event.preventDefault()
      if (outcome === 'removed') event.currentTarget.focus({ preventScroll: true })
   }
}
