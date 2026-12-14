/*
 * Enter, Backspace or Delete at a field's edge, and Tab in a list item, while text is typed on the page
 * (textStructure.ts, listIndent.ts). Tab takes a list item one level in and Shift+Tab one level out, the caret kept
 * at its offset in the item; an item that cannot go leaves the key to the field crossing. A split, a join or an indent is one
 * undo step of its own, never merged with the typing around it; the caret goes to the start of the new
 * field or to the seam, drawn once the shown compile places it, and the caret state is marked structural so no echo
 * of the field it left stands. A neighbour holding no typed text is selected by the first press and deleted by the
 * second, the caret then back where it was. A block a join may not take (rules, a data binding, a quote's source) is
 * selected and left to its own keys. A held key never joins, selects or deletes.
 */

// -- React Imports --
import { useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'

// -- Hook Imports --
import { nodeOperationsOf } from './useTypstNodeOperations'
import { historyCaretOf, liveFieldOf, resolvedCaretState, type EditedField, type TextCaretState, type TextCaretStore } from './useTypstTextEditing'

// -- Utils Imports --
import { tabStepOf } from '../lib/typst/caretNavigation'
import { canDelete } from '../lib/typst/editPermissions'
import { canIndentItem, indentItem } from '../lib/typst/model/listIndent'
import { linkText } from '../lib/typst/model/textEdits'
import { joinWithNext, joinWithPrevious, splitTextField, type FieldAt, type JoinOutcome, type StructureEdit, type TextSpot } from '../lib/typst/model/textStructure'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import { canvasModeOf } from '../lib/typst/templateMode'
import { urlEndingAt } from '../lib/typst/typingInput'

// -- Type Imports --
import type { CaretSelection } from '../lib/typst/caretNavigation'
import type { TypstDocument } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

type Editing = ReturnType<typeof useTypstEditing>

interface TextStructureOptions {
   store:    TextCaretStore
   /** The field typed in, null while none is. */
   field:    EditedField | null
   inputRef: RefObject<HTMLElement | null>
}

/** A neighbour a Backspace or a Delete selected, and the field and edge the caret goes back to once it is deleted. */
interface PrimedNeighbour {
   nodeId: string
   from:   TypstTextEditing
   atEnd:  boolean
   page:   number
}

// ###########
// # HELPERS #
// ###########

function collapsedAt(offset: number): CaretSelection {
   return { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }
}

/** Backspace or Delete, Ctrl allowed (by word): Shift+Delete cuts. */
function isEdgeDeleteKey(event: KeyboardEvent<HTMLElement>): boolean {
   return (event.key === 'Backspace' || event.key === 'Delete') && !event.altKey && !event.metaKey && !event.shiftKey
}

/** Starts typing where a structural edit put the caret, in the document the edit made, or in the shown one when the
 *  caret only stepped to another field. The caret stays in the copy it was in, and in the print of a repeated row's
 *  cell when it stays in that cell. */
function land(editing: Editing, store: TextCaretStore, state: TextCaretState, from: TypstTextEditing, caret: TextSpot, document?: TypstDocument): void {
   const isSameField = caret.nodeId === from.nodeId && JSON.stringify(caret.field) === JSON.stringify(from.field)
   const target: TypstTextEditing = { nodeId: caret.nodeId, field: caret.field, copy: from.copy, ...(isSameField && from.print !== undefined ? { print: from.print } : {}) }
   editing.startEditing(target, document)
   store.set({ target, selection: collapsedAt(caret.offset), page: state.page, serial: state.serial + 1, isStructural: true })
}

/** A mint of fresh ids that gives the same ids, in call order, each time an operation runs again. */
function repeatableIds(): () => () => string {
   const ids: string[] = []
   return () => {
      let next = 0
      return () => (ids[next++] ??= crypto.randomUUID())
   }
}

// ##############
// # PUBLIC API #
// ##############

/** Enter at the caret of `field`: the selection goes, then the field splits, or takes a line break where Enter breaks
 *  the line (`isLineBreak` anywhere). A URL just before a collapsed caret takes its link in the same step. */
export function splitAtCaret(editing: Editing, store: TextCaretStore, field: EditedField, isLineBreak: boolean): void {
   const live = liveFieldOf(field, store.get())
   const state = resolvedCaretState(live, store.get())
   const { anchor, caret } = state.selection
   const { nodeId, field: ref } = live.target
   const range = { nodeId, field: ref, start: Math.min(anchor, caret.offset), end: Math.max(anchor, caret.offset) }
   const url = range.start === range.end && !isLineBreak ? urlEndingAt(live.modelText, range.start) : null
   const ids = { node: crypto.randomUUID(), list: crypto.randomUUID(), item: crypto.randomUUID() }
   const outcome: { edit: StructureEdit | null } = { edit: null }
   const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
      const linked = url === null ? document : linkText(document, nodeId, ref, url.range.start, url.range.end, url.href).document
      outcome.edit = splitTextField(linked, range, ids, isLineBreak)
      return outcome.edit?.result ?? { document, touched: [] }
   }, { coalesce: false, caret: historyCaretOf(live, store.get()) })
   if (touched.length > 0 && outcome.edit !== null) land(editing, store, state, live.target, outcome.edit.caret, outcome.edit.result.document)
}

/** The structure keys, for the text keys' first pass while text is typed and while a neighbour they selected is
 *  selected; true when one took the key. */
