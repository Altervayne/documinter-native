/*
 * Bold, italic, links and data chips on text typed on the page. Ctrl+B and Ctrl+I toggle a mark over the selection in
 * one undo step; at a collapsed caret they hold it pending for the text typed next. Ctrl+K and the format bar's Link
 * open the link editor over the selection, or over the whole link a collapsed caret stands in; applying or removing
 * is one undo step, and the editor lives in the caret store, so a caret move closes it. "{" on a document with data opens the
 * field picker at the caret: what is typed after the brace filters it and stays off the field, so nothing on the page
 * moves; the arrows move, Enter or Tab insert, "}" inserts an exact match and otherwise, like Escape, leaves "{" and
 * the filter as typed text (the "}" not typed), a space right after the brace types both, Backspace on an empty
 * filter closes it. Choosing replaces the
 * selection the brace was typed over with the chip. The picker lives in the caret store, so a caret move closes it.
 */

// -- React Imports --
import type { KeyboardEvent, RefObject } from 'react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { historyCaretOf, liveFieldOf, resolvedCaretState, type EditedField, type PagePickerState, type TextCaretState, type TextCaretStore } from './useTypstTextEditing'

// -- Utils Imports --
import { PAGE_TEXT_INPUT_ATTRIBUTE, isTextLinkKey, textMarkKeyOf } from '../lib/typst/canvasShortcuts'
import { editText, insertFieldChip, richTextOf } from '../lib/typst/model/textEdits'
import { caretHasMark, isLinkableRange, linkExtentAt, linkInRange, linkTargetOf, setTextColor, setTextLink, toggleTextMark, togglePendingMark, type TextMark } from '../lib/typst/model/textMarks'
import { innermostArray, repeatSourcesAt } from '../lib/typst/model/pressScope'
import { typstTextUndoKind } from '../lib/typst/model/undoKinds'
import { choosableEntries, fieldPickerModel, fieldScopeKindAt, findExactEntry, matchRank, type FieldPickerEntry, type FieldPickerModel } from '../lib/typst/press/fieldPicker'

// -- Type Imports --
import type { CaretSelection } from '../lib/typst/caretNavigation'
import type { DataPath, StyleColor } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

interface TextFormatOptions {
   store:     TextCaretStore
   field:     EditedField | null
   /** The scrolling canvas column, which holds the drawn caret the picker opens under. */
   scrollRef: RefObject<HTMLElement | null>
}

/** The open picker as its menu draws it. */
export interface PagePickerView {
   model:       FieldPickerModel
   query:       string
   activeIndex: number
   anchorRect:  DOMRect
   onChoose:    (entry: FieldPickerEntry) => void
   onChooseNew: (key: string) => void
}

export interface TypstTextFormat {
   /** Ctrl+B, Ctrl+I and Ctrl+K, and the open picker's keys; true when one took the key. */
   formatKeys: (event: KeyboardEvent<HTMLElement>) => boolean
   /** Typed text the picker takes instead of the field; true when it took it. */
   takeText:   (text: string) => boolean
   toggleMark: (mark: TextMark) => void
   /** Colors the selected text, or takes its color off for null, in one undo step. */
   setColor:   (color: StyleColor | null) => void
   /** Opens the link editor over the selection, or over the link a collapsed caret is in; false when there is no text
    *  to link there. */
   openLinkEditor:  () => boolean
   /** Links the editor's range to the address typed; false when it is not an address. */
   applyLink:       (input: string) => boolean
   removeLink:      () => void
   closeLinkEditor: () => void
   /** Opens the picker at the caret, as the format bar's Insert field does; false on a document with no data. */
   openPicker: () => boolean
   /** The open picker, from the caret state the caller read; null when none is open. */
   pickerOf:   (state: TextCaretState | null) => PagePickerView | null
}

// ###########
// # HELPERS #
// ###########

function collapsedAt(offset: number): CaretSelection {
   return { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }
}

function rangeOf(state: TextCaretState): { start: number; end: number } {
   const { anchor, caret } = state.selection
   return { start: Math.min(anchor, caret.offset), end: Math.max(anchor, caret.offset) }
}

function withoutPicker(state: TextCaretState): TextCaretState {
   const { picker: _picker, ...rest } = state
   return rest
}

function withoutLinkEditor(state: TextCaretState): TextCaretState {
   const { linkEditor: _linkEditor, ...rest } = state
   return rest
}

// ########
// # HOOK #
// ########

