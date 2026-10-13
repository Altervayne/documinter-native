/*
 * The decorations of a Typst table's body rows in its window: each row gets its gutter (its menu, the repeat and
 * rules), every row of a repeating range its tint and the data scope its texts read (so "{" offers the item's
 * fields), a cell carrying rules its corner mark, and every row accepts an array dropped from the Data panel, which
 * makes its range repeat.
 */

// -- Context / Hook Imports --
import { listenForFieldDrop, useFieldChips } from '../contexts/FieldChipContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTableRepeat } from './useTableRepeat'

// -- Lib Imports --
import { tableAt } from '../lib/typst/model/bindingOperations'
import { rowBindingAt } from '../lib/typst/model/pressScope'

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
   const repeat = useTableRepeat()
   const arrays = repeatableArrays(chips?.fields ?? [])
   if (chips === null || !chips.hasFields) return undefined
   const table = tableAt(document, tableId)
   const cellRules = table?.cellRules ?? []
   return rowIndex => {
      const repeated = rowBindingAt(table?.rowBindings, rowIndex)?.repeat
      return {
         cellClassName: columnIndex => (cellRules.some(entry => entry.row === rowIndex && entry.column === columnIndex) ? 'has-cell-rules' : undefined),
         className:  repeated === undefined ? undefined : 'is-repeat-row',
         fieldScope: repeated,
         gutter:     <RowGutter row={rowIndex} tableId={tableId} />,
         acceptsDrop: true,
         rowRef:     row => listenForFieldDrop(row, ({ path }) => {
            if (arrays.includes(path)) repeat.repeatRow(tableId, rowIndex, path)
         }),
      }
   }
}
