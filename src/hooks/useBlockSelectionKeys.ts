/*
 * The keys of a selected Documint block on the canvas host. Ctrl or Command with X, C and V go through the block
 * clipboard the menus use, so the toasts, the read-only refusals and the undo step are the shipped ones; a cut selects
 * the block that took its place and a paste selects the first pasted block, so a second paste lands after it. The
 * arrows select the previous and next block, Delete removes the block through the menu's removal and its Undo toast and
 * selects the neighbour, and Enter puts the caret in the block's first editable. The keys act only when the host itself
 * is the target and stand down for everything the block rules name.
 */

// -- Lib Imports --
import { findBlockOnCanvas } from '../lib/document'
import { blockKeyActionOf } from '../lib/blockSelection/keys'
import { neighbourAfterRemoval, nextBlockId, parentBlockId, previousBlockId } from '../lib/blockSelection/order'
import { blockKeyStandsDown, hasTextRange } from '../lib/blockSelection/rules'
import { isOverlayOpen } from '../lib/overlayOpen'

// -- Type Imports --
import type React from 'react'
import type { Section, Side } from '../types'

// #############
// # CONSTANTS #
// #############

const EDITABLE_SELECTOR = '[contenteditable]:not([contenteditable="false"])'

// #########
// # TYPES #
// #########

interface UseBlockSelectionKeysOptions {
   selectedBlockId: string | null
   sections:        Section[]
   select:          (blockId: string | null) => void
   copyBlock:       (blockId: string) => void
   cutBlock:        (blockId: string, onRemoved?: (neighbourId: string | null) => void) => void
   pasteBlockAfter: (blockId: string, onPasted?: (pastedIds: string[]) => void) => void
   /** The menu's removal of a top-level block, with its Undo toast. */
   removeBlock:       (sectionId: string, blockId: string) => void
   /** The menu's removal of a column block. */
   removeColumnBlock: (sectionId: string, containerId: string, side: Side, blockId: string) => void
   /** Opens the edit overlay of a paragraph split across pages, caret at the character offset. */
   requestParagraphFocus: (blockId: string, caretOffset: number) => void
   /** A block drag is in progress. */
   isDragActive:    boolean
   /** The canvas takes no edit (preview, recovery copy): Delete and Enter do nothing. */
   readOnly:        boolean
}

// ##############
// # PUBLIC API #
// ##############

/** The host's keydown handler for the clipboard keys. */
export function useBlockSelectionKeys(options: UseBlockSelectionKeysOptions): (event: React.KeyboardEvent<HTMLDivElement>) => void {
   const { selectedBlockId, sections, select, copyBlock, cutBlock, pasteBlockAfter, removeBlock, removeColumnBlock, requestParagraphFocus, isDragActive, readOnly } = options

   return function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
      if (selectedBlockId === null) return
      const action = blockKeyActionOf(event.nativeEvent)
      if (action === null || action === 'escape') return
      const host = event.currentTarget
      const stands = blockKeyStandsDown(action, {
         isHostTarget: event.target === host,
         overlayOpen:  isOverlayOpen(host.ownerDocument),
         dragActive:   isDragActive,
         hasTextRange: hasTextRange(host.ownerDocument.getSelection()),
      })
      if (stands) return
      if (readOnly && (action === 'delete' || action === 'edit')) return
      event.preventDefault()
      if (action === 'copy') copyBlock(selectedBlockId)
      else if (action === 'cut') cutBlock(selectedBlockId, neighbourId => select(neighbourId))
      else if (action === 'paste') pasteBlockAfter(selectedBlockId, pastedIds => select(pastedIds[0] ?? null))
      else if (action === 'previous' || action === 'next') {
         const targetId = action === 'next' ? nextBlockId(sections, selectedBlockId) : previousBlockId(sections, selectedBlockId)
         if (targetId === null) return
         select(targetId)
         blockElementOf(host, targetId)?.scrollIntoView({ block: 'nearest' })
      } else if (action === 'delete') {
         const neighbourId = neighbourAfterRemoval(sections, selectedBlockId)
         if (!removeSelected()) return
         select(neighbourId)
      } else if (action === 'edit') {
         const blockElement = blockElementOf(host, selectedBlockId)
         const blockType    = findBlockOnCanvas(sections, selectedBlockId)?.block.type
         // An image types into its caption, not the alt field that comes first.
         const editable = blockElement?.querySelector<HTMLElement>(blockType === 'image' ? '.image-caption' + EDITABLE_SELECTOR : EDITABLE_SELECTOR)
         if (editable) {
            placeCaretAtStart(editable)
         } else if (blockType === 'p' || blockType === 'h2' || blockType === 'h3' || blockType === 'h4') {
            // The fragments of a paragraph split across pages are read-only: the overlay holds the whole paragraph.
            requestParagraphFocus(selectedBlockId, 0)
         } else {
            return
         }
         select(null)
      }
   }

   /** Removes the selected block the way its menu does; false when it is not on the canvas. */
   function removeSelected(): boolean {
      if (selectedBlockId === null) return false
      const found = findBlockOnCanvas(sections, selectedBlockId)
      if (found === null) return false
      const containerId = parentBlockId(sections, selectedBlockId)
      if (containerId === null) {
         removeBlock(found.section.id, selectedBlockId)
         return true
      }
      const container = found.section.blocks.find(block => block.id === containerId)
      const side: Side = container?.left?.some(block => block.id === selectedBlockId) ? 'left' : 'right'
      removeColumnBlock(found.section.id, containerId, side, selectedBlockId)
      return true
   }
}

// ###########
// # HELPERS #
// ###########

/** The first element of a block on the canvas; a split paragraph has one per fragment. */
function blockElementOf(host: HTMLElement, blockId: string): HTMLElement | null {
   return host.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`)
}

function placeCaretAtStart(editable: HTMLElement): void {
   editable.focus({ preventScroll: true })
   const range = editable.ownerDocument.createRange()
   range.selectNodeContents(editable)
   range.collapse(true)
   const selection = editable.ownerDocument.getSelection()
   selection?.removeAllRanges()
   selection?.addRange(range)
}
