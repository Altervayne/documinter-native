/*
 * Making a table body row repeat for each item of an array, and stopping it, on whichever table the caller names
 * (the row gutter's menu and an array dropped on a row both come here). Stopping, or switching to another array,
 * removes the item chips the rows can no longer read in the same undo step (the operation's `pruned`), and a toast
 * says how many went. A table repeats one row range: asking for a second says so instead. New Array field... makes
 * the array and repeats the row over it in one step.
 *
 * A repeating range can nest a tree: Nest prints each item's children below it from the same rows, Stop nesting makes
 * it flat again with every chip kept, and the tree's indent, numbering and keeps are set here too. A step that ends a
 * tree (stopping the repeat, switching its array) says so in its toast, and one that ends a range's items filter says
 * so too. The Nest and Stop nesting toasts carry an Undo button for that step (`TypstEditing.offerUndo`), and so does
 * the toast of a numbering level removed.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast, type ToastAction } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import {
   clearRowBinding, nestTableItems, setRowBinding, setTreeIndent, setTreeKeeps, setTreeNumbering, stopNesting, tableAt, treeRangeOf,
} from '../lib/typst/model/bindingOperations'
import { withChosenArray } from '../lib/typst/model/pressFieldSeeding'
import { rowBindingAt } from '../lib/typst/model/pressScope'
import { repeatedRangeOf } from '../lib/typst/model/tableLines'
import { withoutRepeat } from '../lib/typst/model/treeBinding'
import { withLevelRemoved } from '../lib/typst/model/treeNumbering'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { displayedRowNumber } from '../lib/typst/press/dataLabels'
import { withPrunedBindings } from '../lib/typst/press/fieldMoveText'
import { treeFactsOf } from '../lib/typst/press/treeFacts'

// -- Type Imports --
import type { T } from '../lib/i18n'
import type { DataPath, Length, NodeId, OperationResult, TableRowBinding, TreeKeeps, TreeNumbering, TypstDocument } from '../lib/typst/model/types'

export interface TableRepeat {
   /** Repeats the range holding `row` (the row alone when no range holds it) over `array`, one undo step; null makes
    *  a new Array field for it in that step. */
   repeatRow:        (tableId: NodeId, row: number, array: DataPath | null) => void
   /** Stops the table's repeating range, one undo step. */
   stopRepeating:    (tableId: NodeId) => void
   /** Nests the items of the range holding `row` under the recursive field at `path` ('lines[].sub_lines'), `column`
    *  being the indented column (the cell the menu was opened on), one undo step. */
   nestItems:        (tableId: NodeId, row: number, path: DataPath, column?: number) => void
   /** Makes the table's tree flat again, every chip kept, one undo step. */
   stopNesting:      (tableId: NodeId) => void
   /** How far each level of the table's tree is indented; null for the default. */
   setTreeIndent:    (tableId: NodeId, indent: Length | null) => void
   /** Sets how the tree numbers its levels. Typed text (`edit` 'typing') coalesces into one undo step; buttons do not. */
   setTreeNumbering: (tableId: NodeId, numbering: TreeNumbering, edit?: 'typing') => void
   /** Removes the numbering level at `level` (0 for the first, which stays), one undo step, with a toast offering Undo. */
   removeNumberingLevel: (tableId: NodeId, level: number) => void
   /** Changes the keys given of the tree's keeps, one undo step. */
   setTreeKeeps:     (tableId: NodeId, keeps: TreeKeeps) => void
}

/** A toast's message with the sentence saying an items filter went with the range, when the step ended one. */
function withClearedFilter(message: string | null, clearedFilters: number | undefined, t: T): string | null {
   if (clearedFilters === undefined || clearedFilters === 0) return message
   return message === null ? t.typstRepeatFilterCleared : `${message} ${t.typstRepeatFilterCleared}`
}

/** A toast's message with the sentence saying a tree stopped nesting after it, when the step ended one. */
function withStoppedNesting(message: string | null, stoppedNesting: number | undefined, t: T): string | null {
   if (stoppedNesting === undefined || stoppedNesting === 0) return message
   return message === null ? t.typstTreeAlsoStopped : `${message} ${t.typstTreeAlsoStopped}`
}

