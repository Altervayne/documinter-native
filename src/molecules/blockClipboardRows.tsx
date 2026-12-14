/*
 * The Cut, Copy and Paste rows of the Documint block menus (the canvas block menu and the Structure tree menu), built
 * once so the two cannot drift, and the Paste row the section menu shares. A disabled row names its reason as a hint
 * and a tooltip; a tooltip of its own (`wholeTip`) says what a row acts on when the menu was opened on part of a block.
 */

// -- Library Imports --
import { ClipboardPaste, Copy, Scissors } from 'lucide-react'

// -- Type Imports --
import { readOnlyTitle } from '../lib/blockClipboard/menuState'
import type { BlockPasteAvailability, ReadOnlyReason } from '../lib/blockClipboard/menuState'
import type { T } from '../lib/i18n'
import type { ContextMenuItem } from './ContextMenu'

// #########
// # TYPES #
// #########

interface PasteRowOptions {
   label:        string
   iconSize:     number
   availability: BlockPasteAvailability
   onSelect:     () => void
   /** Shown as the tooltip when the row is enabled. */
   wholeTip?:    string
}

interface ClipboardRowsOptions {
   t:            T
   iconSize:     number
   /** Why the document takes no edit, or null: Cut is off, with that reason. */
   readOnly:     ReadOnlyReason | null
   availability: BlockPasteAvailability
   wholeTip?:    string
   onCut:        () => void
   onCopy:       () => void
   onPaste:      () => void
}

// ##############
// # PUBLIC API #
// ##############

export function pasteRow({ label, iconSize, availability, onSelect, wholeTip }: PasteRowOptions): ContextMenuItem {
   return {
      label,
      icon: <ClipboardPaste size={iconSize} />,
      ...availability.allowed
         ? { title: wholeTip }
         : { disabled: true, hint: availability.hint, title: availability.title },
      onSelect,
   }
}

export function clipboardRows({ t, iconSize, readOnly, availability, wholeTip, onCut, onCopy, onPaste }: ClipboardRowsOptions): ContextMenuItem[] {
   return [
      {
         label: t.typstCanvasCut,
         icon:  <Scissors size={iconSize} />,
         ...readOnly !== null
            ? { disabled: true, hint: t.blockMenuReadOnly, title: readOnlyTitle(readOnly, t, 'cut') }
            : { title: wholeTip },
         onSelect: onCut,
      },
      { label: t.typstCanvasCopy, icon: <Copy size={iconSize} />, title: wholeTip, onSelect: onCopy },
      pasteRow({ label: t.blockMenuPasteAfter, iconSize, availability, onSelect: onPaste, wholeTip }),
   ]
}
