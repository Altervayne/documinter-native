/*
 * The caret and the selection of text typed on the page. They are view state: never written into an operation, never
 * in the history, kept in a store of their own so a caret move renders only the caret, the selection and the text
 * input, never the canvas. Offsets are the model's; the page draws them rebased into the text the shown compile
 * printed, so the caret holds through a slow or a failed compile and moves only once a page carrying the edit lands.
 * A press on typable text places the caret at the character (two presses a word, three the field, on a chip the
 * chip); a drag from it selects, clamped to the field.
 */

// -- React Imports --
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing, type TypstHistoryCaret, type TypstTextEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { caretKeyResult, type CaretSelection } from '../lib/typst/caretNavigation'
import { movableTargetOf } from '../lib/typst/editPermissions'
import { findNode, regionNodeId } from '../lib/typst/model/nodeIndex'
import { isSlot } from '../lib/typst/model/slotSetting'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import {
   caretRectAt, fieldRange, isChipRange, isOnChipEdge, offsetAtPoint, offsetInPrinting, printingOfCaret, rebaseBetween, selectionRects, wordAt,
   type CaretRect, type FieldPrinting, type SelectionRect, type TextRange,
} from '../lib/typst/textGeometry'
import { endFieldOf, isRepeatedCell, isTypableField, isTypableNode } from '../lib/typst/typableFields'

// -- Type Imports --
import type { FieldGeometry, TypstPreviewResult } from '../lib/typst/compilePreview'
import type { EchoCaret } from '../lib/typst/echo/echoPlan'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import type { PendingMarks } from '../lib/typst/model/textMarks'

// #########
// # TYPES #
// #########

/** The text of the field the caret is in as it was typed, ahead of the document React shows: it holds while the field
 *  is still read from `over`, the document shown when the key came, and lapses once a newer one renders (the typed
 *  keys, or an undo). */
export interface TypedText {
   text: string
   over: TypstDocument
   /** Text typed with a pending mark is ahead of the shown page in a face the page has not drawn at the caret. */
   isMarked?: true
}

/** The field picker "{" opened at the caret: what was typed after the brace, which stays off the field, the active
 *  row, and the caret's box on screen when it opened. */
export interface PagePickerState {
   query:  string
   active: number
   anchor: { left: number; top: number; width: number; height: number }
}

/** The link editor open over [start, end) of the field: the address of the first link there, or null when the text is
 *  not linked yet. */
export interface LinkEditorState {
   start: number
   end:   number
   href:  string | null
}

/** Where the caret stands in its field: the selection, the page it was placed on (which printing draws it), a
 *  serial that moves with every caret move, which restarts the caret's blink, and the field's text as typed while
 *  the document lags it. `preedit` is the text of an open composition, which stays off the field until it ends. */
export interface TextCaretState {
   target:    TypstTextEditing
   selection: CaretSelection
   page:      number
   serial:    number
   typed?:    TypedText
   preedit?:  string
   /** Set by a split or a join, which moved the caret into a field no echo was drawn for: the echo goes. */
   isStructural?: true
   /** Bold or italic toggled at a collapsed caret, for the text typed next there; a caret move drops it. */
   pendingMarks?: PendingMarks
   /** The open field picker; a caret move or an edit closes it. */
   picker?: PagePickerState
   /** The open link editor; a caret move or an edit closes it. */
   linkEditor?: LinkEditorState
}

export interface TextCaretStore {
   get:       () => TextCaretState | null
   /** Null once typing ends, so a start from the keys puts the caret at the field's end. */
   set:       (next: TextCaretState | null) => void
   subscribe: (listener: () => void) => () => void
}

/** The field being typed in, as the page draws it: its text in the model and in the shown compile, the shown
 *  compile's geometry of it under its key, and the page a caret placed by the keys starts on. */
