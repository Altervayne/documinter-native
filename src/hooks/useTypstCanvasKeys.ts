/*
 * The Typst page's keyboard shortcuts for the selected node (canvasShortcuts.ts): Shift+F10 and the Menu key open its
 * menu, Ctrl+D Duplicate, Alt+Up and Alt+Down Move up and Move down, Ctrl+Up and Ctrl+Down Bring forward and Send back
 * (with Shift, To front and To back). On a text block typed on the page, Enter and any key that types a character, P
 * included, start typing in it; elsewhere Enter runs Edit in window (Edit source on raw Typst) and P arms the pen. Each
 * other key runs the node menu's own entry (nodeMenuEntries.tsx), so it does exactly what its row does and is refused
 * exactly where its row is left out or disabled, with the row's undo step.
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
import { isMenuItem, isSubmenuEntry } from '../lib/contextMenuNavigation'
import { canvasShortcutOf, isClipboardShortcut, typedTextOf } from '../lib/typst/canvasShortcuts'
import { nodeElementOf } from '../lib/typst/keyboardMenuAnchor'
import { nodeMenuEntries } from '../lib/typst/nodeMenuEntries'
import { isOverlayOpen } from '../lib/typst/surfaceKeys'
import { canvasModeOf } from '../lib/typst/templateMode'
import { endFieldOf, startFieldOf } from '../lib/typst/typableFields'
import { editText } from '../lib/typst/model/textEdits'
import { typstTextUndoKind } from '../lib/typst/model/undoKinds'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import { plainTypedText } from '../lib/typst/typingInput'

// -- Type Imports --
import type { TypstCanvasMenu } from './useTypstCanvasMenu'
import type { CanvasShortcut, ClipboardShortcut } from '../lib/typst/canvasShortcuts'
import type { ContextMenuEntry, ContextMenuItem } from '../molecules/ContextMenu'

// #############
// # CONSTANTS #
// #############

/** The node menu row each shortcut runs. */
const ENTRY_OF: Record<Exclude<CanvasShortcut, 'menu' | 'pen' | ClipboardShortcut>, string> = {
   edit:         'edit',
   duplicate:    'duplicate',
   moveUp:       'moveUp',
   moveDown:     'moveDown',
   bringForward: 'arrange:forward',
   sendBackward: 'arrange:backward',
   bringToFront: 'arrange:front',
   sendToBack:   'arrange:back',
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

// ###########
// # HELPERS #
// ###########

/** The row with `id`, in the menu or in one of its submenus; null when it is left out, or sits in a disabled submenu. */
function rowOf(entries: readonly ContextMenuEntry[], id: string): ContextMenuItem | null {
   for (const entry of entries) {
      if (isMenuItem(entry) && entry.id === id) return entry
      if (isSubmenuEntry(entry) && entry.disabled !== true) {
         const found = rowOf(entry.entries, id)
         if (found !== null) return found
      }
   }
   return null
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
   function runEntry(shortcut: Exclude<CanvasShortcut, 'menu' | 'pen' | ClipboardShortcut>): boolean {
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
      const entry = rowOf(entries, ENTRY_OF[shortcut])
      if (entry === null || entry.disabled === true) return false
      entry.onSelect()
      return true
   }

   /** Starts typing at the end of the selected node, with `typed` added there when a key typed it, or, from Enter on a
    *  table, at the start of its first cell; false where the node is not typed on the page. */
   function startTyping(typed: string | null = null): boolean {
      const nodeId = editing.selectedId
      const mode = canvasModeOf(editing.templateMode)
      const start = nodeId === null || typed !== null ? null : startFieldOf(editing.document, nodeId, mode)
      const field = start ?? (nodeId === null ? null : endFieldOf(editing.document, nodeId, mode))
      if (nodeId === null || field === null) return false
      const target = { nodeId, field, copy: editing.selectedCopy }
      editing.startEditing(target)
      const store = editing.textCaret
      if (start !== null && store !== undefined) {
         const selection = { anchor: 0, caret: { offset: 0, prefersEnd: false, goalX: null } }
         store.set({ target, selection, page: editing.selectedPage ?? 0, serial: (store.get()?.serial ?? 0) + 1 })
      }
      if (typed === null) return true
      editing.commit(typstTextUndoKind(nodeId, field), document => {
         const key = geometryKeyOf(document, nodeId, field)
         const end = key === null ? null : modelFieldOf(document, nodeId, key)?.text.length ?? null
         return end === null ? { document, touched: [] } : editText(document, { nodeId, field, splice: { offset: end, deleteLength: 0, insert: plainTypedText(typed) } })
      })
      return true
   }

   return event => {
      const shortcut = canvasShortcutOf(event.nativeEvent, event.currentTarget)
      const isFree = !isBusy && !isOverlayOpen(event.currentTarget.ownerDocument)
      if (shortcut === null) {
         const typed = isFree ? typedTextOf(event.nativeEvent, event.currentTarget) : null
         if (typed === null || !startTyping(typed)) return false
         event.preventDefault()
         return true
      }
      if (shortcut === 'menu') {
         event.preventDefault()
         armMenuKey()
         if (isFree && !event.repeat) canvasMenu.openFromKeys()
         return true
      }
      if (shortcut === 'pen' || shortcut === 'edit') {
         if (!isFree) return false
         if (startTyping(shortcut === 'pen' ? typedTextOf(event.nativeEvent, event.currentTarget) : null)) {
            event.preventDefault()
            return true
         }
      }
      if (shortcut === 'pen') {
         // An armed pen has nothing more to arm; Escape leaves it.
         if (editing.pen !== 'armed' && editing.pen !== 'drawing') editing.armPen()
         event.preventDefault()
         return true
      }
      if (isClipboardShortcut(shortcut)) return isFree && clipboardKeys(event)
      if (!isFree || !runEntry(shortcut)) return false
      event.preventDefault()
      return true
   }
}