export function useTypstTextFormat({ store, field: shownField, scrollRef }: TextFormatOptions): TypstTextFormat {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()

   /** The field as typed and the caret in it, or null while nothing is typed. */
   function current(): { field: EditedField; state: TextCaretState } | null {
      if (shownField === null) return null
      const field = liveFieldOf(shownField, store.get())
      return { field, state: resolvedCaretState(field, store.get()) }
   }

   function scopeOf(field: EditedField): DataPath | null {
      return innermostArray(repeatSourcesAt(editing.document, field.target.nodeId, field.target.field))
   }

   function modelOf(field: EditedField, query: string): FieldPickerModel {
      const scopeKind = fieldScopeKindAt(editing.document, field.target.nodeId) ?? 'table'
      const numberMatches = matchRank(scopeKind === 'table' ? t.typstFieldRowNumber : t.typstItemNumber, query) > 0
      return fieldPickerModel(chips?.fields ?? [], query, scopeOf(field), numberMatches, scopeKind, {
         rowNumber: t.typstFieldRowNumber, outline: t.typstTreeChipOutline, level: t.typstTreeChipLevel,
      })
   }

   function toggleMark(mark: TextMark): void {
      const at = current()
      if (at === null) return
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      const { start, end } = rangeOf(state)
      if (start === end) {
         const pendingMarks = togglePendingMark(state.pendingMarks, mark, caretHasMark(editing.document, nodeId, ref, start, mark))
         const { pendingMarks: _previous, ...rest } = state
         store.set(pendingMarks === undefined ? rest : { ...rest, pendingMarks })
         return
      }
      editing.commit(typstTextUndoKind(nodeId, ref), document => toggleTextMark(document, nodeId, ref, start, end, mark), {
         coalesce: false, caret: historyCaretOf(field, store.get()),
      })
   }

   /** Gives the focus back to the page's text input once a popover's own field is done with it. */
   function refocusPage(): void {
      scrollRef.current?.querySelector<HTMLElement>(`[${PAGE_TEXT_INPUT_ATTRIBUTE}]`)?.focus({ preventScroll: true })
   }

   function setColor(color: StyleColor | null): void {
      const at = current()
      if (at === null) return
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      const { start, end } = rangeOf(state)
      if (start === end) return
      editing.commit(typstTextUndoKind(nodeId, ref), document => setTextColor(document, nodeId, ref, start, end, color), {
         coalesce: false, caret: historyCaretOf(field, store.get()),
      })
      refocusPage()
   }

   function openLinkEditor(): boolean {
      const at = current()
      if (at === null) return false
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      const content = richTextOf(editing.document, nodeId, ref)
      if (content === null) return false
      const { start, end } = rangeOf(state)
      if (start !== end) {
         if (!isLinkableRange(content, start, end)) return false
         const { picker: _picker, pendingMarks: _pending, ...rest } = state
         store.set({ ...rest, linkEditor: { start, end, href: linkInRange(content, start, end) } })
         return true
      }
      const extent = linkExtentAt(content, start)
      if (extent === null) return false
      const { picker: _picker, pendingMarks: _pending, ...rest } = state
      const selection: CaretSelection = { anchor: extent.start, caret: { offset: extent.end, prefersEnd: false, goalX: null } }
      store.set({ ...rest, selection, serial: state.serial + 1, linkEditor: { start: extent.start, end: extent.end, href: extent.href } })
      return true
   }

   function closeLinkEditor(): void {
      const state = store.get()
      if (state !== null) store.set(withoutLinkEditor(state))
      refocusPage()
   }

   /** Sets the editor's range to `href`, or clears it, in one undo step that keeps the caret the edit started from. */
   function setLink(href: string | null): void {
      const at = current()
      const editor = at?.state.linkEditor
      if (at === null || editor === undefined) return
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      editing.commit(typstTextUndoKind(nodeId, ref), document => setTextLink(document, nodeId, ref, editor.start, editor.end, href), {
         coalesce: false, caret: historyCaretOf(field, store.get()),
      })
      store.set({ ...withoutLinkEditor(state), serial: state.serial + 1 })
      refocusPage()
   }

   function applyLink(input: string): boolean {
      const href = linkTargetOf(input)
      if (href === null) return false
      setLink(href)
      return true
   }

   /** Replaces the selection with `insert` as typed text and closes the picker. */
   function typeLiteral(insert: string): void {
      const at = current()
      if (at === null) return
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      const { start, end } = rangeOf(state)
      const touched = editing.commit(typstTextUndoKind(nodeId, ref), document => editText(document, { nodeId, field: ref, splice: { offset: start, deleteLength: end - start, insert } }), {
         coalesce: false, caret: historyCaretOf(field, store.get()),
      })
      const placed = touched.length === 0 ? state.selection : collapsedAt(start + insert.length)
      store.set({ target: field.target, selection: placed, page: state.page, serial: state.serial + 1 })
   }

   /** Replaces the selection with a chip bound to `path` and puts the caret after it. */
   function insertChip(path: DataPath): void {
      const at = current()
      if (at === null) return
      const { field, state } = at
      const { nodeId, field: ref } = field.target
      const { start, end } = rangeOf(state)
      const touched = editing.commit(typstTextUndoKind(nodeId, ref), document => {
         const cleared = start === end ? document : editText(document, { nodeId, field: ref, splice: { offset: start, deleteLength: end - start, insert: '' } }).document
         const inserted = insertFieldChip(cleared, nodeId, ref, start, path)
         return inserted.touched.length === 0 ? { document, touched: [] } : inserted
      }, { coalesce: false, caret: historyCaretOf(field, store.get()) })
      if (touched.length === 0) store.set(withoutPicker(state))
      else store.set({ target: field.target, selection: collapsedAt(start + 1), page: state.page, serial: state.serial + 1 })
   }

   function choose(entry: FieldPickerEntry): void {
      if (!entry.disabled) insertChip(entry.path)
   }

   function chooseNew(key: string): void {
      const at = current()
      if (at === null || chips === null) return
      const { start, end } = rangeOf(at.state)
      const selected = at.field.modelText.slice(start, end)
      insertChip(chips.createField(key, scopeOf(at.field), selected === '' ? null : selected))
   }

   function openPicker(): boolean {
      const at = current()
      if (at === null || chips?.hasFields !== true) return false
      const caret = scrollRef.current?.querySelector<HTMLElement>('[data-typst-caret]')
      const rect = caret?.getBoundingClientRect()
      const anchor = rect === undefined ? { left: 0, top: 0, width: 0, height: 0 } : { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      store.set({ ...at.state, picker: { query: '', active: 0, anchor } })
      return true
   }

   function setPicker(state: TextCaretState, picker: PagePickerState): void {
      store.set({ ...state, picker })
   }

   function chooseActive(field: EditedField, picker: PagePickerState): void {
      const model = modelOf(field, picker.query)
      const choosable = choosableEntries(model)
      if (picker.active < choosable.length) choose(choosable[picker.active])
      else if (model.newKey !== null) chooseNew(model.newKey)
      else typeLiteral(`{${picker.query}`)
   }

   function pickerKeys(event: KeyboardEvent<HTMLElement>, field: EditedField, state: TextCaretState, picker: PagePickerState): boolean {
      const model = modelOf(field, picker.query)
      const rows = choosableEntries(model).length + (model.newKey === null ? 0 : 1)
      switch (event.key) {
         case 'ArrowDown':
         case 'ArrowUp': {
            const step = event.key === 'ArrowDown' ? 1 : -1
            setPicker(state, { ...picker, active: rows === 0 ? 0 : (picker.active + step + rows) % rows })
            break
         }
         case 'Enter':
         case 'Tab':
            chooseActive(field, picker)
            break
         case 'Escape':
            typeLiteral(`{${picker.query}`)
            break
         case 'Backspace':
            if (picker.query === '') store.set(withoutPicker(state))
            else setPicker(state, { ...picker, query: picker.query.slice(0, -1), active: 0 })
            break
         default:
            return false
      }
      event.preventDefault()
      return true
   }

   return {
      formatKeys: event => {
         const at = current()
         if (at === null) return false
         const picker = at.state.picker
         if (picker !== undefined) return pickerKeys(event, at.field, at.state, picker)
         if (isTextLinkKey(event.nativeEvent)) {
            event.preventDefault()
            if (!event.repeat) openLinkEditor()
            return true
         }
         const mark = textMarkKeyOf(event.nativeEvent)
         if (mark === null) return false
         event.preventDefault()
         if (!event.repeat) toggleMark(mark)
         return true
      },
      takeText: text => {
         const at = current()
         if (at === null) return false
         const picker = at.state.picker
         if (picker === undefined) return text === '{' && openPicker()
         if (text === '}') {
            const exact = findExactEntry(modelOf(at.field, picker.query).entries, picker.query)
            if (exact !== null) choose(exact)
            else typeLiteral(`{${picker.query}`)
         } else if (text === ' ' && picker.query === '') {
            typeLiteral('{ ')
         } else {
            setPicker(at.state, { ...picker, query: picker.query + text, active: 0 })
         }
         return true
      },
      toggleMark,
      setColor,
      openLinkEditor,
      applyLink,
      removeLink:      () => setLink(null),
      closeLinkEditor,
      openPicker,
      pickerOf: state => {
         if (shownField === null || state === null) return null
         const field = liveFieldOf(shownField, state)
         const picker = resolvedCaretState(field, state).picker
         if (picker === undefined) return null
         const { left, top, width, height } = picker.anchor
         return {
            model:       modelOf(field, picker.query),
            query:       picker.query,
            activeIndex: picker.active,
            anchorRect:  new DOMRect(left, top, width, height),
            onChoose:    choose,
            onChooseNew: chooseNew,
         }
      },
   }
}