export function useTableRepeat(): TableRepeat {
   // Read when a toast is due, not before: a surface may run the commands without them.
   const lang = useLang()
   const editing = useTypstEditing()
   const toast = useToast()

   /** Runs one commit and shows its toast with an Undo button for that step (none where the surface offers no undo). */
   function offerUndo(edit: () => void, show: (action: ToastAction | undefined) => string): void {
      if (editing.offerUndo === undefined) {
         edit()
         show(undefined)
         return
      }
      editing.offerUndo(lang.t.undo, edit, show)
   }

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
      const message = withClearedFilter(
         withStoppedNesting(withPrunedBindings(switched, planned.prunedBindings, lang.t), planned.stoppedNesting, lang.t), planned.clearedFilters, lang.t)
      if (message !== null && array !== null) toast.showToast(message, { type: 'success' })
   }

   function stopRepeating(tableId: NodeId): void {
      const table = tableAt(editing.document, tableId)
      const repeating = table === null ? null : repeatedRangeOf(table)
      if (table === null || repeating === null) return
      const rowNumber = String(displayedRowNumber(repeating.row))
      // A range that also carries rules stays, static; one that only repeated goes. A tree goes with the repeat.
      const stop = (document: TypstDocument): OperationResult => {
         if (repeating.rules === undefined) return clearRowBinding(document, tableId, repeating.row)
         return setRowBinding(document, tableId, withoutRepeat(repeating))
      }
      const planned = stop(editing.document)
      const removed = planned.pruned ?? 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, stop, { coalesce: false })
      const stopped = removed === 0
         ? lang.t.typstRepeatStoppedClean.replace('{row}', rowNumber)
         : lang.t.typstRepeatStopped.replace('{row}', rowNumber).replace('{count}', String(removed))
      const message = withClearedFilter(
         withStoppedNesting(withPrunedBindings(stopped, planned.prunedBindings, lang.t), planned.stoppedNesting, lang.t), planned.clearedFilters, lang.t)
      toast.showToast(message ?? stopped, { type: 'success' })
   }

   function nestItems(tableId: NodeId, row: number, path: DataPath, column?: number): void {
      const table = tableAt(editing.document, tableId)
      if (table === null) return
      const repeating = repeatedRangeOf(table)
      const current = rowBindingAt(table.rowBindings, row)
      if (repeating !== null && repeating !== current) {
         toast.showToast(lang.t.typstRepeatOnlyOne, { type: 'warning' })
         return
      }
      const nest = (document: TypstDocument): OperationResult => nestTableItems(document, tableId, row, path, column)
      const planned = nest(editing.document)
      if (planned.document === editing.document) return
      // The counts are the new tree's in the sample shown: the rows that print and the levels the data goes down.
      const facts = treeFactsOf(planned.document, tableId)
      const nested = facts === null
         ? lang.t.typstTreeNestedNoSample
         : lang.t.typstTreeNestedToast.replace('{printed}', String(facts.printed)).replace('{levels}', String(facts.levels))
      const pruned = planned.pruned ?? 0
      const said = pruned === 0 ? nested : `${nested} ${lang.t.typstTreeChipsRemoved.replace('{count}', String(pruned))}`
      const message = withPrunedBindings(said, planned.prunedBindings, lang.t) ?? said
      offerUndo(() => editing.commit(TYPST_STRUCTURE_UNDO_KIND, nest, { coalesce: false }), action => toast.showToast(message, { type: 'success', action }))
   }

   function stopTree(tableId: NodeId): void {
      const table = tableAt(editing.document, tableId)
      const tree = table === null ? null : treeRangeOf(table)
      if (tree === null) return
      // Read before the step: once the table is flat, the sub-items are no longer its tree.
      const facts = treeFactsOf(editing.document, tableId)
      const stopped = facts === null
         ? lang.t.typstTreeStoppedToastNone
         : lang.t.typstTreeStoppedToast.replace('{count}', String(facts.subItems))
      offerUndo(
         () => editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => stopNesting(document, tableId), { coalesce: false }),
         action => toast.showToast(stopped, { type: 'success', action }),
      )
   }

   function changeIndent(tableId: NodeId, indent: Length | null): void {
      editing.commit(typstPropertyUndoKind(tableId, 'treeIndent'), document => setTreeIndent(document, tableId, indent))
   }

   function changeNumbering(tableId: NodeId, numbering: TreeNumbering, edit?: 'typing'): void {
      const operation = (document: TypstDocument): OperationResult => setTreeNumbering(document, tableId, numbering)
      if (edit === 'typing') editing.commit(typstPropertyUndoKind(tableId, 'treeNumberingText'), operation)
      else editing.commit(typstPropertyUndoKind(tableId, 'treeNumbering'), operation, { coalesce: false })
   }

   function removeLevel(tableId: NodeId, level: number): void {
      const table = tableAt(editing.document, tableId)
      const numbering = table === null ? undefined : treeRangeOf(table)?.numbering
      if (typeof numbering !== 'object') return
      const rules = withLevelRemoved(numbering, level)
      if (rules === numbering) return
      offerUndo(
         () => editing.commit(typstPropertyUndoKind(tableId, 'treeNumbering'), document => setTreeNumbering(document, tableId, rules), { coalesce: false }),
         action => toast.showToast(lang.t.typstTreeNumRemoved.replace('{level}', String(level + 1)), { type: 'success', action }),
      )
   }

   function changeKeeps(tableId: NodeId, keeps: TreeKeeps): void {
      editing.commit(typstPropertyUndoKind(tableId, 'treeKeeps'), document => setTreeKeeps(document, tableId, keeps), { coalesce: false })
   }

   return {
      repeatRow,
      stopRepeating,
      nestItems,
      stopNesting:      stopTree,
      setTreeIndent:    changeIndent,
      setTreeNumbering: changeNumbering,
      removeNumberingLevel: removeLevel,
      setTreeKeeps:     changeKeeps,
   }
}
