/*
 * The clipboard keys of a selected Documint block: Ctrl or Command with X, C and V on the canvas host, through the
 * block clipboard the menus use, so the toasts, the read-only refusals and the undo step are the shipped ones. The keys
 * act only when the host itself is the target and stand down for everything the block rules name. A cut selects the
 * block that took its place; a paste selects the first pasted block, so a second paste lands after it.
 */

// -- Lib Imports --
import { blockKeyActionOf } from '../lib/blockSelection/keys'
import { blockKeyStandsDown, hasTextRange } from '../lib/blockSelection/rules'
import { isOverlayOpen } from '../lib/overlayOpen'

// -- Type Imports --
import type React from 'react'

// #########
// # TYPES #
// #########

interface UseBlockSelectionKeysOptions {
   selectedBlockId: string | null
   select:          (blockId: string | null) => void
   copyBlock:       (blockId: string) => void
   cutBlock:        (blockId: string, onRemoved?: (neighbourId: string | null) => void) => void
   pasteBlockAfter: (blockId: string, onPasted?: (pastedIds: string[]) => void) => void
   /** A block drag is in progress. */
   isDragActive:    boolean
}

// ##############
// # PUBLIC API #
// ##############

/** The host's keydown handler for the clipboard keys. */
export function useBlockSelectionKeys(options: UseBlockSelectionKeysOptions): (event: React.KeyboardEvent<HTMLDivElement>) => void {
   const { selectedBlockId, select, copyBlock, cutBlock, pasteBlockAfter, isDragActive } = options

   return function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
      if (selectedBlockId === null) return
      const action = blockKeyActionOf(event.nativeEvent)
      if (action !== 'cut' && action !== 'copy' && action !== 'paste') return
      const host = event.currentTarget
      const stands = blockKeyStandsDown(action, {
         isHostTarget: event.target === host,
         overlayOpen:  isOverlayOpen(host.ownerDocument),
         dragActive:   isDragActive,
         hasTextRange: hasTextRange(host.ownerDocument.getSelection()),
      })
      if (stands) return
      event.preventDefault()
      if (action === 'copy') copyBlock(selectedBlockId)
      else if (action === 'cut') cutBlock(selectedBlockId, neighbourId => select(neighbourId))
      else pasteBlockAfter(selectedBlockId, pastedIds => select(pastedIds[0] ?? null))
   }
}
