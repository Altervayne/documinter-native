/*
 * Making a table body row repeat for each item of an array, and stopping it, on whichever table the caller names
 * (the row gutter's menu and an array dropped on a row both come here). Stopping, or switching to another array,
 * removes the item chips the rows can no longer read in the same undo step (the operation's `pruned`), and a toast
 * says how many went. A table repeats one row range: asking for a second says so instead.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { clearRowBinding, setRowBinding, tableAt } from '../lib/typst/model/bindingOperations'
import { rowBindingAt } from '../lib/typst/model/pressScope'
import { repeatedRangeOf } from '../lib/typst/model/tableLines'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { displayedRowNumber } from '../lib/typst/press/dataLabels'

// -- Type Imports --
import type { DataPath, NodeId, OperationResult, TableRowBinding, TypstDocument } from '../lib/typst/model/types'

export interface TableRepeat {
   /** Repeats the range holding `row` (the row alone when no range holds it) over `array`, one undo step. */
   repeatRow:     (tableId: NodeId, row: number, array: DataPath) => void
   /** Stops the table's repeating range, one undo step. */
   stopRepeating: (tableId: NodeId) => void
}

export function useTableRepeat(): TableRepeat {
   // Read when a toast is due, not before: a surface may run the commands without them.
   const lang = useLang()
   const editing = useTypstEditing()
   const toast = useToast()

   function repeatRow(tableId: NodeId, row: number, array: DataPath): void {
      const table = tableAt(editing.document, tableId)
      if (table === null) return
      const repeating = repeatedRangeOf(table)
      const current = rowBindingAt(table.rowBindings, row)
      if (repeating !== null && repeating !== current) {
         toast.showToast(lang.t.typstRepeatOnlyOne, { type: 'warning' })
         return
      }
      const binding: TableRowBinding = current === null ? { row, repeat: array } : { ...current, repeat: array }
      const pruned = setRowBinding(editing.document, tableId, binding).pruned ?? 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => setRowBinding(document, tableId, binding), { coalesce: false })
      if (pruned > 0) {
         toast.showToast(lang.t.typstRepeatSwitched
            .replace('{row}', String(displayedRowNumber(binding.row)))
            .replace('{array}', () => array)
            .replace('{count}', String(pruned)), { type: 'success' })
      }
   }

   function stopRepeating(tableId: NodeId): void {
      const table = tableAt(editing.document, tableId)
      const repeating = table === null ? null : repeatedRangeOf(table)
      if (table === null || repeating === null) return
      const rowNumber = String(displayedRowNumber(repeating.row))
      // A range that also carries rules stays, static; one that only repeated goes.
      const stop = (document: TypstDocument): OperationResult => {
         if (repeating.rules === undefined) return clearRowBinding(document, tableId, repeating.row)
         const { repeat: _stopped, ...kept } = repeating
         return setRowBinding(document, tableId, kept)
      }
      const removed = stop(editing.document).pruned ?? 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, stop, { coalesce: false })
      toast.showToast(removed === 0
         ? lang.t.typstRepeatStoppedClean.replace('{row}', rowNumber)
         : lang.t.typstRepeatStopped.replace('{row}', rowNumber).replace('{count}', String(removed)), { type: 'success' })
   }

   return { repeatRow, stopRepeating }
}
