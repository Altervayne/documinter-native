/*
 * The first keys the Typst page reads. While text is typed on the page every key aimed at the page is the text's:
 * the canvas shortcuts, Delete and the nudge stand down, Shift+F10 and the Menu key still open the menu, and the
 * app's undo keys still run the document's history. Escape climbs one state at a time: typing to selected, selected
 * to nothing, and only then is it template mode's. The caret's own keys run first, through `caretKeys`.
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { isHistoryInput, isPageTextInput } from '../lib/typst/canvasShortcuts'
import { isMenuKey } from '../lib/keyboardMenuGuard'
import { isOverlayOpen, isSurfaceKeyTarget } from '../lib/typst/surfaceKeys'

// #########
// # TYPES #
// #########

interface TextKeysOptions {
   /** The scrolling canvas column, which holds the page's text input. */
   scrollRef:  RefObject<HTMLDivElement | null>
   /** The caret's keys, run first while text is typed; true when one took the key. */
   caretKeys?: (event: KeyboardEvent<HTMLElement>) => boolean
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
export function useTypstTextKeys({ scrollRef, caretKeys }: TextKeysOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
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
         if (caretKeys?.(event) === true) return true
         if (isMenuKey(event.nativeEvent)) return false
         if (isPlainEscape(event) && !isOverlayOpen(surface.ownerDocument)) {
            event.preventDefault()
            editing.stopEditing()
         }
         return true
      }
      if (!isPlainEscape(event) || editing.selectedId === null || editing.editor !== null) return false
      if (!isSurfaceKeyTarget(event.target, surface) || isOverlayOpen(surface.ownerDocument)) return false
      event.preventDefault()
      editing.select(null)
      return true
   }
}
