/*
 * The block selection of the Documint canvas: one block id, held by the canvas and bound to a focus host (the
 * canvas scroll element). A block is selected by a click on its grip or by Escape from a text field inside it;
 * Escape on the host then climbs to the block's container, then to none. The id is checked against the document on
 * every render, so a block removed by any write (undo, a Pages action, a template apply, another tab) drops the
 * selection. A read-only canvas (preview, recovery copy) has no grips: a plain click on a block selects it there,
 * unless the click ends a text drag or lands on a link or control. A tab switch, a press anywhere but a grip, a field taking focus and focus leaving the canvas clear it.
 * UI state only: never in the model, never in the undo history.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type React from 'react'

// -- Lib Imports --
import { findBlockOnCanvas } from '../lib/document'
import { blockKeyActionOf } from '../lib/blockSelection/keys'
import { parentBlockId } from '../lib/blockSelection/order'
import { isTypingTarget } from '../lib/typingTarget'

// -- Type Imports --
import type { Section } from '../types'

// #############
// # CONSTANTS #
// #############

// Focus moving into these keeps the selection: a block editor window, a menu, a modal.
const KEEPS_SELECTION_SELECTOR = '.paw-window, [role="menu"], [aria-modal="true"]'

// A click on these keeps its own behaviour in a read-only canvas and selects nothing.
const INTERACTIVE_SELECTOR = 'a, button, input, textarea, select, summary, label, [role="button"], [contenteditable="true"]'

// #########
// # TYPES #
// #########

interface HeldSelection {
   blockId: string
   /** The tab the block was selected in; another tab never shows it. */
   tabKey:  string | undefined
}

interface UseBlockSelectionOptions {
   /** The focus host: the canvas scroll element. */
   hostRef:      React.RefObject<HTMLDivElement | null>
   sections:     Section[]
   activeTabKey: string | undefined
   readOnly:     boolean
}

export interface BlockSelection {
   /** The selected block, or null. */
   selectedBlockId: string | null
   /** Selects a block (focus moves to the host and the text selection collapses), or clears with null. */
   select:          (blockId: string | null) => void
   /** A click on a block's grip; ignored when it closes a drag. */
   selectFromGrip:  (blockId: string) => void
   /** Brackets a block drag, so the click a drop can fire on the grip does not select. */
   noteDragStart:   () => void
   noteDragEnd:     () => void
   /** The focus host's handlers, spread on the canvas scroll element. */
   hostHandlers: {
      onKeyDown:          (event: React.KeyboardEvent<HTMLDivElement>) => void
      onPointerDown:      (event: React.PointerEvent<HTMLDivElement>) => void
      onClick:            (event: React.MouseEvent<HTMLDivElement>) => void
      onContextMenuCapture: (event: React.MouseEvent<HTMLDivElement>) => void
      onFocus:            (event: React.FocusEvent<HTMLDivElement>) => void
      onBlur:             (event: React.FocusEvent<HTMLDivElement>) => void
   }
}

// ###########
// # HELPERS #
// ###########

/** The block a canvas element belongs to: the innermost block wrapper, or the paragraph the edit overlay holds. */
function blockIdAt(element: Element): string | null {
   const overlay = element.closest('[data-para-overlay]')
   if (overlay) return overlay.getAttribute('data-para-overlay') || null
   return element.closest('[data-block-id]')?.getAttribute('data-block-id') ?? null
}

// ##############
// # PUBLIC API #
// ##############

export function useBlockSelection({ hostRef, sections, activeTabKey, readOnly }: UseBlockSelectionOptions): BlockSelection {
   const [held, setHeld] = useState<HeldSelection | null>(null)
   const draggingRef     = useRef(false)

   // A selection that no longer applies is dropped, not hidden, so it never comes back with a redo or a return to
   // its tab.
   const isHeldValid = held !== null && held.tabKey === activeTabKey
      && findBlockOnCanvas(sections, held.blockId) !== null
   if (held !== null && !isHeldValid) setHeld(null)
   const selectedBlockId = isHeldValid ? held.blockId : null

   function select(blockId: string | null): void {
      if (blockId === null) { setHeld(null); return }
      setHeld({ blockId, tabKey: activeTabKey })
      window.getSelection()?.removeAllRanges()
      hostRef.current?.focus({ preventScroll: true })
   }

   function selectFromGrip(blockId: string): void {
      if (!draggingRef.current) select(blockId)
   }

   function noteDragStart(): void {
      draggingRef.current = true
   }

   // Cleared on the next task: the click a drop fires on the grip runs before it.
   function noteDragEnd(): void {
      setTimeout(() => { draggingRef.current = false }, 0)
   }

   function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
      if (blockKeyActionOf(event.nativeEvent) !== 'escape') return
      const host   = event.currentTarget
      const target = event.target
      if (target === host) {
         if (selectedBlockId === null) return
         event.preventDefault()
         select(parentBlockId(sections, selectedBlockId))
         return
      }
      if (!(target instanceof HTMLElement) || !host.contains(target) || !isTypingTarget(target)) return
      const blockId = blockIdAt(target)
      if (blockId === null) return
      event.preventDefault()
      // The field commits its text on blur, so it blurs before the block is selected.
      target.blur()
      select(blockId)
   }

   function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
      if (event.button !== 0 || held === null) return
      const target = event.target
      if (!(target instanceof Element) || !event.currentTarget.contains(target)) return
      if (target.closest('[data-block-grip]')) return
      setHeld(null)
   }

   // Read-only canvas: a click that leaves a collapsed selection, off any link or control, selects its block.
   function onClick(event: React.MouseEvent<HTMLDivElement>): void {
      if (!readOnly || event.button !== 0) return
      const target = event.target
      if (!(target instanceof Element) || !event.currentTarget.contains(target)) return
      if (target.closest(INTERACTIVE_SELECTOR)) return
      const textSelection = target.ownerDocument.getSelection()
      if (textSelection !== null && textSelection.rangeCount > 0 && !textSelection.isCollapsed) return
      const blockId = blockIdAt(target)
      if (blockId !== null) select(blockId)
   }

   // A right click moves the selection to the block under it; on the selected block it keeps it, so the block
   // menu opens on the selected block.
   function onContextMenuCapture(event: React.MouseEvent<HTMLDivElement>): void {
      if (selectedBlockId === null || readOnly) return
      const target = event.target
      if (!(target instanceof Element) || !event.currentTarget.contains(target)) return
      const blockId = blockIdAt(target)
      if (blockId !== selectedBlockId) select(blockId)
   }

   function onFocus(event: React.FocusEvent<HTMLDivElement>): void {
      if (held === null) return
      const target = event.target
      if (target !== event.currentTarget && event.currentTarget.contains(target) && isTypingTarget(target)) setHeld(null)
   }

   function onBlur(event: React.FocusEvent<HTMLDivElement>): void {
      if (held === null) return
      const host = event.currentTarget
      const next = event.relatedTarget
      if (next instanceof Element) {
         if (!host.contains(next) && !next.closest(KEEPS_SELECTION_SELECTOR)) setHeld(null)
         return
      }
      // Focus went nowhere: a press on chrome that takes no focus clears, the window losing focus does not.
      setTimeout(() => {
         if (document.hasFocus() && !host.contains(document.activeElement)) setHeld(null)
      }, 0)
   }

   return {
      selectedBlockId,
      select,
      selectFromGrip,
      noteDragStart,
      noteDragEnd,
      hostHandlers: { onKeyDown, onPointerDown, onClick, onContextMenuCapture, onFocus, onBlur },
   }
}
