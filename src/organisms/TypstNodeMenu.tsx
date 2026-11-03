/*
 * The context menu of one Typst node, on whichever surface opened it. It holds the node it was opened for and
 * rebuilds its entries on every render from the current document, so a checked state follows an edit made with the
 * menu open, and it closes itself once the node is gone (an undo, a sample switch that hides it). Paste is enabled
 * from the clipboard snapshot at once; the reason a placement refuses it arrives right after (usePasteMenu).
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { usePasteMenu } from '../hooks/usePasteMenu'
import { useLengthFormat } from '../hooks/useLengthFormat'
import { useRuleActions } from '../hooks/useRuleActions'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Lib Imports --
import { findNode } from '../lib/typst/model/nodeIndex'
import { nodeMenuEntries } from '../lib/typst/nodeMenuEntries'
import { canvasModeOf } from '../lib/typst/templateMode'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'
import type { NodeMenuPanelTail, NodeMenuSubTargets, NodeMenuSurface } from '../lib/typst/nodeMenuEntries'
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'

// #########
// # TYPES #
// #########

/** A node's menu as it was asked for: the node and what the pointer was on, captured when it opened. */
export interface NodeMenuRequest {
   nodeId:     NodeId
   surface:    NodeMenuSurface
   sub:        NodeMenuSubTargets
   /** Where the menu opens, in viewport coordinates. */
   point:      { x: number; y: number }
   /** The element it was opened from, where a window or a picker opens once the menu has closed. */
   anchorRect: DOMRect
   /** Opened from the keys (Shift+F10, the Menu key): the first row takes the focus. */
   keyboard?:  boolean
   /** What lay under the pointer on `page` when the canvas menu opened there, listed by Select. */
   candidates?: { page: number; rows: readonly SelectionCandidate[] }
}

interface TypstNodeMenuProps {
   request: NodeMenuRequest
   onClose: () => void
   /** The Block panel's own entries, after the node's. */
   panel?:  NodeMenuPanelTail
}

// #############
// # COMPONENT #
// #############

export function TypstNodeMenu({ request, onClose, panel }: TypstNodeMenuProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const commands = useTypstNodeCommands()
   const rules = useRuleActions()
   const format = useLengthFormat()
   const isGone = findNode(editing.document, request.nodeId) === null
   const pasteMenu = usePasteMenu(() => ({ kind: 'after', nodeId: request.nodeId }))

   const close = useEffectEvent(onClose)
   useEffect(() => {
      if (isGone) close()
   }, [isGone])
   if (isGone) return null

   const entries = nodeMenuEntries({
      t,
      document:   editing.document,
      nodeId:     request.nodeId,
      mode:       canvasModeOf(editing.templateMode),
      surface:    request.surface,
      sub:        request.sub,
      hasFields:  chips?.hasFields === true,
      itemCount:  array => chips?.itemCount(array) ?? 0,
      anchorRect: request.anchorRect,
      commands,
      rules,
      panel,
      copy:       editing.selectedId === request.nodeId ? editing.selectedCopy : null,
      paste:      pasteMenu.availability,
      candidates: request.candidates === undefined ? undefined : { ...request.candidates, format },
   })
   return <ContextMenu position={request.point} entries={entries} onClose={onClose} focusFirst={request.keyboard === true} />
}
