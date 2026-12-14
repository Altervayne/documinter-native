// -- Library Imports --
import { CopyPlus, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useDocumentMutations } from '../contexts/DocumentMutationsContext'
import { useLang } from '../contexts/LangContext'
import { useBlockPasteMenu } from '../hooks/useBlockPasteMenu'

// -- Component Imports --
import { ContextMenu } from './ContextMenu'
import type { ContextMenuEntry } from './ContextMenu'
import { clipboardRows } from './blockClipboardRows'
import { readOnlyTitle } from '../lib/blockClipboard/menuState'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'

// #########
// # TYPES #
// #########

interface TreeBlockMenuProps {
   secId:    string
   blockId:  string
   position: { x: number; y: number }
   /** Why the document takes no edit (preview, a recovery copy), or null: every row that writes is off, Copy stays. */
   readOnly: ReadOnlyReason | null
   onClose:  () => void
}

// #############
// # COMPONENT #
// #############

/** Panel-tree block right-click menu (Cut, Copy, Paste after, Duplicate, Delete); thin adapter over the shared <ContextMenu>. */
export function TreeBlockMenu({ secId, blockId, position, readOnly, onClose }: TreeBlockMenuProps) {
   const documentMutations = useDocumentMutations()
   const pasteAvailability = useBlockPasteMenu(readOnly)
   const { t } = useLang()

   const readOnlyRow = readOnly !== null ? { disabled: true, hint: t.blockMenuReadOnly, title: readOnlyTitle(readOnly, t) } : {}

   const entries: ContextMenuEntry[] = [
      ...clipboardRows({
         t, iconSize: 12, readOnly, availability: pasteAvailability,
         onCut:   () => documentMutations.cutBlock(blockId),
         onCopy:  () => documentMutations.copyBlock(blockId),
         onPaste: () => documentMutations.pasteBlockAfter(blockId),
      }),
      { type: 'separator' },
      { label: t.duplicateBlock, icon: <CopyPlus size={12} />, ...readOnlyRow, onSelect: () => documentMutations.duplicateBlock(secId, blockId) },
      { label: t.deleteBlock,    icon: <Trash2 size={12} />, danger: true, ...readOnlyRow, onSelect: () => documentMutations.removeBlock(secId, blockId) },
   ]

   return <ContextMenu position={position} entries={entries} onClose={onClose} className="min-w-[160px]" />
}
