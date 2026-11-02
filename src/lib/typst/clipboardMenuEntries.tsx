/*
 * The Paste row of the Typst menus, shared by the node menu and the page background's: one look, with the reason as
 * the row's hint and its tooltip when the clipboard or the spot refuses it.
 */

// -- Icon Imports --
import { ClipboardPaste } from 'lucide-react'

// -- Utils Imports --
import { shortcutText } from '../shortcuts/shortcutText'

// -- Type Imports --
import type { ContextMenuItem } from '../../molecules/ContextMenu'
import type { T } from '../i18n'
import type { PasteAvailability } from './clipboard/menuState'

const ICON = 13

export function pasteEntry(t: T, availability: PasteAvailability, onSelect: () => void): ContextMenuItem {
   return {
      id:       'paste',
      label:    t.typstCanvasPaste,
      icon:     <ClipboardPaste size={ICON} />,
      shortcut: shortcutText('paste', t),
      ...availability.allowed ? {} : { disabled: true, hint: availability.hint, title: availability.title },
      onSelect,
   }
}
