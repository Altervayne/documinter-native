// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { TypstEditorRequest } from '../contexts/TypstEditingContext'
import type { NodeId } from '../lib/typst/model/types'

export interface TypstEditingState {
   selectedId:  NodeId | null
   select:      (nodeId: NodeId | null) => void
   editor:      TypstEditorRequest | null
   openEditor:  (request: TypstEditorRequest) => void
   closeEditor: () => void
}

/** The selected node and the open editor window of the active tab, cleared when the tab changes: node ids
 *  belong to one document. */
export function useTypstEditingState(tabKey: string): TypstEditingState {
   const [owner, setOwner]           = useState(tabKey)
   const [selectedId, setSelectedId] = useState<NodeId | null>(null)
   const [editor, setEditor]         = useState<TypstEditorRequest | null>(null)

   // Adjust-state-on-prop-change: the new tab never sees the outgoing tab's selection, not even for a frame.
   if (owner !== tabKey) {
      setOwner(tabKey)
      setSelectedId(null)
      setEditor(null)
   }

   return {
      selectedId: owner === tabKey ? selectedId : null,
      select:     setSelectedId,
      editor:     owner === tabKey ? editor : null,
      openEditor: request => {
         setSelectedId(request.nodeId)
         setEditor(request)
      },
      closeEditor: () => setEditor(null),
   }
}
