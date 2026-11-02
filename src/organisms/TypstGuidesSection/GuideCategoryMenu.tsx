/*
 * A category header's menu, titled with the category and its color: Rename and Delete category. Delete is greyed while
 * the category is locked. Uncategorized has no menu.
 */

// -- Icon Imports --
import { Pencil, Trash2 } from 'lucide-react'

// -- Type Imports --
import type { ContextMenuEntry } from '../../molecules/ContextMenu'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { GuideCategoryChip } from '../../atoms/GuideCategoryChip'
import { ContextMenu } from '../../molecules/ContextMenu'

// #########
// # TYPES #
// #########

/** A category menu, open at a point of the screen. */
export interface GuideCategoryMenuRequest {
   x: number
   y: number
   /** Opened from the keys (the Menu key): the first row takes the focus. */
   keyboard: boolean
}

interface GuideCategoryMenuProps {
   name:     string
   color:    string
   isLocked: boolean
   request:  GuideCategoryMenuRequest
   onRename: () => void
   onDelete: () => void
   onClose:  () => void
}

// #############
// # COMPONENT #
// #############

export function GuideCategoryMenu({ name, color, isLocked, request, onRename, onDelete, onClose }: GuideCategoryMenuProps) {
   const { t } = useLang()
   const entries: ContextMenuEntry[] = [
      { type: 'title', label: name, icon: <GuideCategoryChip color={color} /> },
      { label: t.typstGuideCategoryRename, icon: <Pencil size={14} />, onSelect: onRename },
      { type: 'separator' },
      {
         label:    t.typstGuideCategoryDelete,
         icon:     <Trash2 size={14} />,
         danger:   true,
         disabled: isLocked,
         hint:     isLocked ? t.typstGuidesLocked : undefined,
         onSelect: onDelete,
      },
   ]
   return <ContextMenu position={{ x: request.x, y: request.y }} entries={entries} width={216} onClose={onClose} focusFirst={request.keyboard} />
}
