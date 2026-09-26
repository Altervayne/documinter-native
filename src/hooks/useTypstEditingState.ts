// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { TypstEditorRequest, TypstPendingInsert, TypstRevealRequest } from '../contexts/TypstEditingContext'
import type { NodeId } from '../lib/typst/model/types'

export interface TypstEditingState {
   selectedId:       NodeId | null
   /** The page the selection was clicked on; null when it was made elsewhere (a panel, an undo). */
   selectedPage:     number | null
   select:           (nodeId: NodeId | null, page?: number) => void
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
   overlappingItem:     NodeId | null
   noteOverlappingItem: (nodeId: NodeId | null) => void
}

/** The selected node and the page it was clicked on, the pending reveal or Go to error, the open editor window,
 *  the insert waiting for its page and the placed item the page finds covering text, of the active tab, cleared
 *  when the tab changes: node ids belong to one document. */
export function useTypstEditingState(tabKey: string): TypstEditingState {
   const [owner, setOwner]                       = useState(tabKey)
   const [selectedId, setSelectedId]             = useState<NodeId | null>(null)
   const [selectedPage, setSelectedPage]         = useState<number | null>(null)
   const [revealRequest, setRevealRequest]       = useState<TypstRevealRequest | null>(null)
   const [goToErrorRequest, setGoToErrorRequest] = useState<TypstRevealRequest | null>(null)
   const [editor, setEditor]                     = useState<TypstEditorRequest | null>(null)
   const [pendingInsert, setPendingInsert]       = useState<TypstPendingInsert | null>(null)
   const [overlappingItem, setOverlappingItem]   = useState<NodeId | null>(null)

   // Adjust-state-on-prop-change: the new tab never sees the outgoing tab's selection, not even for a frame.
   if (owner !== tabKey) {
      setOwner(tabKey)
      setSelectedId(null)
      setSelectedPage(null)
      setRevealRequest(null)
      setGoToErrorRequest(null)
      setEditor(null)
      setPendingInsert(null)
      setOverlappingItem(null)
   }

   const isOwner = owner === tabKey
   const selectOn = (nodeId: NodeId | null, page: number | null): void => {
      setSelectedId(nodeId)
      setSelectedPage(nodeId === null ? null : page)
   }
   return {
      selectedId:    isOwner ? selectedId : null,
      selectedPage:  isOwner ? selectedPage : null,
      select:        (nodeId, page) => selectOn(nodeId, page ?? null),
      reveal:        nodeId => {
         selectOn(nodeId, null)
         setRevealRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1 }))
      },
      revealRequest: isOwner ? revealRequest : null,
      goToError:     nodeId => {
         selectOn(nodeId, null)
         setGoToErrorRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1 }))
      },
      goToErrorRequest: isOwner ? goToErrorRequest : null,
      editor:        isOwner ? editor : null,
      openEditor:    request => {
         if (request.nodeId !== selectedId) selectOn(request.nodeId, null)
         setEditor(request)
      },
      closeEditor:   () => setEditor(null),
      pendingInsert: isOwner ? pendingInsert : null,
      holdInsert:    setPendingInsert,
      endInsertHold: pending => setPendingInsert(current => (current === pending ? null : current)),
      overlappingItem:     isOwner ? overlappingItem : null,
      noteOverlappingItem: setOverlappingItem,
   }
}