export interface EditedField {
   target:      TypstTextEditing
   key:         string
   modelText:   string
   shownText:   string | null
   fields:      readonly FieldGeometry[]
   defaultPage: number
   /** The document `modelText` was read from. */
   document:    TypstDocument
   /** The text as typed holds text in a mark the shown page does not draw at the caret (TypedText.isMarked). */
   isMarked?:   true
}

/** What the page draws of the caret: its box, each line's share of the selection, whether the selection is one chip,
 *  whether the model holds text the shown compile does not print yet, and the blink's serial. */
export interface TextCaretView {
   caret:      CaretRect | null
   selection:  SelectionRect[]
   isChip:     boolean
   isPending:  boolean
   serial:     number
}

interface TextEditingOptions {
   scrollRef:     RefObject<HTMLDivElement | null>
   mode:          CanvasMode
   shownResult:   TypstPreviewResult | null
   shownDocument: TypstDocument | null
}

export interface TypstTextEditingControls {
   store:     TextCaretStore
   field:     EditedField | null
   inputRef:  RefObject<HTMLElement | null>
   /** The caret's keys, for the text keys' first pass; true when one took the key. */
   caretKeys: (event: KeyboardEvent<HTMLElement>) => boolean
   /** A press on a region: true when it placed the caret, and the region's own press stands down. */
   pressText: (regionId: string, copy: CopyTrail | null, event: MouseEvent<HTMLElement>) => boolean
   /** Whether a region prints text typed on the page, which shows the I-beam. */
   isTextRegion: (regionId: string) => boolean
   /** True once for the click that follows a press that placed the caret: the press already selected. */
   takeClick: () => boolean
   /** True when a double-click on the node is the press's (a word), not its window's. */
   takesDoubleClick: (nodeId: NodeId) => boolean
}

// ###########
// # HELPERS #
// ###########

export function createTextCaretStore(): TextCaretStore {
   let state: TextCaretState | null = null
   const listeners = new Set<() => void>()
   return {
      get:       () => state,
      set:       next => {
         state = next
         listeners.forEach(listener => listener())
      },
      subscribe: listener => {
         listeners.add(listener)
         return () => listeners.delete(listener)
      },
   }
}

export function useTextCaretState(store: TextCaretStore): TextCaretState | null {
   return useSyncExternalStore(store.subscribe, store.get, store.get)
}

function sameTarget(first: TypstTextEditing, second: TypstTextEditing): boolean {
   return first.nodeId === second.nodeId && JSON.stringify(first.field) === JSON.stringify(second.field) && JSON.stringify(first.copy) === JSON.stringify(second.copy)
      && first.print === second.print
}

/** The field with its text as typed when keys typed in it have not rendered yet; else the field as it is. Everything
 *  that reads the field's text (a splice, the caret's rebase, the echo) reads it through here. */
export function liveFieldOf(field: EditedField, state: TextCaretState | null): EditedField {
   if (state?.typed === undefined) return field
   const { typed, target } = state
   if (typed.over !== field.document || typed.text === field.modelText || !sameTarget(target, field.target)) return field
   return { ...field, modelText: typed.text, ...(typed.isMarked === true ? { isMarked: true as const } : {}) }
}

/** The stored caret when it is the field's, clamped to its text; else a caret at the field's end (typing started
 *  from the keys). */
export function resolvedCaretState(field: EditedField, state: TextCaretState | null): TextCaretState {
   if (state === null || !sameTarget(state.target, field.target)) {
      const end = field.modelText.length
      return { target: field.target, selection: { anchor: end, caret: { offset: end, prefersEnd: false, goalX: null } }, page: field.defaultPage, serial: 0 }
   }
   const clamp = (offset: number): number => Math.min(Math.max(offset, 0), field.modelText.length)
   const { anchor, caret } = state.selection
   return { ...state, selection: { anchor: clamp(anchor), caret: { ...caret, offset: clamp(caret.offset) } } }
}