export function useTypstTextStructureKeys({ store, field, inputRef }: TextStructureOptions): (event: KeyboardEvent<HTMLElement>) => boolean {
   const editing = useTypstEditing()
   const lang = useLang()
   const toast = useToast()
   const [primed, setPrimed] = useState<PrimedNeighbour | null>(null)
   // The neighbour is primed only while it stays selected, with nothing typed.
   if (primed !== null && (editing.selectedId !== primed.nodeId || editing.textEditing !== null)) setPrimed(null)

   /** Backspace at the start (`step` -1) or Delete at the end (`step` 1) of the field. */
   function joinAtEdge(shown: EditedField, step: -1 | 1): void {
      const live = liveFieldOf(shown, store.get())
      const state = resolvedCaretState(live, store.get())
      const at: FieldAt = { nodeId: live.target.nodeId, field: live.target.field }
      const mint = repeatableIds()
      const mode = canvasModeOf(editing.templateMode)
      const joinOf = (document: TypstDocument): JoinOutcome => (step === -1 ? joinWithPrevious(document, at, mint(), mode) : joinWithNext(document, at, mint(), mode))
      // Typing changes no structure, so the shown document tells what the press does; the join itself runs on the
      // freshest one, where the text typed into a quote's source decides between a step and an edit.
      const planned = joinOf(editing.document)
      if (planned.kind === 'none') return
      if (planned.kind === 'refused') {
         if (planned.nodeId === at.nodeId) editing.stopEditing()
         else editing.select(planned.nodeId, undefined, live.target.copy)
         return
      }
      if (planned.kind === 'neighbour') {
         editing.select(planned.nodeId, undefined, live.target.copy)
         setPrimed({ nodeId: planned.nodeId, from: live.target, atEnd: step === 1, page: state.page })
         return
      }
      const outcome: { fresh: JoinOutcome } = { fresh: planned }
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         outcome.fresh = joinOf(document)
         return outcome.fresh.kind === 'joined' ? outcome.fresh.edit.result : { document, touched: [] }
      }, { coalesce: false, caret: historyCaretOf(live, store.get()) })
      const { fresh } = outcome
      if (fresh.kind === 'joined' && touched.length > 0) land(editing, store, state, live.target, fresh.edit.caret, fresh.edit.result.document)
      else if (fresh.kind === 'caret') land(editing, store, state, live.target, fresh.caret)
   }

   /** Tab (`step` 1) or Shift+Tab (`step` -1) in a list item: the item one level in or out, the caret where it was. */
   function indentAtCaret(shown: EditedField, step: 1 | -1): void {
      const live = liveFieldOf(shown, store.get())
      const { nodeId, field: ref } = live.target
      if (ref.kind !== 'listItem' || !canIndentItem(editing.document, nodeId, ref.itemId, step)) return
      const state = resolvedCaretState(live, store.get())
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => indentItem(document, nodeId, ref.itemId, step), {
         coalesce: false, caret: historyCaretOf(live, store.get()),
      })
      if (touched.length === 0) return
      const { anchor, caret } = state.selection
      store.set({ target: live.target, selection: { anchor, caret: { ...caret, goalX: null } }, page: state.page, serial: state.serial + 1, isStructural: true })
   }

   /** The second press on a primed neighbour: it goes, and the caret returns to the edge it left. */
   function deletePrimed(event: KeyboardEvent<HTMLElement>, neighbour: PrimedNeighbour): boolean {
      const mode = canvasModeOf(editing.templateMode)
      const operations = nodeOperationsOf(editing, lang, toast, neighbour.nodeId)
      if (operations === null || !canDelete(editing.document, neighbour.nodeId, mode)) return false
      event.preventDefault()
      operations.remove()
      const { from } = neighbour
      const key = geometryKeyOf(editing.document, from.nodeId, from.field)
      const length = key === null ? 0 : modelFieldOf(editing.document, from.nodeId, key)?.text.length ?? 0
      editing.startEditing(from)
      store.set({ target: from, selection: collapsedAt(neighbour.atEnd ? length : 0), page: neighbour.page, serial: (store.get()?.serial ?? 0) + 1 })
      setPrimed(null)
      inputRef.current?.focus({ preventScroll: true })
      return true
   }

   return event => {
      if (field === null) {
         if (primed === null || editing.selectedId !== primed.nodeId || !isEdgeDeleteKey(event) || event.ctrlKey) return false
         if (!event.repeat) return deletePrimed(event, primed)
         event.preventDefault()
         return true
      }
      const tabStep = tabStepOf(event)
      if (tabStep !== null && field.target.field.kind === 'listItem' && canIndentItem(editing.document, field.target.nodeId, field.target.field.itemId, tabStep)) {
         event.preventDefault()
         indentAtCaret(field, tabStep)
         return true
      }
      if (event.key === 'Enter') {
         if (event.ctrlKey || event.altKey || event.metaKey) return false
         event.preventDefault()
         splitAtCaret(editing, store, field, event.shiftKey)
         return true
      }
      if (!isEdgeDeleteKey(event)) return false
      const live = liveFieldOf(field, store.get())
      const { anchor, caret } = resolvedCaretState(live, store.get()).selection
      const step = event.key === 'Backspace' ? -1 : 1
      const edge = step === -1 ? 0 : live.modelText.length
      if (anchor !== caret.offset || caret.offset !== edge) return false
      event.preventDefault()
      if (!event.repeat) joinAtEdge(field, step)
      return true
   }
}
