/*
 * Making a table body row repeat for each item of an array, and stopping it. Stopping removes the item chips
 * the row can no longer read in the same undo step, and a toast says how many went. A table repeats one row:
 * asking for a second says so instead.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { clearRowBinding, setRowBinding, tableAt } from '../lib/typst/model/bindingOperations'
import { enclosingArray, outOfScopeChipCount, rowBindingAt } from '../lib/typst/model/pressScope'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { displayedRowNumber } from '../lib/typst/press/dataLabels'

// -- Type Imports --
import type { DataPath, NodeId, TableRowBinding } from '../lib/typst/model/types'

export interface TableRepeat {
   /** The binding that repeats, or null. */
   repeating:     TableRowBinding | null
   repeatRow:     (row: number, array: DataPath) => void
   stopRepeating: () => void
}

export function useTableRepeat(tableId: NodeId): TableRepeat {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { showToast } = useToast()
   const table = tableAt(editing.document, tableId)
   const repeating = table?.rowBindings?.find(binding => binding.repeat !== undefined) ?? null

   function repeatRow(row: number, array: DataPath): void {
      if (table === null) return
      if (repeating !== null && repeating.row !== row) {
         showToast(t.typstRepeatOnlyOne, { type: 'warning' })
         return
      }
      const current = rowBindingAt(table.rowBindings, row)
      const binding: TableRowBinding = current === null || current.row !== row ? { row, repeat: array } : { ...current, repeat: array }
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => setRowBinding(document, tableId, binding), { coalesce: false })
   }

   function stopRepeating(): void {
      if (table === null || repeating === null) return
      const remaining = (table.rowBindings ?? []).filter(binding => binding !== repeating)
      const removed = outOfScopeChipCount(table, remaining, enclosingArray(editing.document, tableId))
      const rowNumber = String(displayedRowNumber(repeating.row))
      // A range that also carries rules stays, static; one that only repeated goes.
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         if (repeating.rules === undefined) return clearRowBinding(document, tableId, repeating.row)
         const { repeat: _stopped, ...kept } = repeating
         return setRowBinding(document, tableId, kept)
      }, { coalesce: false })
      showToast(removed === 0
         ? t.typstRepeatStoppedClean.replace('{row}', rowNumber)
         : t.typstRepeatStopped.replace('{row}', rowNumber).replace('{count}', String(removed)), { type: 'success' })
   }

   return { repeating, repeatRow, stopRepeating }
}