/** The caret as an undo step keeps it: where it stands in the field as typed. */
export function historyCaretOf(field: EditedField, state: TextCaretState | null): TypstHistoryCaret {
   const { target, selection, page } = resolvedCaretState(field, state)
   return { target, selection, page }
}

/** Puts the caret an undo or a redo restored into the store, or, given none, keeps the caret where it stands. Either
 *  way the field's text changed under the echo, which drops, and no typed text stays ahead of the document. */
export function restoreTextCaret(store: TextCaretStore, caret: TypstHistoryCaret | null): void {
   const previous = store.get()
   const placed = caret ?? previous
   if (placed === null) return
   store.set({ target: placed.target, selection: placed.selection, page: placed.page, serial: (previous?.serial ?? 0) + 1, isStructural: true })
}

function printingOfState(field: EditedField, state: TextCaretState): FieldPrinting | null {
   return printingOfCaret(field.fields, field.target.nodeId, field.key, field.target.copy ?? undefined, state.page, field.target.print)
}

/** The field the caret edits, or null when nothing is typed or the field is gone. */
function editedFieldOf(
   document: TypstDocument, shownDocument: TypstDocument | null, geometry: readonly FieldGeometry[], target: TypstTextEditing | null, selectedPage: number | null,
): EditedField | null {
   if (target === null) return null
   const key = geometryKeyOf(document, target.nodeId, target.field)
   const model = key === null ? null : modelFieldOf(document, target.nodeId, key)
   if (key === null || model === null) return null
   // A list item may sit at another path in the shown compile.
   const shownKey = shownDocument === null ? null : geometryKeyOf(shownDocument, target.nodeId, target.field)
   const shownText = shownKey === null || shownDocument === null ? null : modelFieldOf(shownDocument, target.nodeId, shownKey)?.text ?? null
   const fields = shownKey === null ? [] : geometry.filter(entry => entry.node === target.nodeId && entry.field === shownKey)
   return { target, key: shownKey ?? key, modelText: model.text, shownText, fields, defaultPage: selectedPage ?? fields[0]?.page ?? 0, document }
}

/** What the page draws for a field and its caret state, the field's text as typed included. While an echo of the
 *  field's typed text stands and the caret sits collapsed after it, the caret is the echo's. */
export function textCaretView(shownField: EditedField, stored: TextCaretState | null, echoCaret: EchoCaret | null = null): TextCaretView {
   const field = liveFieldOf(shownField, stored)
   const state = resolvedCaretState(field, stored)
   const { anchor, caret } = state.selection
   const range: TextRange = { start: Math.min(anchor, caret.offset), end: Math.max(anchor, caret.offset) }
   const { modelText, shownText } = field
   const isPending = modelText !== shownText
   if (echoCaret !== null && echoCaret.key === `${field.target.nodeId}|${field.key}` && echoCaret.modelText === modelText && anchor === echoCaret.offset && caret.offset === echoCaret.offset) {
      return { caret: echoCaret.rect, selection: [], isChip: false, isPending, serial: state.serial }
   }
   const printing = shownText === null ? null : printingOfState(field, state)
   if (printing === null || shownText === null) return { caret: null, selection: [], isChip: false, isPending, serial: state.serial }
   const shown = (offset: number): number => rebaseBetween(modelText, shownText, offset)
   return {
      caret:     caretRectAt(printing, shown(caret.offset), caret.prefersEnd),
      selection: selectionRects(printing, { start: shown(range.start), end: shown(range.end) }),
      isChip:    isChipRange(modelText, range),
      isPending,
      serial:    state.serial,
   }
}

/** A client point on a page element, in page points; null for an element that is not a laid-out page. */
function pagePointOf(element: Element | null, clientX: number, clientY: number): { page: number; x: number; y: number } | null {
   if (!(element instanceof HTMLElement)) return null
   const page = Number(element.dataset.pageIndex)
   const widthPt = Number(element.dataset.pageWidthPt)
   const rect = element.getBoundingClientRect()
   if (!Number.isInteger(page) || !(widthPt > 0) || rect.width <= 0) return null
   const scale = rect.width / widthPt
   return { page, x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale }
}

