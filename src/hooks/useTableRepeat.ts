/*
 * Making a table body row repeat for each item of an array, and stopping it, on whichever table the caller names
 * (the row gutter's menu and an array dropped on a row both come here). Stopping, or switching to another array,
 * removes the item chips the rows can no longer read in the same undo step (the operation's `pruned`), and a toast
 * says how many went. A table repeats one row range: asking for a second says so instead. New Array field... makes
 * the array and repeats the row over it in one step.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import { clearRowBinding, setRowBinding, tableAt } from '../lib/typst/model/bindingOperations'
import { withChosenArray } from '../lib/typst/model/pressFieldSeeding'
import { rowBindingAt } from '../lib/typst/model/pressScope'
import { repeatedRangeOf } from '../lib/typst/model/tableLines'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { displayedRowNumber } from '../lib/typst/press/dataLabels'
import { withPrunedBindings } from '../lib/typst/press/fieldMoveText'

// -- Type Imports --
import type { DataPath, NodeId, OperationResult, TableRowBinding, TypstDocument } from '../lib/typst/model/types'

export interface TableRepeat {
   /** Repeats the range holding `row` (the row alone when no range holds it) over `array`, one undo step; null makes
    *  a new Array field for it in that step. */
   repeatRow:     (tableId: NodeId, row: number, array: DataPath | null) => void
   /** Stops the table's repeating range, one undo step. */
   stopRepeating: (tableId: NodeId) => void
}

export function useTableRepeat(): TableRepeat {
   // Read when a toast is due, not before: a surface may run the commands without them.
   const lang = useLang()
   const editing = useTypstEditing()
   const toast = useToast()

   function repeatRow(tableId: NodeId, row: number, array: DataPath | null): void {
      const table = tableAt(editing.document, tableId)
      if (table === null) return
      const repeating = repeatedRangeOf(table)
      const current = rowBindingAt(table.rowBindings, row)
      if (repeating !== null && repeating !== current) {
         toast.showToast(lang.t.typstRepeatOnlyOne, { type: 'warning' })
         return
      }
      const bindingOver = (chosen: DataPath): TableRowBinding => (current === null ? { row, repeat: chosen } : { ...current, repeat: chosen })
      const options = { today: todayIso(), firstSample: { id: crypto.randomUUID(), name: lang.t.typstDataDefaultSample }, language: lang.lang }
      const repeat = (document: TypstDocument): OperationResult => withChosenArray(document, array, options, (next, chosen) => setRowBinding(next, tableId, bindingOver(chosen)))
      const planned = repeat(editing.document)
      const pruned = planned.pruned ?? 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, repeat, { coalesce: false })
      const switched = pruned > 0 && array !== null
         ? lang.t.typstRepeatSwitched.replace('{row}', String(displayedRowNumber(row))).replace('{array}', () => array).replace('{count}', String(pruned))
         : null
      const message = withPrunedBindings(switched, planned.prunedBindings, lang.t)
      if (message !== null && array !== null) toast.showToast(message, { type: 'success' })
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
      const planned = stop(editing.document)
      const removed = planned.pruned ?? 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, stop, { coalesce: false })
      const stopped = removed === 0
         ? lang.t.typstRepeatStoppedClean.replace('{row}', rowNumber)
         : lang.t.typstRepeatStopped.replace('{row}', rowNumber).replace('{count}', String(removed))
      toast.showToast(withPrunedBindings(stopped, planned.prunedBindings, lang.t) ?? stopped, { type: 'success' })
   }

   return { repeatRow, stopRepeating }
}
