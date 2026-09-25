/*
 * The decorations of a Typst table's body rows in its window: each row gets its gutter (repeat and rules), a
 * repeating row its tint and the data scope its texts read (so "{" offers the item's fields), a cell carrying
 * rules its corner mark, and every row accepts an array dropped from the Data panel, which makes it repeat.
 */

// -- React Imports --
import type { DragEvent } from 'react'

// -- Context / Hook Imports --
import { FIELD_ARRAY_DRAG_TYPE, useFieldChips } from '../contexts/FieldChipContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTableRepeat } from './useTableRepeat'

// -- Lib Imports --
import { tableAt } from '../lib/typst/model/bindingOperations'

// -- Component Imports --
import { RowGutter } from '../organisms/TypstRowGutter'

// -- Type Imports --
import type { TableRowDecoration } from '../organisms/WysiwygArea/blocks/TableBlock'
import type { DataField, NodeId } from '../lib/typst/model/types'

/** The arrays a row can repeat over: the root arrays of the fields (repeats do not nest). */
function repeatableArrays(fields: readonly DataField[]): string[] {
   return fields.filter(field => field.type === 'array').map(field => field.key)
}

/** The decorations of a table's body rows in its window, or undefined when the document holds no field (no row
 *  can repeat or carry a rule, so no gutter is drawn). */
export function useTableRowDecoration(tableId: NodeId): ((rowIndex: number) => TableRowDecoration) | undefined {
   const chips = useFieldChips()
   const { document } = useTypstEditing()
   const repeat = useTableRepeat(tableId)
   const arrays = repeatableArrays(chips?.fields ?? [])
   if (chips === null || !chips.hasFields) return undefined
   const cellRules = tableAt(document, tableId)?.cellRules ?? []
   return rowIndex => {
      const isRepeating = repeat.repeating?.row === rowIndex
      return {
         cellClassName: columnIndex => (cellRules.some(entry => entry.row === rowIndex && entry.column === columnIndex) ? 'has-cell-rules' : undefined),
         className:  isRepeating ? 'is-repeat-row' : undefined,
         fieldScope: isRepeating ? repeat.repeating?.repeat : undefined,
         gutter:     <RowGutter row={rowIndex} arrays={arrays} tableId={tableId} />,
         onDragOver: (event: DragEvent<HTMLTableRowElement>) => {
            if (event.dataTransfer.types.includes(FIELD_ARRAY_DRAG_TYPE)) {
               event.preventDefault()
               event.dataTransfer.dropEffect = 'copy'
            }
         },
         onDrop: (event: DragEvent<HTMLTableRowElement>) => {
            const array = event.dataTransfer.getData(FIELD_ARRAY_DRAG_TYPE)
            if (array === '' || !arrays.includes(array)) return
            event.preventDefault()
            repeat.repeatRow(rowIndex, array)
         },
      }
   }
}
