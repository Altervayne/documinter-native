/*
 * Data chips in an editable text, for RichEditable under a Typst document. Typing "{" (on a document with at
 * least one field) opens the field picker at the caret: what follows the brace filters it, the arrows move,
 * Enter or Tab insert, "}" inserts an exact match, Escape (or a space right after the brace) leaves the typed
 * text as it is. The brace and the filter are real text while the picker is open, so leaving always keeps what
 * was typed; choosing replaces them, and the selection the brace was typed over, with the chip. A chip copies
 * as "{path}", pasted "{path}" becomes a chip when it names a field that prints there, and a field dragged from
 * the Data panel drops in as a chip at the pointer.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, DragEvent, KeyboardEvent, RefObject } from 'react'

// -- Lib / Context Imports --
import { domToInlineContent, fieldChipRun, renderInlineContent } from '../lib/inline'
import { choosableEntries, fieldPickerModel, findExactEntry, matchRank } from '../lib/typst/press/fieldPicker'
import { clipboardTextOf, contentFromPastedText } from '../lib/typst/press/chipText'
import { FIELD_CHIP_DRAG_TYPE, FIELD_CONTAINER_DRAG_TYPE, fieldScopeOf } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'

// -- Type Imports --
import type { FieldChipSupport } from '../contexts/FieldChipContext'
import type { FieldPickerEntry, FieldPickerModel } from '../lib/typst/press/fieldPicker'
import type { InlineContent } from '../types'

// #########
// # TYPES #
// #########

interface PickerState {
   query:  string
   active: number
   /** 'typed': a real "{" starts the query in the text; 'button': the query starts at the caret. */
   mode:   'typed' | 'button'
   anchor: DOMRect
   /** The array the text repeats over, read when the picker opened. */
   scope:  string | null
}

export interface FieldPickerView {
   model:       FieldPickerModel
   query:       string
   activeIndex: number
   anchorRect:  DOMRect
   onChoose:    (entry: FieldPickerEntry) => void
   onChooseNew: (key: string) => void
}

export interface FieldChipEditing {
   /** The open picker, or null. */
   picker:        FieldPickerView | null
   /** Runs first on a key press; true when it took the key. */
   handleKeyDown: (event: KeyboardEvent<HTMLElement>) => boolean
   handleInput:   () => void
   handleBlur:    () => void
   /** True when it took the paste. */
   handlePaste:   (event: ClipboardEvent<HTMLElement>) => boolean
   handleCopy:    (event: ClipboardEvent<HTMLElement>, isCut: boolean) => void
   handleDragOver: (event: DragEvent<HTMLElement>) => void
   /** Returns the content after a drop inserted a chip, or null when it took nothing. */
   handleDrop:    (event: DragEvent<HTMLElement>) => InlineContent | null
   /** Opens the picker at the caret, as the Field button does. */
   openAtCaret:   () => void
}

// ###########
// # HELPERS #
// ###########

const PENDING_HIGHLIGHT = 'field-chip-pending'

function caretRange(element: HTMLElement): Range | null {
   const selection = window.getSelection()
   if (selection === null || selection.rangeCount === 0) return null
   const range = selection.getRangeAt(0)
   return element.contains(range.startContainer) ? range : null
}

function rectOf(range: Range, element: HTMLElement): DOMRect {
   const rects = range.getClientRects()
   const rect = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect()
   return rect.width === 0 && rect.height === 0 && rect.top === 0 ? element.getBoundingClientRect() : rect
}

/** Marks a range with a CSS highlight (the text a chip will replace), where the browser has the API. */
function highlight(range: Range | null): void {
   if (typeof CSS === 'undefined' || !('highlights' in CSS)) return
   if (range === null) CSS.highlights.delete(PENDING_HIGHLIGHT)
   else CSS.highlights.set(PENDING_HIGHLIGHT, new Highlight(range))
}

function placeCaretAfter(node: Node): void {
   const range = document.createRange()
   range.setStartAfter(node)
   range.collapse(true)
   const selection = window.getSelection()
   selection?.removeAllRanges()
   selection?.addRange(range)
}

// ########
// # HOOK #
// ########

