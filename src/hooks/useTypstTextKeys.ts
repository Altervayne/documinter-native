/*
 * The first keys the Typst page reads. While text is typed on the page every key aimed at the page is the text's:
 * the canvas shortcuts, Delete and the nudge stand down, Shift+F10 and the Menu key still open the menu, and the
 * app's undo keys still run the document's history. Escape climbs one state at a time: typing to selected, selected
 * to nothing, and only then is it template mode's. The order: the marks and the open field picker (`formatKeys`), the
 * keys that leave a field or a selected image (`crossKeys`), Enter, the deletes at a field's edge and
 * Tab in a list item that can go in or out (`structureKeys`), then the caret's own (`caretKeys`).
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { isHistoryInput, isPageTextInput } from '../lib/typst/canvasShortcuts'
import { isMenuKey } from '../lib/keyboardMenuGuard'
import { isOverlayOpen } from '../lib/overlayOpen'
import { isSurfaceKeyTarget } from '../lib/typst/surfaceKeys'

// #########
// # TYPES #
// #########

interface TextKeysOptions {
   /** The scrolling canvas column, which holds the page's text input. */
   scrollRef:  RefObject<HTMLDivElement | null>
   /** The arrows at a field's edge and Tab, run before the caret's keys, and for an arrow on a selected image; true
    *  when one took the key. */
   crossKeys?: (event: KeyboardEvent<HTMLElement>) => boolean
   /** Enter, Backspace or Delete at a field's edge and Tab in a list item that can go in or out while text is typed, and the second press
    *  on a neighbour they selected; true when one took the key. */
   structureKeys?: (event: KeyboardEvent<HTMLElement>) => boolean
   /** The caret's keys, run first while text is typed; true when one took the key. */
   caretKeys?: (event: KeyboardEvent<HTMLElement>) => boolean
   /** Ctrl+B, Ctrl+I and the open field picker's keys, run before all others while text is typed; true when one took
    *  the key. */
   formatKeys?: (event: KeyboardEvent<HTMLElement>) => boolean
}

// ###########
// # HELPERS #
// ###########

function isPlainEscape(event: KeyboardEvent<HTMLElement>): boolean {
   return event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
      && !event.nativeEvent.isComposing && !event.defaultPrevented
}

// ########
// # HOOK #
// ########

/** The canvas column's first keydown handler; true when it took the key and the page's other keys stand down. */
export function useTypstTextKeys({ scrollRef, caretKeys, crossKeys, structureKeys, formatKeys }: TextKeysOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
   const editing = useTypstEditing()
   const isTyping = editing.textEditing !== null

   // An input's own history would undo its text behind the document's back: its undo and redo never run while text
   // is typed on the page, wherever they come from (the keys, a menu of the input).
   const refuseHistory = useEffectEvent((event: InputEvent) => {
      if (isHistoryInput(event) && isPageTextInput(event.target)) event.preventDefault()
   })
   useEffect(() => {
      const root = scrollRef.current
      if (!isTyping || root === null) return
      const listener = (event: InputEvent): void => refuseHistory(event)
      root.addEventListener('beforeinput', listener)
      return () => root.removeEventListener('beforeinput', listener)
   }, [isTyping, scrollRef])

   return event => {
      const surface = event.currentTarget
      if (isTyping) {
         if (!isSurfaceKeyTarget(event.target, surface) && !isPageTextInput(event.target)) return false
         // A key inside an open composition is the input method's: no caret move, no field crossing.
         if (event.nativeEvent.isComposing) return true
         if (formatKeys?.(event) === true) return true
         if (crossKeys?.(event) === true) return true
         if (structureKeys?.(event) === true) return true
         if (caretKeys?.(event) === true) return true
         if (isMenuKey(event.nativeEvent)) return false
         if (isPlainEscape(event) && !isOverlayOpen(surface.ownerDocument)) {
            event.preventDefault()
            editing.stopEditing()
         }
         return true
      }
      if (editing.selectedId === null || editing.editor !== null) return false
      if (!isSurfaceKeyTarget(event.target, surface) || isOverlayOpen(surface.ownerDocument)) return false
      if (!isPlainEscape(event)) return structureKeys?.(event) === true || crossKeys?.(event) === true
      event.preventDefault()
      editing.select(null)
      return true
   }
}
