/*
 * When a key aimed at a selected block is not the block's to take. The keys live on the canvas host and stand down
 * whenever the press could be typing, belongs to a control inside a block, or to something open over the app, so
 * native copy and every inner control keep their own keys. Plain records in, a verdict out.
 */

// -- Type Imports --
import type { BlockKeyAction } from './keys'

// #########
// # TYPES #
// #########

/** What the stand-down rules read about the moment of the press. */
export interface BlockKeyState {
   /** The press was aimed at the canvas host itself, not at an element inside it. */
   isHostTarget: boolean
   /** A menu, popover or modal is open over the app. */
   overlayOpen:  boolean
   /** A block drag is in progress. */
   dragActive:   boolean
   /** A non-collapsed text range is selected in the document. */
   hasTextRange: boolean
}

/** The part of a DOM selection the range rule reads. */
export interface TextSelectionLike {
   isCollapsed: boolean
   rangeCount:  number
}

// ##############
// # PUBLIC API #
// ##############

/** True when the document holds a range of selected text rather than a caret or nothing. */
export function hasTextRange(selection: TextSelectionLike | null): boolean {
   return selection !== null && selection.rangeCount > 0 && !selection.isCollapsed
}

/** True when the key leaves the block alone. A selected text range keeps Copy and Cut for the text. */
export function blockKeyStandsDown(action: BlockKeyAction, state: BlockKeyState): boolean {
   if (!state.isHostTarget || state.overlayOpen || state.dragActive) return true
   return state.hasTextRange && (action === 'cut' || action === 'copy')
}
