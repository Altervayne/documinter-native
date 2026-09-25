// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from './useTypstNodeOperations'

// -- Utils Imports --
import { isNodeDeleteKey, selectionAfterRemoval } from '../lib/typst/nodeDeleteKey'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

/** The keydown handler of a surface that selects Typst nodes: Delete or Backspace removes the selected flow node
 *  as one undo step, through the toolbar's own Delete, then hands the selection to the node that took its place
 *  through `select`. Page template content is left alone: it is edited in template mode. The surface element
 *  takes focus so the next press lands on it again once the focused row or region is gone with its node. */
export function useTypstDeleteKey(select: (nodeId: NodeId | null) => void): (event: KeyboardEvent<HTMLElement>) => void {
   const editing = useTypstEditing()
   const operations = useTypstNodeOperations(editing.selectedId)
   return event => {
      if (operations === null || operations.location.region !== 'flow') return
      if (!isNodeDeleteKey(event.nativeEvent, event.currentTarget)) return
      event.preventDefault()
      const next = selectionAfterRemoval(operations.siblings, operations.location.index)
      event.currentTarget.focus({ preventScroll: true })
      operations.remove()
      select(next)
   }
}
