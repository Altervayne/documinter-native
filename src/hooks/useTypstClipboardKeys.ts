/*
 * Ctrl+X, Ctrl+C and Ctrl+V on a surface that selects Typst nodes (the page canvas, the Structure panel), read by
 * canvasShortcuts.ts: by the letter the layout types, else by the key's place. They act on the selected node (Paste
 * lands after it, as Duplicate does) and, with nothing selected, Paste is the page's own. They stand down by the
 * surface's rules whenever a text field, a menu or a modal has the keys, so native copy and paste in fields and in
 * the rich text are untouched; a key taken calls preventDefault so the webview's own copy does not also run.
 */

// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstClipboard } from './useTypstClipboard'

// -- Utils Imports --
import { canvasShortcutOf, isClipboardShortcut } from '../lib/typst/canvasShortcuts'
import { isOverlayOpen } from '../lib/typst/surfaceKeys'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

/** The surface's keydown handler for the clipboard keys; true when it took the key. `select` takes the node after a
 *  cut. */
export function useTypstClipboardKeys(select: (nodeId: NodeId | null) => void): (event: KeyboardEvent<HTMLElement>) => boolean {
   const editing = useTypstEditing()
   const clipboard = useTypstClipboard()

   return event => {
      const shortcut = canvasShortcutOf(event.nativeEvent, event.currentTarget)
      if (!isClipboardShortcut(shortcut) || isOverlayOpen(event.currentTarget.ownerDocument)) return false
      const nodeId = editing.selectedId
      if (shortcut === 'paste') {
         if (nodeId === null) clipboard.pastePage()
         else clipboard.paste({ kind: 'after', nodeId })
      } else if (nodeId === null) {
         return false
      } else if (shortcut === 'copy') {
         clipboard.copy(nodeId)
      } else {
         // The removal lands after the clipboard has taken the write, so the surface takes the focus now, while the
         // cut node's row or region still holds it.
         event.currentTarget.focus({ preventScroll: true })
         clipboard.cut(nodeId, select)
      }
      event.preventDefault()
      return true
   }
}