export function useFieldChipEditing(elementRef: RefObject<HTMLElement | null>, support: FieldChipSupport | null): FieldChipEditing {
   const { t } = useLang()
   const [picker, setPicker] = useState<PickerState | null>(null)
   // Live DOM ranges: they follow the text as it is typed, which a stored offset would not.
   const queryStart = useRef<Range | null>(null)
   const replaced = useRef<Range | null>(null)

   const rowNumberMatches = (query: string): boolean => matchRank(t.typstFieldRowNumber, query) > 0
   const model = picker === null || support === null ? null : fieldPickerModel(support.fields, picker.query, picker.scope, rowNumberMatches(picker.query))

   // Leaving a picker never leaves its highlight behind.
   useEffect(() => () => highlight(null), [])

   // A chip reached by Shift+Arrow or a drag is selected whole; its ring shows it.
   const hasSupport = support !== null
   useEffect(() => {
      if (!hasSupport) return
      function markSelectedChips(): void {
         const host = elementRef.current
         const selection = window.getSelection()
         if (host === null || selection === null) return
         for (const chip of host.querySelectorAll('[data-field]')) {
            chip.classList.toggle('is-selected', !selection.isCollapsed && selection.containsNode(chip, false))
         }
      }
      document.addEventListener('selectionchange', markSelectedChips)
      return () => document.removeEventListener('selectionchange', markSelectedChips)
   }, [hasSupport, elementRef])

   function close(): void {
      queryStart.current = null
      replaced.current = null
      highlight(null)
      setPicker(null)
   }

   /** The text between the query start and the caret, or null when the caret left it. */
   function typedSinceStart(): string | null {
      const host = elementRef.current
      const start = queryStart.current
      if (host === null || start === null) return null
      const caret = caretRange(host)
      if (caret === null || !caret.collapsed) return null
      if (start.compareBoundaryPoints(Range.START_TO_START, caret) > 0) return null
      const span = document.createRange()
      span.setStart(start.startContainer, start.startOffset)
      span.setEnd(caret.startContainer, caret.startOffset)
      return span.toString()
   }

   function refreshQuery(): void {
      if (picker === null) return
      const typed = typedSinceStart()
      if (typed === null || typed.includes('\n')) return close()
      if (picker.mode === 'typed') {
         if (!typed.startsWith('{')) return close()
         const query = typed.slice(1)
         if (query !== picker.query) setPicker({ ...picker, query, active: 0 })
      } else if (typed !== picker.query) {
         setPicker({ ...picker, query: typed, active: 0 })
      }
   }

   function open(mode: PickerState['mode']): void {
      const host = elementRef.current
      if (host === null) return
      const caret = caretRange(host)
      if (caret === null) return
      if (!caret.collapsed) {
         replaced.current = caret.cloneRange()
         highlight(replaced.current)
         window.getSelection()?.collapseToEnd()
      }
      if (mode === 'typed') document.execCommand('insertText', false, '{')
      const after = caretRange(host)
      if (after === null) return
      const start = document.createRange()
      if (mode === 'typed' && after.startContainer.nodeType === Node.TEXT_NODE && after.startOffset > 0) {
         start.setStart(after.startContainer, after.startOffset - 1)
      } else {
         start.setStart(after.startContainer, after.startOffset)
      }
      start.collapse(true)
      queryStart.current = start
      const braceRange = document.createRange()
      braceRange.setStart(start.startContainer, start.startOffset)
      braceRange.setEnd(after.startContainer, after.startOffset)
      setPicker({ query: '', active: 0, mode, anchor: rectOf(braceRange, host), scope: fieldScopeOf(host) })
   }

   /** Replaces the brace, the typed filter and the selection it was typed over with a chip. */
   function insertChip(path: string): void {
      const host = elementRef.current
      const start = replaced.current ?? queryStart.current
      const caret = host === null ? null : caretRange(host)
      if (host === null || start === null || caret === null || support === null) return close()
      // The caret sits after the selection and the typed filter, so the span covers all three.
      const span = document.createRange()
      span.setStart(start.startContainer, start.startOffset)
      span.setEnd(caret.startContainer, caret.startOffset)
      span.deleteContents()
      const holder = document.createElement('span')
      holder.innerHTML = renderInlineContent([fieldChipRun(path)], support.chipView)
      const chip = holder.firstChild
      if (chip !== null) {
         span.insertNode(chip)
         placeCaretAfter(chip)
      }
      close()
   }

   function choose(entry: FieldPickerEntry): void {
      if (entry.disabled) return
      insertChip(entry.path)
   }

   function chooseNew(key: string): void {
      if (support === null) return
      const selectedText = replaced.current?.toString() ?? ''
      insertChip(support.createField(key, picker?.scope ?? null, selectedText === '' ? null : selectedText))
   }

   function handleKeyDown(event: KeyboardEvent<HTMLElement>): boolean {
      if (support === null) return false
      if (picker === null) {
         if (event.key !== '{' || !support.hasFields) return false
         event.preventDefault()
         open('typed')
         return true
      }
      if (model === null) return false
      const choosable = choosableEntries(model)
      const rowCount = choosable.length + (model.newKey === null ? 0 : 1)
      switch (event.key) {
         case 'ArrowDown':
         case 'ArrowUp': {
            event.preventDefault()
            const step = event.key === 'ArrowDown' ? 1 : -1
            setPicker({ ...picker, active: rowCount === 0 ? 0 : (picker.active + step + rowCount) % rowCount })
            return true
         }
         case 'Enter':
         case 'Tab': {
            event.preventDefault()
            if (picker.active < choosable.length) choose(choosable[picker.active])
            else if (model.newKey !== null) chooseNew(model.newKey)
            return true
         }
         case 'Escape':
            event.preventDefault()
            event.stopPropagation()
            close()
            return true
         case '}': {
            event.preventDefault()
            const exact = findExactEntry(model.entries, picker.query)
            if (exact !== null) choose(exact)
            return true
         }
         case ' ':
            if (picker.query === '') close()
            return false
         default:
            return false
      }
   }

   function handlePaste(event: ClipboardEvent<HTMLElement>): boolean {
      if (support === null || !support.hasFields) return false
      const text = event.clipboardData.getData('text/plain')
      const content = contentFromPastedText(text, path => support.canChip(path, fieldScopeOf(elementRef.current)))
      if (!content.some(run => run.field !== undefined)) return false
      event.preventDefault()
      document.execCommand('insertHTML', false, renderInlineContent(content, support.chipView))
      return true
   }

   function handleCopy(event: ClipboardEvent<HTMLElement>, isCut: boolean): void {
      const host = elementRef.current
      const range = host === null ? null : caretRange(host)
      if (range === null || range.collapsed) return
      const holder = document.createElement('div')
      holder.appendChild(range.cloneContents())
      if (holder.querySelector('[data-field]') === null) return
      event.preventDefault()
      event.clipboardData.setData('text/plain', clipboardTextOf(domToInlineContent(holder)))
      if (isCut) document.execCommand('delete')
   }

   function handleDragOver(event: DragEvent<HTMLElement>): void {
      if (support === null) return
      const types = event.dataTransfer.types
      if (types.includes(FIELD_CONTAINER_DRAG_TYPE)) {
         event.dataTransfer.dropEffect = 'none'
         return
      }
      if (!types.includes(FIELD_CHIP_DRAG_TYPE)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
   }

   function handleDrop(event: DragEvent<HTMLElement>): InlineContent | null {
      const host = elementRef.current
      const path = event.dataTransfer.getData(FIELD_CHIP_DRAG_TYPE)
      if (support === null || host === null || path === '' || !support.canChip(path, fieldScopeOf(host))) return null
      event.preventDefault()
      const point = document.caretRangeFromPoint?.(event.clientX, event.clientY) ?? null
      const range = point !== null && host.contains(point.startContainer) ? point : null
      const holder = document.createElement('span')
      holder.innerHTML = renderInlineContent([fieldChipRun(path)], support.chipView)
      const chip = holder.firstChild
      if (chip === null) return null
      if (range === null) host.appendChild(chip)
      else range.insertNode(chip)
      return domToInlineContent(host)
   }

   function openAtCaret(): void {
      const host = elementRef.current
      if (host === null || support === null) return
      host.focus()
      if (caretRange(host) === null) {
         const end = document.createRange()
         end.selectNodeContents(host)
         end.collapse(false)
         window.getSelection()?.removeAllRanges()
         window.getSelection()?.addRange(end)
      }
      open('button')
   }

   return {
      picker: picker === null || model === null ? null : {
         model,
         query:       picker.query,
         activeIndex: picker.active,
         anchorRect:  picker.anchor,
         onChoose:    choose,
         onChooseNew: chooseNew,
      },
      handleKeyDown,
      handleInput: refreshQuery,
      handleBlur:  () => { if (picker !== null) close() },
      handlePaste,
      handleCopy,
      handleDragOver,
      handleDrop,
      openAtCaret,
   }
}
