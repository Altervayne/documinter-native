/*
 * The Sample data window's outline edits: add an item below or under another, indent, outdent, move among siblings,
 * delete. Each is TR6's one rewrite of the sample's text (`press/sampleTree.ts`), committed as one structural undo step
 * that never merges with its neighbours. The edit is planned on the document shown, to tell the caller where the item
 * lands and how many items it touched, and run again on the freshest document inside the commit. Deleting offers an
 * Undo on its toast (`TypstEditing.offerUndo`) for that step alone.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import { newItemValue } from '../lib/typst/model/pressFieldSeeding'
import { replaceSampleJson } from '../lib/typst/model/pressSampleOperations'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { addTreeItem, addTreeSubItem, indentTreeItem, moveTreeItem, outdentTreeItem, removeTreeItem } from '../lib/typst/press/sampleTree'

// -- Type Imports --
import type { DataField, OperationResult, SampleId, TypstDocument } from '../lib/typst/model/types'
import type { SampleTreeAt, SampleTreeEdit } from '../lib/typst/press/sampleTree'

/** An edit of one tree: computed from the sample's current text, null when it is refused. */
type TreeEdit = (json: string) => SampleTreeEdit | null

export interface SampleTreeEdits {
   /** Adds an item below the one at `after` (null: at the end of the tree's own items); null when refused. */
   addBelow: (tree: SampleTreeAt, itemFields: readonly DataField[], after: readonly number[] | null) => SampleTreeEdit | null
   addSub:   (tree: SampleTreeAt, itemFields: readonly DataField[], parent: readonly number[]) => SampleTreeEdit | null
   indent:   (tree: SampleTreeAt, trail: readonly number[]) => SampleTreeEdit | null
   outdent:  (tree: SampleTreeAt, trail: readonly number[]) => SampleTreeEdit | null
   /** Moves the item to `index` among its siblings. */
   move:     (tree: SampleTreeAt, trail: readonly number[], index: number) => SampleTreeEdit | null
   /** Removes the item with its sub-items; `name` is how its toast names it. Returns what went, null when refused. */
   remove:   (tree: SampleTreeAt, trail: readonly number[], name: string) => SampleTreeEdit | null
}

export function useSampleTreeEdits(sampleId: SampleId): SampleTreeEdits {
   const { t } = useLang()
   const editing = useTypstEditing()
   const toast = useToast()

   function textOf(document: TypstDocument): string | undefined {
      return document.press?.samples.find(sample => sample.id === sampleId)?.json
   }

   /** Plans the edit on the document shown; when it is allowed, commits it as one step and returns the plan. */
   function planned(edit: TreeEdit): SampleTreeEdit | null {
      const json = textOf(editing.document)
      return json === undefined ? null : edit(json)
   }

   function commit(edit: TreeEdit): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, (current: TypstDocument): OperationResult => {
         const json = textOf(current)
         const next = json === undefined ? null : edit(json)
         return next === null ? { document: current, touched: [] } : replaceSampleJson(current, sampleId, next.json)
      }, { coalesce: false })
   }

   function run(edit: TreeEdit): SampleTreeEdit | null {
      const plan = planned(edit)
      if (plan !== null) commit(edit)
      return plan
   }

   return {
      addBelow: (tree, itemFields, after) => run(json => addTreeItem(json, tree, after, newItemValue(itemFields, todayIso()))),
      addSub:   (tree, itemFields, parent) => run(json => addTreeSubItem(json, tree, parent, newItemValue(itemFields, todayIso()))),
      indent:   (tree, trail) => run(json => indentTreeItem(json, tree, trail)),
      outdent:  (tree, trail) => run(json => outdentTreeItem(json, tree, trail)),
      move:     (tree, trail, index) => run(json => moveTreeItem(json, tree, trail, index)),
      remove: (tree, trail, name) => {
         const edit: TreeEdit = json => removeTreeItem(json, tree, trail)
         const plan = planned(edit)
         if (plan === null) return null
         const subItems = plan.count - 1
         const message = subItems === 0
            ? t.typstTreeDeletedOneToast.replace('{name}', () => name)
            : t.typstTreeDeletedToast.replace('{name}', () => name).replace('{count}', String(subItems))
         if (editing.offerUndo === undefined) {
            commit(edit)
            toast.showToast(message, { type: 'success' })
         } else {
            editing.offerUndo(t.undo, () => commit(edit), action => toast.showToast(message, { type: 'success', action }))
         }
         return plan
      },
   }
}
