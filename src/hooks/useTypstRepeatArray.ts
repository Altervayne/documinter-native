/*
 * Choosing the array a Repeat prints an item of, from its hairline's menu or the Block panel: an Array field of the
 * document, or a new one (New Array field..., an array of items with a name each, seeded in every sample). Either is
 * one undo step. Once chosen, the template's first block is selected in the first copy that prints and, for a text
 * block, the Block panel's Content field takes the focus: typing on the page waits for Phase 5. With no copy printing
 * the Repeat stays selected, its hairline saying why.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstShell } from '../contexts/typstShell'

// -- Lib Imports --
import { todayIso } from '../lib/today'
import { findNode } from '../lib/typst/model/nodeIndex'
import { addSeededField, uniqueFieldKey } from '../lib/typst/model/pressFieldSeeding'
import { pressOf } from '../lib/typst/model/pressLayer'
import { printedItems } from '../lib/typst/model/ruleEvaluation'
import { setRepeatArray } from '../lib/typst/model/repeatOperations'
import { isSlotEligible } from '../lib/typst/model/slotSetting'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { activeSampleOf, sampleRoot } from '../lib/typst/press/sampleValues'

// -- Type Imports --
import type { DataField, DataPath, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

export interface TypstRepeatArray {
   /** Sets a Repeat's array, one undo step. */
   choose:    (repeatId: NodeId, array: DataPath) => void
   /** Adds a new Array field and sets the Repeat's array to it, one undo step. */
   chooseNew: (repeatId: NodeId) => void
}

// The key a new Array field starts from, and the String field each of its items gets.
const NEW_ARRAY_KEY = 'items'
const NEW_ITEM_FIELD: DataField = { key: 'name', type: 'string' }

export function useTypstRepeatArray(): TypstRepeatArray {
   // Read when an array is chosen, not before: a surface may run the commands without them.
   const lang = useLang()
   const editing = useTypstEditing()
   const shell = useTypstShell()

   /** The template's first block selected in the first copy printing in `document`, its text field focused. */
   function selectTemplateStart(document: TypstDocument, repeatId: NodeId): void {
      const repeat = findNode(document, repeatId)?.node
      const first = repeat?.kind === 'repeat' ? repeat.body[0] : undefined
      const sample = activeSampleOf(document.press)
      const root = sample === null ? null : sampleRoot(sample.json)
      if (repeat?.kind !== 'repeat' || repeat.array === undefined || first === undefined || root === null) return
      const firstPrinted = printedItems(pressOf(document).fields, { array: repeat.array, ...(repeat.itemRules === undefined ? {} : { itemRules: repeat.itemRules }) }, root)[0]
      if (firstPrinted?.trail === undefined) return
      editing.select(first.id, undefined, firstPrinted.trail)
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
      const key = uniqueFieldKey(pressOf(editing.document).fields, NEW_ARRAY_KEY)
      const options = { today: todayIso(), firstSample: { id: crypto.randomUUID(), name: lang.t.typstDataDefaultSample }, language: lang.lang }
      commitChoice(repeatId, document => {
         const fields = pressOf(document).fields
         const array = addSeededField(document, null, fields.length, { key, type: 'array', itemType: 'object', fields: [] }, options)
         if (array.document === document) return array
         const named = addSeededField(array.document, key, 0, NEW_ITEM_FIELD, options)
         const chosen = setRepeatArray(named.document, repeatId, key)
         return chosen.document === named.document ? { document, touched: [] } : { document: chosen.document, touched: [repeatId] }
      })
   }

   return { choose, chooseNew }
}