/** The page entry of a printing a pointer is over, else the nearest one, with the point on that page. */
function entryAtPointer(root: HTMLElement, printing: FieldPrinting, clientX: number, clientY: number): { entry: number; point: { x: number; y: number } } | null {
   let best: { entry: number; distance: number; point: { x: number; y: number } } | null = null
   for (const [entry, geometry] of printing.entries()) {
      const element = root.querySelector(`[data-page-index="${geometry.page}"]`)
      const point = pagePointOf(element, clientX, clientY)
      if (element === null || point === null) continue
      const rect = element.getBoundingClientRect()
      const distance = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0
      if (best === null || distance < best.distance) best = { entry, distance, point }
   }
   return best
}

// ########
// # HOOK #
// ########

export function useTypstTextEditing({ scrollRef, mode, shownResult, shownDocument }: TextEditingOptions): TypstTextEditingControls {
   const editing = useTypstEditing()
   const [ownStore] = useState(createTextCaretStore)
   const store = editing.textCaret ?? ownStore
   const inputRef = useRef<HTMLElement>(null)
   const isClickTakenRef = useRef(false)
   const { document } = editing
   const shownField = editedFieldOf(document, shownDocument, shownResult?.textGeometry ?? [], editing.textEditing, editing.selectedPage)
   const isTyping = editing.textEditing !== null
   useEffect(() => {
      if (!isTyping && store.get() !== null) store.set(null)
   }, [isTyping, store])

   /** Whether a node's text is typed on the page: not while its table's lines are being edited, when every press on it
    *  is about lines. */
   function isTypedOnPage(nodeId: string): boolean {
      return editing.linesMode !== nodeId && isTypableNode(document, nodeId, mode)
   }

   /** Whether a press on the node's text puts the caret. Text of a page item (a placed item) selects the item first and
    *  takes the caret on the next press, once the item or something inside it is selected, so the item can still be
    *  grabbed by its text; a slot in content mode and every other text take the caret at once. */
   function takesCaret(nodeId: string): boolean {
      if (!isTypedOnPage(nodeId)) return false
      const item = movableTargetOf(document, nodeId)
      const node = findNode(document, nodeId)?.node
      if (item === null || (mode === 'content' && node !== undefined && isSlot(node))) return true
      const { selectedId } = editing
      return selectedId !== null && movableTargetOf(document, selectedId) === item
   }

   /** Moves the caret; text typed in the same field and not rendered yet stays with it. */
   function write(target: TypstTextEditing, selection: CaretSelection, page: number): void {
      const previous = store.get()
      const typed = previous !== null && sameTarget(previous.target, target) ? previous.typed : undefined
      store.set({ target, selection, page, serial: (previous?.serial ?? 0) + 1, ...(typed === undefined ? {} : { typed }) })
   }

   /** Selects from the press's anchor to wherever the pointer goes, clamped to the field, until it is released. */
   function dragFrom(target: TypstTextEditing, anchor: number, printing: FieldPrinting, shownText: string, modelText: string, page: number): void {
      const root = scrollRef.current
      if (root === null) return
      const onMove = (event: PointerEvent): void => {
         const at = entryAtPointer(root, printing, event.clientX, event.clientY)
         if (at === null) return
         const offset = rebaseBetween(shownText, modelText, offsetInPrinting(printing, at.entry, at.point, shownText))
         if (store.get()?.selection.caret.offset === offset) return
         write(target, { anchor, caret: { offset, prefersEnd: false, goalX: null } }, page)
      }
      const onUp = (): void => {
         window.removeEventListener('pointermove', onMove)
         window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
   }

   return {
      store,
      field: shownField,
      inputRef,
      caretKeys: event => {
         if (shownField === null) return false
         const field = liveFieldOf(shownField, store.get())
         const state = resolvedCaretState(field, store.get())
         const result = caretKeyResult(event, state.selection, {
            modelText: field.modelText,
            shownText: field.shownText,
            printing:  printingOfState(field, state),
         })
         if (result === null) return false
         event.preventDefault()
         if (result !== 'stay') write(field.target, result, state.page)
         return true
      },
      pressText: (regionId, copy, event) => {
         if (event.button !== 0 || shownDocument === null) return false
         const nodeId = regionNodeId(document, regionId)
         if (!takesCaret(nodeId)) return false
         const point = pagePointOf(event.currentTarget.closest('[data-page-index]'), event.clientX, event.clientY)
         if (point === null) return false
         const textOf = (node: string, key: string): string | null => modelFieldOf(shownDocument, node, key)?.text ?? null
         const hit = offsetAtPoint(shownResult?.textGeometry ?? [], point.page, point, textOf, nodeId, copy)
         const model = hit === null ? null : modelFieldOf(document, nodeId, hit.field)
         const shownText = hit === null ? null : textOf(nodeId, hit.field)
         let target: TypstTextEditing
         let selection: CaretSelection
         let isChip = false
         if (hit !== null && model !== null && shownText !== null && isTypableField(document, nodeId, model.ref, mode)) {
            target = { nodeId, field: model.ref, copy, ...(isRepeatedCell(document, nodeId, model.ref) ? { print: hit.print } : {}) }
            const offset = rebaseBetween(shownText, model.text, hit.offset)
            const toModel = (shown: number): number => rebaseBetween(shownText, model.text, shown)
            const isOnChip = hit.cluster !== null && isChipRange(shownText, { start: hit.cluster[0], end: hit.cluster[1] })
            const chip = isOnChip && (event.detail > 1 || !isOnChipEdge(hit, point.x)) ? hit.cluster : null
            const previous = store.get()
            const range = chip !== null ? { start: toModel(chip[0]), end: toModel(chip[1]) }
               : event.detail >= 3 ? fieldRange(model.text)
               : event.detail === 2 ? wordAt(model.text, offset)
               : null
            isChip = chip !== null
            const anchor = range !== null ? range.start
               : event.shiftKey && previous !== null && sameTarget(previous.target, target) ? previous.selection.anchor
               : offset
            selection = { anchor, caret: { offset: range?.end ?? offset, prefersEnd: false, goalX: null } }
         } else {
            // A press on text that is no typed field stays a press on the node.
            if (hit !== null && model !== null && shownText !== null) return false
            // Text the shown compile does not print yet (an empty field): the caret goes to its end.
            const ref = endFieldOf(document, nodeId, mode)
            const key = ref === null ? null : geometryKeyOf(document, nodeId, ref)
            const end = key === null ? null : modelFieldOf(document, nodeId, key)?.text.length ?? null
            if (ref === null || end === null) return false
            target = { nodeId, field: ref, copy }
            selection = { anchor: end, caret: { offset: end, prefersEnd: false, goalX: null } }
         }
         event.preventDefault()
         editing.startEditing(target)
         editing.select(nodeId, point.page, copy)
         write(target, selection, point.page)
         isClickTakenRef.current = true
         inputRef.current?.focus({ preventScroll: true })
         if (hit !== null && shownText !== null && model !== null && event.detail === 1 && !isChip && event.type === 'mousedown') {
            dragFrom(target, selection.anchor, hit.printing, shownText, model.text, point.page)
         }
         return true
      },
      isTextRegion: regionId => takesCaret(regionNodeId(document, regionId)),
      takeClick: () => {
         const isTaken = isClickTakenRef.current
         isClickTakenRef.current = false
         return isTaken
      },
      takesDoubleClick: nodeId => isTypedOnPage(nodeId),
   }
}
