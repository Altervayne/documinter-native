/*
 * Choosing the array a Repeat prints an item of, from its hairline's menu or the Block panel: an Array field of the
 * document, or a new one (New Array field..., an array of items with a name each, seeded in every sample). Either is
 * one undo step. Once chosen, the template's first block is selected in the first copy that prints, and typing starts
 * at its end in that copy when its text is typed on the page; other text gets the Block panel's Content field focused.
 * With no copy printing the Repeat stays selected, its hairline saying why.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstShell } from '../contexts/typstShell'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import { findNode } from '../lib/typst/model/nodeIndex'
import { withNewItemsArray } from '../lib/typst/model/pressFieldSeeding'
import { pressOf } from '../lib/typst/model/pressLayer'
import { printedItems } from '../lib/typst/model/ruleEvaluation'
import { setRepeatArray } from '../lib/typst/model/repeatOperations'
import { isSlotEligible } from '../lib/typst/model/slotSetting'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { activeSampleOf, sampleRoot } from '../lib/typst/press/sampleValues'
import { canvasModeOf } from '../lib/typst/templateMode'
import { endFieldOf } from '../lib/typst/typableFields'

// -- Type Imports --
import type { DataPath, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

export interface TypstRepeatArray {
   /** Sets a Repeat's array, one undo step. */
   choose:    (repeatId: NodeId, array: DataPath) => void
   /** Adds a new Array field and sets the Repeat's array to it, one undo step. */
   chooseNew: (repeatId: NodeId) => void
}

export function useTypstRepeatArray(): TypstRepeatArray {
   // Read when an array is chosen, not before: a surface may run the commands without them.
   const lang = useLang()
   const editing = useTypstEditing()
   const shell = useTypstShell()

   /** The template's first block selected in the first copy printing in `document`, typed in or its text field
    *  focused. */
   function selectTemplateStart(document: TypstDocument, repeatId: NodeId): void {
      const repeat = findNode(document, repeatId)?.node
      const first = repeat?.kind === 'repeat' ? repeat.body[0] : undefined
      const sample = activeSampleOf(document.press)
      const root = sample === null ? null : sampleRoot(sample.json)
      if (repeat?.kind !== 'repeat' || repeat.array === undefined || first === undefined || root === null) return
      const firstPrinted = printedItems(pressOf(document).fields, { array: repeat.array, ...(repeat.itemRules === undefined ? {} : { itemRules: repeat.itemRules }) }, root)[0]
      if (firstPrinted?.trail === undefined) return
      editing.select(first.id, undefined, firstPrinted.trail)
      const typed = endFieldOf(document, first.id, canvasModeOf(editing.templateMode))
      if (typed !== null) {
         editing.startEditing({ nodeId: first.id, field: typed, copy: firstPrinted.trail }, document)
         return
      }
      if (!isSlotEligible(first)) return
      editing.focusContent(first.id)
      shell?.revealPanel('block')
   }

   function commitChoice(repeatId: NodeId, operation: (document: TypstDocument) => OperationResult): void {
      const planned = operation(editing.document)
      if (planned.document === editing.document) return
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, operation, { coalesce: false })
      if (touched.length > 0) selectTemplateStart(planned.document, repeatId)
   }

   function choose(repeatId: NodeId, array: DataPath): void {
      commitChoice(repeatId, document => setRepeatArray(document, repeatId, array))
   }

   function chooseNew(repeatId: NodeId): void {
      const options = { today: todayIso(), firstSample: { id: crypto.randomUUID(), name: lang.t.typstDataDefaultSample }, language: lang.lang }
      commitChoice(repeatId, document => withNewItemsArray(document, options, (next, array) => setRepeatArray(next, repeatId, array)))
   }

   return { choose, chooseNew }
}
