/*
 * The repeat edits every surface runs (the node menu, the Block panel's Data and Columns sections): wrapping a node
 * in a Repeat, repeating a grid's row, changing the array, stopping, and copies per line. Each is one undo step, and
 * New Array field... makes the field and uses it in that same step. Item chips an edit leaves with nothing to read go
 * in that step too, and a toast counts them. A wrap selects the new Repeat; stopping one selects the first block it
 * put back.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Hook Imports --
import { useTypstRepeatArray } from './useTypstRepeatArray'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import { findNode } from '../lib/typst/model/nodeIndex'
import { withChosenArray, type FieldSeedOptions } from '../lib/typst/model/pressFieldSeeding'
import { repeatGridRow, setCopiesPerLine, setRepeatArray, stopRepeating, wrapInRepeat } from '../lib/typst/model/repeatOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { withPrunedBindings } from '../lib/typst/press/fieldMoveText'

// -- Type Imports --
import type { RepeatMenuCommands } from '../lib/typst/repeatMenuEntries'
import type { DataPath, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const STRUCTURAL = { coalesce: false }

// ########
// # HOOK #
// ########

export function useTypstRepeatCommands(): RepeatMenuCommands {
   // Read when a command needs words or a toast, not before: a surface may run the commands without them.
   const lang = useLang()
   const toast = useToast()
   const editing = useTypstEditing()
   const repeatArray = useTypstRepeatArray()

   /** Built once per command, so the operation mints the same first sample each time it runs. */
   const seedOptions = (): FieldSeedOptions => ({ today: todayIso(), firstSample: { id: crypto.randomUUID(), name: lang.t.typstDataDefaultSample }, language: lang.lang })

   /** Commits a structural operation, then shows what `said` makes of its result (how many item chips it removed);
    *  returns the ids it touched. */
   function commitCounted(operation: (document: TypstDocument) => OperationResult, said: (planned: OperationResult) => string | null): readonly NodeId[] {
      const planned = operation(editing.document)
      if (planned.document === editing.document) return []
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, STRUCTURAL)
      const message = touched.length === 0 ? null : said(planned)
      if (message !== null) toast.showToast(message, { type: 'success' })
      return touched
   }

   function wrap(nodeId: NodeId, array: DataPath | null): void {
      const repeatId = crypto.randomUUID()
      const options = seedOptions()
      const touched = commitCounted(document => withChosenArray(document, array, options, (next, chosen) => wrapInRepeat(next, nodeId, repeatId, chosen)), () => null)
      if (touched.length > 0) editing.select(repeatId)
   }

   function repeatRow(gridId: NodeId, array: DataPath | null): void {
      const options = seedOptions()
      commitCounted(document => withChosenArray(document, array, options, (next, chosen) => repeatGridRow(next, gridId, chosen)), () => null)
   }

   function changeArray(nodeId: NodeId, array: DataPath | null): void {
      const node = findNode(editing.document, nodeId)?.node
      // A Repeat choosing its first array starts typing in its first copy.
      if (node?.kind === 'repeat' && node.array === undefined) {
         if (array === null) repeatArray.chooseNew(nodeId)
         else repeatArray.choose(nodeId, array)
         return
      }
      const options = seedOptions()
      commitCounted(
         document => withChosenArray(document, array, options, (next, chosen) => setRepeatArray(next, nodeId, chosen)),
         planned => {
            const after = findNode(planned.document, nodeId)?.node
            const chosen = after?.kind === 'repeat' ? after.array : after?.kind === 'grid' ? after.repeat?.array : undefined
            const pruned = planned.pruned ?? 0
            if (chosen === undefined) return null
            return withPrunedBindings(pruned === 0 ? null : lang.t.typstRepeatArraySwitched.replace('{array}', () => chosen).replace('{count}', String(pruned)), planned.prunedBindings, lang.t)
         },
      )
   }

   function stop(nodeId: NodeId): void {
      const isRow = findNode(editing.document, nodeId)?.node.kind === 'grid'
      const { t } = lang
      const touched = commitCounted(document => stopRepeating(document, nodeId), planned => {
         const pruned = planned.pruned ?? 0
         const stopped = isRow
            ? (pruned === 0 ? t.typstRowStoppedClean : t.typstRowStopped.replace('{count}', String(pruned)))
            : (pruned === 0 ? t.typstRepeatStoppedBlocksClean : t.typstRepeatStoppedBlocks.replace('{count}', String(pruned)))
         return withPrunedBindings(stopped, planned.prunedBindings, t)
      })
      if (!isRow && touched.length > 0) editing.select(touched[1] ?? null)
   }

   function copiesPerLine(repeatId: NodeId, count: number): void {
      editing.commit(typstPropertyUndoKind(repeatId, 'columns'), document => setCopiesPerLine(document, repeatId, count), STRUCTURAL)
   }

   return { wrapInRepeat: wrap, repeatGridRow: repeatRow, setRepeatArray: changeArray, stopRepeating: stop, setCopiesPerLine: copiesPerLine }
}
