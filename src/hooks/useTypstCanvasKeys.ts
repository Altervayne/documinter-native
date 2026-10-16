/*
 * The Typst page's keyboard shortcuts for the selected node (canvasShortcuts.ts): Shift+F10 and the Menu key open its
 * menu, Enter runs Edit in window (Edit source on raw Typst), Ctrl+D Duplicate, Alt+Up and Alt+Down Move up and Move
 * down. Each key runs the node menu's own entry (nodeMenuEntries.tsx), so a key does exactly what its row does and is
 * refused exactly where its row is left out or disabled, with the row's undo step.
 */

// -- React Imports --
import type { KeyboardEvent, RefObject } from 'react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useKeyboardMenuGuard } from './useKeyboardMenuGuard'
import { useRuleActions } from './useRuleActions'
import { useTypstClipboardKeys } from './useTypstClipboardKeys'
import { useTypstNodeCommands } from './useTypstNodeCommands'

// -- Utils Imports --
import { isMenuItem } from '../lib/contextMenuNavigation'
import { canvasShortcutOf, isClipboardShortcut } from '../lib/typst/canvasShortcuts'
import { nodeElementOf } from '../lib/typst/keyboardMenuAnchor'
import { nodeMenuEntries } from '../lib/typst/nodeMenuEntries'
import { isOverlayOpen } from '../lib/typst/surfaceKeys'
import { canvasModeOf } from '../lib/typst/templateMode'

// -- Type Imports --
import type { TypstCanvasMenu } from './useTypstCanvasMenu'
import type { CanvasShortcut, ClipboardShortcut } from '../lib/typst/canvasShortcuts'

// #############
// # CONSTANTS #
// #############

/** The node menu row each shortcut runs. */
const ENTRY_OF: Record<Exclude<CanvasShortcut, 'menu' | ClipboardShortcut>, string> = {
   edit:      'edit',
   duplicate: 'duplicate',
   moveUp:    'moveUp',
   moveDown:  'moveDown',
}

// #########
// # TYPES #
// #########

interface CanvasKeysOptions {
   /** The scrolling canvas column, where the node's box is read. */
   scrollRef:  RefObject<HTMLDivElement | null>
   canvasMenu: TypstCanvasMenu
   /** A gesture, a carried block or the lines mode holds the page: no key acts, and the menu key only keeps the
    *  webview's own menu away. */
   isBusy:     boolean
}

// ########
// # HOOK #
// ########

/** The canvas column's keydown handler for the shortcuts; true when it took the key. */
export function useTypstCanvasKeys({ scrollRef, canvasMenu, isBusy }: CanvasKeysOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const commands = useTypstNodeCommands()
   const rules = useRuleActions()
   const armMenuKey = useKeyboardMenuGuard()
   const clipboardKeys = useTypstClipboardKeys(editing.select)

   /** Runs the selected node's menu row for the shortcut; false where the menu leaves it out or disables it. */
   function runEntry(shortcut: Exclude<CanvasShortcut, 'menu' | ClipboardShortcut>): boolean {
      const nodeId = editing.selectedId
      const canvas = scrollRef.current
      if (nodeId === null || canvas === null) return false
      const entries = nodeMenuEntries({
         t,
         document:   editing.document,
         nodeId,
         mode:       canvasModeOf(editing.templateMode),
         surface:    'canvas',
         sub:        {},
         hasFields:  chips?.hasFields === true,
         itemCount:  array => chips?.itemCount(array) ?? 0,
         anchorRect: (nodeElementOf(canvas, nodeId) ?? canvas).getBoundingClientRect(),
         commands,
         rules,
      })
      const entry = entries.find(candidate => isMenuItem(candidate) && candidate.id === ENTRY_OF[shortcut])
      if (entry === undefined || !isMenuItem(entry) || entry.disabled === true) return false
      entry.onSelect()
      return true
   }

   return event => {
      const shortcut = canvasShortcutOf(event.nativeEvent, event.currentTarget)
      if (shortcut === null) return false
      const isFree = !isBusy && !isOverlayOpen(event.currentTarget.ownerDocument)
      if (shortcut === 'menu') {
         event.preventDefault()
         armMenuKey()
         if (isFree && !event.repeat) canvasMenu.openFromKeys()
         return true
      }
      if (isClipboardShortcut(shortcut)) return isFree && clipboardKeys(event)
      if (!isFree || !runEntry(shortcut)) return false
      event.preventDefault()
      return true
   }
}
