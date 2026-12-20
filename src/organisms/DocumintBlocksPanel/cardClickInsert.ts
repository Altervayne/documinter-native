/*
 * A click on a Documint catalog card, or its drop: the place is read from the canvas as it is at the click or the
 * release, the text field being typed in commits first, then the block is written as one undo step of its own and
 * selected. The card keeps the focus off itself (its mouse down is prevented), so the caret is still in its field when
 * the click lands.
 */

// -- Lib Imports --
import { clickPlace, type BlockBox, type ClickFacts, type NewBlockPlace } from '../../lib/documintCatalog/clickPlace'
import { isTypingTarget } from '../../lib/typingTarget'
import { blockIdAt } from '../../hooks/useBlockSelection'

// -- Type Imports --
import type { DocumintCanvasBridge, DocumintCanvasHandle } from '../../contexts/DocumintCanvasBridge'
import type { BlockType } from '../../types'

// ###########
// # HELPERS #
// ###########

/** The text field inside the canvas that has the focus, or null. */
function focusedField(host: HTMLElement): HTMLElement | null {
   const active = host.ownerDocument.activeElement
   return active instanceof HTMLElement && host.contains(active) && isTypingTarget(active) ? active : null
}

/** Every wrapper of a top-level block inside `within`: one outside any other block's wrapper. */
export function topLevelBoxes(within: HTMLElement): BlockBox[] {
   return Array.from(within.querySelectorAll<HTMLElement>('[data-block-id]')).flatMap(wrapper => {
      const blockId = wrapper.getAttribute('data-block-id')
      if (blockId === null || wrapper.parentElement?.closest('[data-block-id]') != null) return []
      const box = wrapper.getBoundingClientRect()
      return [{ blockId, top: box.top, bottom: box.bottom }]
   })
}

function readClickFacts(canvas: DocumintCanvasHandle): ClickFacts {
   const field = focusedField(canvas.host)
   const view = canvas.host.getBoundingClientRect()
   return {
      selectedBlockId: canvas.selectedBlockId,
      caretBlockId:    field === null ? null : blockIdAt(field),
      boxes:           topLevelBoxes(canvas.host),
      viewTop:         view.top,
      viewBottom:      view.bottom,
   }
}

// ##############
// # PUBLIC API #
// ##############

/** Inserts a block of `type` where a card's click puts it, then selects it; `onInserted` runs once it lands. */
export function insertFromCard(
   bridge:         DocumintCanvasBridge,
   type:           BlockType,
   insertNewBlock: (place: NewBlockPlace, type: BlockType) => string,
   onInserted:     () => void,
): void {
   const canvas = bridge.read()
   if (canvas === null) return
   insertAtPlace(bridge, clickPlace(canvas.sections, type, readClickFacts(canvas)), type, insertNewBlock, onInserted)
}

/** Inserts a block of `type` at `place`, a card's drop, then selects it; `onInserted` runs once it lands. */
export function insertAtPlace(
   bridge:         DocumintCanvasBridge,
   place:          NewBlockPlace,
   type:           BlockType,
   insertNewBlock: (place: NewBlockPlace, type: BlockType) => string,
   onInserted:     () => void,
): void {
   const canvas = bridge.read()
   if (canvas === null) return
   const land = (): void => {
      const current = bridge.read()
      if (current === null || current.activeTabKey !== canvas.activeTabKey) return
      current.selectInserted(insertNewBlock(place, type))
      onInserted()
   }
   const field = focusedField(canvas.host)
   if (field === null) {
      land()
      return
   }
   // The field commits its text on blur. The insert waits a tick for that commit to reach the document, so it is
   // recorded as a step of its own and Undo takes the block alone.
   field.blur()
   setTimeout(land, 0)
}
