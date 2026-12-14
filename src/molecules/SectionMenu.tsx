// -- Library Imports --
import {
   CopyPlus, ChevronRight, ChevronDown, ChevronUp, Pencil, Trash2,
   ArrowUpFromLine, ArrowDownToLine,
} from 'lucide-react'

// -- Context / Hook Imports --
import { useDocumentMutations } from '../contexts/DocumentMutationsContext'
import { useLang } from '../contexts/LangContext'
import { useBlockPasteMenu } from '../hooks/useBlockPasteMenu'

// -- Lib / Util Imports --
import { mkSection } from '../lib/document'

// -- Component Imports --
import { ContextMenu } from './ContextMenu'
import type { ContextMenuEntry } from './ContextMenu'
import { pasteRow } from './blockClipboardRows'
import { readOnlyTitle } from '../lib/blockClipboard/menuState'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'

// -- Type Imports --
import type { Section } from '../types'

// #########
// # TYPES #
// #########

interface SectionMenuProps {
   section:       Section
   /** Drives Insert above/below targets and the Move up/down disabled state. */
   index:         number
   /** Disables the menu's Move down. */
   isLastSection: boolean
   position:      { x: number; y: number }
   /** Why the document takes no edit, or null: every row that writes is off. */
   readOnly:      ReadOnlyReason | null
   onToggle:      () => void
   onDuplicate:   () => void
   onRemove:      () => void
   onClose:       () => void
}

// #############
// # COMPONENT #
// #############

/** Structure panel section right-click menu, a thin adapter over the shared <ContextMenu>. It is its own component so the
 *  clipboard watching behind Paste runs only while the menu is open. */
export function SectionMenu({ section, index, isLastSection, position, readOnly, onToggle, onDuplicate, onRemove, onClose }: SectionMenuProps) {
   const { t } = useLang()
   const ctx = useDocumentMutations()
   const pasteAvailability = useBlockPasteMenu(readOnly)

   const readOnlyRow = readOnly !== null ? { disabled: true, hint: t.blockMenuReadOnly, title: readOnlyTitle(readOnly, t) } : {}

   /** Rename resolves to the canvas title: the panel row is navigation-only, so it has no inline
    *  edit of its own. Scrolls the canvas title (may be off-screen) into view and focuses it. */
   function focusCanvasTitle() {
      const titleEl = document.querySelector<HTMLElement>(`[data-section-id="${section.id}"] h2`)
      titleEl?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      titleEl?.focus()
   }

   const entries: ContextMenuEntry[] = [
      { label: t.sectionMenuInsertAbove, icon: <ArrowUpFromLine size={13} />, ...readOnlyRow, onSelect: () => ctx.insertSectionAt(index, mkSection(t.defaultSectionTitle)) },
      { label: t.sectionMenuInsertBelow, icon: <ArrowDownToLine size={13} />, ...readOnlyRow, onSelect: () => ctx.insertSectionAt(index + 1, mkSection(t.defaultSectionTitle)) },
      { type: 'separator' },
      { label: t.sectionMenuMoveUp,   icon: <ChevronUp size={13} />,   disabled: index === 0, ...readOnlyRow, onSelect: () => ctx.moveSecUp(section.id) },
      { label: t.sectionMenuMoveDown, icon: <ChevronDown size={13} />, disabled: isLastSection, ...readOnlyRow, onSelect: () => ctx.moveSecDown(section.id) },
      { label: t.sectionMenuDuplicate, icon: <CopyPlus size={13} />, ...readOnlyRow, onSelect: onDuplicate },
      pasteRow({
         label: t.blockMenuPasteEndOfSection, iconSize: 13, availability: pasteAvailability,
         onSelect: () => ctx.pasteBlockInSection(section.id),
      }),
      { type: 'separator' },
      {
         label:    section.collapsed ? t.sectionMenuExpand : t.sectionMenuCollapse,
         icon:     section.collapsed ? <ChevronDown size={13} /> : <ChevronRight size={13} />,
         ...readOnlyRow,
         onSelect: onToggle,
      },
      { label: t.sectionMenuRename, icon: <Pencil size={13} />, ...readOnlyRow, onSelect: focusCanvasTitle },
      { type: 'separator' },
      { label: t.sectionMenuDelete, icon: <Trash2 size={13} />, danger: true, ...readOnlyRow, onSelect: onRemove },
   ]

   return <ContextMenu position={position} entries={entries} onClose={onClose} />
}
