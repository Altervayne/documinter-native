/*
 * The field picker "{" opens at the caret of text typed on the page, read from the caret store so it renders with the
 * caret and never with the page. The brace and the filter show in its first line, never on the page.
 */

// -- Hook / Context Imports --
import { useTextCaretState, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { useFieldChips } from '../contexts/FieldChipContext'

// -- Component Imports --
import { FieldPickerMenu } from './FieldPickerMenu'

// -- Type Imports --
import type { TypstTextFormat } from '../hooks/useTypstTextFormat'

interface TypstPagePickerProps {
   store:  TextCaretStore
   format: TypstTextFormat
}

export function TypstPagePicker({ store, format }: TypstPagePickerProps) {
   const chips = useFieldChips()
   const picker = format.pickerOf(useTextCaretState(store))
   if (picker === null || chips === null) return null
   return (
      // A press in the menu never reaches the canvas under it.
      <span onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
         <FieldPickerMenu
            model={picker.model}
            query={picker.query}
            activeIndex={picker.activeIndex}
            anchorRect={picker.anchorRect}
            valueOf={chips.valueOf}
            itemCount={chips.itemCount}
            onChoose={picker.onChoose}
            onChooseNew={picker.onChooseNew}
            showsQuery
         />
      </span>
   )
}
