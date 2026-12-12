/*
 * The selection of text typed on the page, drawn on its page per line from the shown compile's geometry, in the
 * accent at a low alpha so the text reads through it. A selection holding one chip is the chip's ring instead.
 */

// -- Hook Imports --
import { textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'

// #########
// # TYPES #
// #########

interface TypstTextSelectionProps {
   store:     TextCaretStore
   field:     EditedField
   pageIndex: number
   scale:     number
}

// #############
// # CONSTANTS #
// #############

const SELECTION_CLASS = 'rounded-[1px] bg-accent-fill/25'

const CHIP_RING_CLASS = 'rounded-[3px] bg-data/10 shadow-[0_0_0_1.5px_var(--color-data)]'

// #############
// # COMPONENT #
// #############

export function TypstTextSelection({ store, field, pageIndex, scale }: TypstTextSelectionProps) {
   const view = textCaretView(field, useTextCaretState(store))
   const rects = view.selection.filter(rect => rect.page === pageIndex)
   return rects.map(rect => (
      <div
         key={`${rect.top}:${rect.x}`}
         aria-hidden="true"
         data-text-selection={view.isChip ? 'chip' : 'text'}
         className={`pointer-events-none absolute z-30 ${view.isChip ? CHIP_RING_CLASS : SELECTION_CLASS}`}
         style={{ left: rect.x * scale, top: rect.top * scale, width: rect.width * scale, height: rect.height * scale }}
      />
   ))
}
