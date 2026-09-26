// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { TypstEditorRequest, TypstPendingInsert, TypstRevealRequest } from '../contexts/TypstEditingContext'
import type { NodeId } from '../lib/typst/model/types'

export interface TypstEditingState {
   selectedId:       NodeId | null
   select:           (nodeId: NodeId | null) => void
   reveal:           (nodeId: NodeId) => void
   revealRequest:    TypstRevealRequest | null
   goToError:        (nodeId: NodeId) => void
   goToErrorRequest: TypstRevealRequest | null
   editor:           TypstEditorRequest | null
   openEditor:       (request: TypstEditorRequest) => void
   closeEditor:      () => void
   pendingInsert:    TypstPendingInsert | null
   holdInsert:       (pending: TypstPendingInsert) => void
   endInsertHold:    (pending: TypstPendingInsert) => void
}

/** The selected node, the pending reveal or Go to error, the open editor window and the insert waiting for its
 *  page, of the active tab, cleared when the tab changes: node ids belong to one document. */
export function useTypstEditingState(tabKey: string): TypstEditingState {
   const [owner, setOwner]                       = useState(tabKey)
   const [selectedId, setSelectedId]             = useState<NodeId | null>(null)
   const [revealRequest, setRevealRequest]       = useState<TypstRevealRequest | null>(null)
   const [goToErrorRequest, setGoToErrorRequest] = useState<TypstRevealRequest | null>(null)
   const [editor, setEditor]                     = useState<TypstEditorRequest | null>(null)
   const [pendingInsert, setPendingInsert]       = useState<TypstPendingInsert | null>(null)

   // Adjust-state-on-prop-change: the new tab never sees the outgoing tab's selection, not even for a frame.
   if (owner !== tabKey) {
      setOwner(tabKey)
      setSelectedId(null)
      setRevealRequest(null)
      setGoToErrorRequest(null)
      setEditor(null)
      setPendingInsert(null)
   }

   const isOwner = owner === tabKey
   return {
      selectedId:    isOwner ? selectedId : null,
      select:        setSelectedId,
      reveal:        nodeId => {
         setSelectedId(nodeId)
         setRevealRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1 }))
      },
      revealRequest: isOwner ? revealRequest : null,
      goToError:     nodeId => {
         setSelectedId(nodeId)
         setGoToErrorRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1 }))
      },
      goToErrorRequest: isOwner ? goToErrorRequest : null,
      editor:        isOwner ? editor : null,
      openEditor:    request => {
         setSelectedId(request.nodeId)
         setEditor(request)
      },
      closeEditor:   () => setEditor(null),
      pendingInsert: isOwner ? pendingInsert : null,
      holdInsert:    setPendingInsert,
      endInsertHold: pending => setPendingInsert(current => (current === pending ? null : current)),
   }
}
