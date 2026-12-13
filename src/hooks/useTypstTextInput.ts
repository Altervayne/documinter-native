/*
 * What the page's text input does with what it receives. Where the webview has an EditContext the input element
 * carries one, else it is the hidden textarea; either mirrors the field's text and selection, so an input method
 * reads them. Text reaches the field through input events alone, never from a keydown: each `beforeinput` is
 * cancelled and turned into one splice (typingInput.ts). In the input's own task the splice goes into the caret
 * store as the field's text as typed, with the caret after it, the echo is drawn from it, and it is committed
 * through the one commit path with its render deferred: the commit records the undo step and starts the compile
 * ahead of React, which renders the keys typed meanwhile after the next paint. A composition's preedit stays off
 * the field until it ends (the caret store carries it for the pending chip, and the page's image swap waits for
 * the composition's end); the selection it replaces goes at its start. Copy and cut take the selection as plain
 * text, paste puts plain text in with the marks of the text before the caret, and a URL takes its link once a typed
 * space or Enter closes it, or the caret leaves its field.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Context / Hook Imports --
import { useTypstEditing, type TypstTextEditing } from '../contexts/TypstEditingContext'
import { historyCaretOf, liveFieldOf, resolvedCaretState, textCaretView, useTextCaretState, type EditedField, type TextCaretState, type TextCaretStore } from './useTypstTextEditing'
import { splitAtCaret } from './useTypstTextStructure'

// -- Utils Imports --
import { editText, linkText, spliceString, type TextSplice } from '../lib/typst/model/textEdits'
import { applyPendingMarks, type PendingMarks } from '../lib/typst/model/textMarks'
import { typstTextUndoKind } from '../lib/typst/model/undoKinds'
import { noteComposition } from '../lib/typst/fieldPages'
import { geometryKeyOf, modelFieldOf } from '../lib/typst/pageTextField'
import { isPerfTraceEnabled, noteEditOrigin, noteTraceDeletion, noteTraceSpan, nowMs, setTracePage } from '../lib/typst/perfTrace'
import { spliceBetween, type TextRange } from '../lib/typst/textGeometry'
import { closesWord, opensTypingStep, plainTypedText, typingResultOf, urlEndingAt, type TypedUrl } from '../lib/typst/typingInput'

// -- Type Imports --
import type { EchoLayer } from '../organisms/EchoSpike/echoLayer'
import type { CaretSelection } from '../lib/typst/caretNavigation'
import type { OperationResult } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

/** The part of the EditContext API the input uses; the DOM types of this build do not carry it. */
interface PageEditContext extends EventTarget {
   readonly text: string
   readonly selectionStart: number
   readonly selectionEnd: number
   updateText:            (start: number, end: number, text: string) => void
   updateSelection:       (start: number, end: number) => void
   updateControlBounds:   (bounds: DOMRect) => void
   updateSelectionBounds: (bounds: DOMRect) => void
   updateCharacterBounds: (start: number, bounds: DOMRect[]) => void
}

interface TextUpdateEvent extends Event {
   updateRangeStart: number
   updateRangeEnd:   number
   text:             string
}

interface CharacterBoundsEvent extends Event {
   rangeStart: number
   rangeEnd:   number
}

interface TextInputOptions {
   store:       TextCaretStore
   field:       EditedField | null
   inputRef:    RefObject<HTMLElement | null>
   /** The scrolling canvas column, which draws the caret the input stands on. */
   canvasRef:   RefObject<HTMLElement | null>
   /** The open tab's key: a link is never committed into another tab's document. */
   documentKey: string
   /** The echo spike's layer, drawn in the key's task; null with the spike off. */
   echo?:       EchoLayer | null
   /** Typed text the field picker takes instead of the field ("{" on a document with data, and what follows it while
    *  the picker is open); true when it took it. */
   takeText?:   (text: string) => boolean
}

/** Where text was typed last: its field, the caret after it and the field's text then. */
interface TypedEnd {
   documentKey: string
   target:      TypstTextEditing
   offset:      number
   text:        string
}

export interface TypstTextInputControls {
   /** Puts the input over the drawn caret, where an input method opens its window. */
   reposition: () => void
}

// #############
// # CONSTANTS #
// #############

const EDIT_CONTEXT = (globalThis as { EditContext?: new () => PageEditContext }).EditContext

/** Whether this webview types through an EditContext, on an element of its own rather than a textarea. */
export const HAS_EDIT_CONTEXT = EDIT_CONTEXT !== undefined

// ###########
// # HELPERS #
// ###########

function selectedRange(state: TextCaretState): TextRange {
   const { anchor, caret } = state.selection
   return { start: Math.min(anchor, caret.offset), end: Math.max(anchor, caret.offset) }
}

function collapsedAt(offset: number): CaretSelection {
   return { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }
}

function isPlainEnter(event: KeyboardEvent): boolean {
   return event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey
}

/** The edit with the link of the URL it closes, when it changed anything. */
function withLink(edited: OperationResult, target: TypstTextEditing, url: TypedUrl | null): OperationResult {
   if (url === null || edited.touched.length === 0) return edited
   const linked = linkText(edited.document, target.nodeId, target.field, url.range.start, url.range.end, url.href)
   return linked.touched.length === 0 ? edited : { ...edited, document: linked.document }
}

/** The edit with the pending marks on the text it inserted, when it changed anything. */
function withPendingMarks(edited: OperationResult, target: TypstTextEditing, splice: TextSplice, marks: PendingMarks | undefined): OperationResult {
   if (marks === undefined || edited.touched.length === 0) return edited
   const marked = applyPendingMarks(edited.document, target.nodeId, target.field, splice.offset, splice.offset + splice.insert.length, marks)
   return marked.touched.length === 0 ? edited : { ...edited, document: marked.document }
}

// ########
// # HOOK #
// ########

export function useTypstTextInput({ store, field: shownField, inputRef, canvasRef, documentKey, echo = null, takeText }: TextInputOptions): TypstTextInputControls {
   const editing = useTypstEditing()
   const [editContext] = useState(() => (EDIT_CONTEXT === undefined ? null : new EDIT_CONTEXT()))
   // The field's text as the input holds it, which a composition's result is measured against.
   const mirrorRef = useRef('')
   const isComposingRef = useRef(false)
   // The document a composition was noted open on, so unmounting mid-composition releases the page.
   const composingDocumentRef = useRef<string | null>(null)
   // The keydown the next input comes from: the latency trace's origin, and a plain Enter a textarea reports as a line
   // break.
   const keyDownRef = useRef<{ timeStamp: number; isPlainEnter: boolean } | null>(null)
   const typedEndRef = useRef<TypedEnd | null>(null)
   // Where the last splice of any kind left the caret: the next one continues its undo step only from there.
   const spliceEndRef = useRef<Omit<TypedEnd, 'text'> | null>(null)
   // The frame the input is moved over the caret in, while one is asked for.
   const repositionFrameRef = useRef<number | null>(null)
   const targetKey = shownField === null ? null : JSON.stringify(shownField.target)
   // Renders on every caret move, so the input mirrors the selection and stands on the caret.
   const caretState = useTextCaretState(store)
   // The field with its text as typed: what every splice, the mirror of the input and the echo read.
   const field = shownField === null ? null : liveFieldOf(shownField, caretState)
   useLayoutEffect(() => {
      if (caretState?.isStructural === true) echo?.drop()
      echo?.follow(field)
   })

   /** The field as it stands now, keys typed in this task included. */
   function liveField(): EditedField | null {
      return shownField === null ? null : liveFieldOf(shownField, store.get())
   }

   function reposition(): void {
      const startedAtMs = isPerfTraceEnabled() ? nowMs() : null
      const element = inputRef.current
      const caret = canvasRef.current?.querySelector<HTMLElement>('[data-typst-caret]')
      if (element === null || caret === null || caret === undefined) return
      const rect = caret.getBoundingClientRect()
      element.style.left = `${rect.left}px`
      element.style.top = `${rect.top}px`
      element.style.height = `${Math.max(rect.height, 1)}px`
      editContext?.updateControlBounds(rect)
      editContext?.updateSelectionBounds(rect)
      if (startedAtMs !== null) noteTraceSpan('key reposition', nowMs() - startedAtMs)
   }

   /** Moves the input over the caret in the next frame: reading the caret's box forces a layout, which the frame
    *  does anyway, so the key's own task reads none. A composition moves it at once (onCompositionStart). */
   function repositionInNextFrame(): void {
      if (repositionFrameRef.current !== null) return
      repositionFrameRef.current = requestAnimationFrame(() => {
         repositionFrameRef.current = null
         reposition()
      })
   }

   /** Writes a field's text and selection into the input, outside a composition, which owns the input's text until
    *  it ends. Reads no layout, so a key's task runs it. */
   function mirrorInput(text: string, selection: CaretSelection): void {
      const element = inputRef.current
      if (element === null || isComposingRef.current) return
      const { anchor, caret } = selection
      mirrorRef.current = text
      if (element instanceof HTMLTextAreaElement) {
         if (element.value !== text) element.value = text
         element.setSelectionRange(Math.min(anchor, caret.offset), Math.max(anchor, caret.offset), anchor > caret.offset ? 'backward' : 'forward')
      }
      if (editContext !== null) {
         if (editContext.text !== text) editContext.updateText(0, editContext.text.length, text)
         editContext.updateSelection(anchor, caret.offset)
      }
   }

   /** Mirrors the field as rendered into the input. */
   function syncInput(): void {
      const state = field === null ? null : resolvedCaretState(field, store.get())
      mirrorInput(field?.modelText ?? '', state?.selection ?? collapsedAt(0))
   }

   /** The selection the input itself holds, for the trace. */
   function inputSelection(): string {
      const element = inputRef.current
      if (editContext !== null) return `${editContext.selectionStart}-${editContext.selectionEnd} of ${editContext.text.length}`
      return element instanceof HTMLTextAreaElement ? `${element.selectionStart}-${element.selectionEnd} of ${element.value.length}` : 'none'
   }

   function caretOf(state: TextCaretState | null): string {
      return state === null ? 'none' : `${state.selection.anchor}-${state.selection.caret.offset}`
   }

   /** Traces a deletion: what deleted, the range, the stored caret before, after the input's task and one frame
    *  later, and the input's own selection at each. */
   function traceDeletion(source: string, splice: TextSplice, before: TextCaretState | null): void {
      if (!isPerfTraceEnabled() || splice.deleteLength === 0 || splice.insert.length > 0) return
      const detail = `${source} ${splice.offset}+${splice.deleteLength} | caret before ${caretOf(before)}`
      const inTask = `after task ${caretOf(store.get())} input ${inputSelection()}`
      requestAnimationFrame(() => noteTraceDeletion(`${detail} | ${inTask} | next frame ${caretOf(store.get())} input ${inputSelection()}`))
   }

   /** Puts the open composition's text (what the input holds beyond the mirror) into the caret store, for the chip. */
   function notePreedit(): void {
      const element = inputRef.current
      const state = store.get()
      if (state === null) return
      const text = editContext?.text ?? (element instanceof HTMLTextAreaElement ? element.value : mirrorRef.current)
      setPreedit(state, spliceBetween(mirrorRef.current, text)?.insert ?? '')
   }

   function setPreedit(state: TextCaretState, preedit: string): void {
      if ((state.preedit ?? '') === preedit) return
      const next: TextCaretState = { ...state, preedit }
      if (preedit === '') delete next.preedit
      store.set(next)
   }

   function originOf(timeStamp: number): number {
      const origin = keyDownRef.current?.timeStamp ?? timeStamp
      keyDownRef.current = null
      return origin
   }

   /** Commits one splice of the field, with the link of a URL it closes, and puts the caret at `caret`. In this order,
    *  all in the input's task: the field's text as typed and the caret go into the store, the echo is drawn from them,
    *  and the commit records the undo step and starts the compile ahead; React renders the edit after the next paint,
    *  with the keys typed meanwhile, so no render runs in a key's task. */
   function commitSplice(splice: TextSplice, caret: number, timeStamp: number, coalesce = true): void {
      const live = liveField()
      if (live === null || shownField === null) return
      const { target, modelText } = live
      const stored = store.get()
      const state = resolvedCaretState(live, stored)
      const text = spliceString(modelText, splice)
      if (text === null) return
      const url = closesWord(splice.insert) ? urlEndingAt(modelText, splice.offset) : null
      const origin = originOf(timeStamp)
      const isTraced = isPerfTraceEnabled()
      if (isTraced) noteEditOrigin(origin)
      const spliceStartedAtMs = isTraced ? nowMs() : 0
      const pending = splice.insert === '' ? undefined : state.pendingMarks
      // Text in a mark the shown page lacks at the caret stays marked until the page catches up with it.
      const isMarked = pending !== undefined || (state.typed?.isMarked === true && live.shownText !== modelText)
      store.set({ target, selection: collapsedAt(caret), page: state.page, serial: state.serial + 1, typed: { text, over: shownField.document, ...(isMarked ? { isMarked: true } : {}) } })
      if (isTraced) noteTraceSpan('key splice', nowMs() - spliceStartedAtMs)
      const typedField = liveFieldOf(shownField, store.get())
      echo?.draw(typedField, origin)
      // The page the caret is drawn on: a field that moved pages is traced where it now prints.
      setTracePage(textCaretView(typedField, store.get()).caret?.page ?? state.page)
      const commitStartedAtMs = isTraced ? nowMs() : 0
      // One undo step per word: a splice that starts a word or does not continue the last one opens a new step.
      const previousEnd = spliceEndRef.current !== null && spliceEndRef.current.documentKey === documentKey && JSON.stringify(spliceEndRef.current.target) === JSON.stringify(target)
         ? spliceEndRef.current.offset
         : null
      const opensStep = coalesce && opensTypingStep(previousEnd, splice, modelText)
      const touched = editing.commit(
         typstTextUndoKind(target.nodeId, target.field),
         document => withLink(withPendingMarks(editText(document, { nodeId: target.nodeId, field: target.field, splice }), target, splice, pending), target, url),
         { ...(coalesce ? { opensStep } : { coalesce: false }), defersRender: true, caret: historyCaretOf(live, stored) },
      )
      if (touched.length > 0) spliceEndRef.current = { documentKey, target, offset: caret }
      if (isTraced) noteTraceSpan('key commit', nowMs() - commitStartedAtMs)
      // A refused edit (a tab that takes none) leaves the field as it was.
      if (touched.length === 0 && stored !== null) store.set({ ...stored, serial: stored.serial + 1 })
      // The input holds the field as typed at once, not from the render the commit defers.
      const after = liveField()
      if (after !== null) mirrorInput(after.modelText, resolvedCaretState(after, store.get()).selection)
      typedEndRef.current = splice.insert.length === 0 ? null : { documentKey, target, offset: caret, text }
   }

   /** One input event turned into a splice of the field, or Enter into a split; others pass. */
   function handleTypedInput(event: InputEvent): void {
      const field = liveField()
      if (field === null) {
         event.preventDefault()
         return
      }
      const state = resolvedCaretState(field, store.get())
      // A textarea reports Enter as a line break: only Shift+Enter is one.
      const inputType = event.inputType === 'insertLineBreak' && keyDownRef.current?.isPlainEnter === true ? 'insertParagraph' : event.inputType
      const element = event.currentTarget
      // A replacement (a spelling fix) names its word by the textarea's selection, which mirrors the field.
      const range = inputType === 'insertReplacementText' && element instanceof HTMLTextAreaElement
         ? { start: element.selectionStart, end: element.selectionEnd }
         : selectedRange(state)
      const data = event.data ?? event.dataTransfer?.getData('text/plain') ?? null
      if (inputType === 'insertText' && data !== null && takeText?.(data) === true) {
         event.preventDefault()
         return
      }
      const result = typingResultOf({ inputType, data }, field.modelText, range)
      if (result === null) return
      event.preventDefault()
      if (result.kind === 'splice') {
         const before = store.get()
         commitSplice(result.splice, result.caret, event.timeStamp)
         traceDeletion(inputType, result.splice, before)
      }
      else if (result.kind === 'paragraph' && shownField !== null) splitAtCaret(editing, store, shownField, false)
   }

   const onBeforeInput = useEffectEvent((event: InputEvent) => {
      if (!isPerfTraceEnabled()) {
         handleTypedInput(event)
         return
      }
      const startedAtMs = nowMs()
      handleTypedInput(event)
      const endedAtMs = nowMs()
      noteTraceSpan('key task', endedAtMs - startedAtMs)
      // React flushes the renders the key scheduled in a microtask queued before this one.
      queueMicrotask(() => noteTraceSpan('key react', nowMs() - endedAtMs))
   })

   const onCompositionStart = useEffectEvent(() => {
      isComposingRef.current = true
      reposition()
      const field = liveField()
      if (field === null) return
      composingDocumentRef.current = documentKey
      noteComposition(documentKey, resolvedCaretState(field, store.get()).page)
      const range = selectedRange(resolvedCaretState(field, store.get()))
      if (range.start === range.end) return
      // The input's own text still holds the selection, which the composition replaces there.
      const splice = { offset: range.start, deleteLength: range.end - range.start, insert: '' }
      mirrorRef.current = spliceString(mirrorRef.current, splice) ?? mirrorRef.current
      commitSplice(splice, range.start, nowMs())
   })

   /** Commits what the input's text gained since the mirror, as one splice: a composition's result. The commit's
    *  render mirrors the field again; with nothing to commit the input is mirrored here. */
   const commitInputText = useEffectEvent((next: string, timeStamp: number) => {
      const splice = spliceBetween(mirrorRef.current, next)
      if (splice === null) {
         syncInput()
         return
      }
      mirrorRef.current = next
      const insert = plainTypedText(splice.insert)
      const before = store.get()
      commitSplice({ ...splice, insert }, splice.offset + insert.length, timeStamp)
      traceDeletion('input text', { ...splice, insert }, before)
   })

   const onCompositionEnd = useEffectEvent((event: Event) => {
      isComposingRef.current = false
      echo?.noteComposed()
      const element = inputRef.current
      const next = editContext?.text ?? (element instanceof HTMLTextAreaElement ? element.value : mirrorRef.current)
      const state = store.get()
      if (state !== null) setPreedit(state, '')
      commitInputText(next, event.timeStamp)
      if (composingDocumentRef.current === null) return
      noteComposition(composingDocumentRef.current, null)
      composingDocumentRef.current = null
   })

   // An input event outside a composition is one the input could not cancel (some engines insert a composition's text
   // after its end): what it changed is committed all the same.
   const onInput = useEffectEvent((event: Event) => {
      const element = inputRef.current
      if (isComposingRef.current) {
         notePreedit()
         return
      }
      if (!(element instanceof HTMLTextAreaElement)) return
      commitInputText(element.value, event.timeStamp)
   })

   const onTextUpdate = useEffectEvent((event: Event) => {
      if (isComposingRef.current) {
         notePreedit()
         return
      }
      if (editContext === null || shownField === null) return
      const update = event as TextUpdateEvent
      const splice = { offset: update.updateRangeStart, deleteLength: update.updateRangeEnd - update.updateRangeStart, insert: plainTypedText(update.text) }
      // The EditContext already holds what the picker took: it gets the field's text back.
      if (splice.insert !== '' && takeText?.(splice.insert) === true) {
         const live = liveField()
         if (live !== null) mirrorInput(live.modelText, resolvedCaretState(live, store.get()).selection)
         return
      }
      mirrorRef.current = editContext.text
      const before = store.get()
      commitSplice(splice, splice.offset + splice.insert.length, event.timeStamp)
      traceDeletion('textupdate', splice, before)
   })

   const onCharacterBounds = useEffectEvent((event: Event) => {
      const { rangeStart, rangeEnd } = event as CharacterBoundsEvent
      const bounds = canvasRef.current?.querySelector<HTMLElement>('[data-typst-caret]')?.getBoundingClientRect() ?? inputRef.current?.getBoundingClientRect()
      if (bounds !== undefined) editContext?.updateCharacterBounds(rangeStart, Array.from({ length: Math.max(0, rangeEnd - rangeStart) }, () => bounds))
   })

   const onKey = useEffectEvent((event: KeyboardEvent) => {
      if (event.type === 'keyup') {
         keyDownRef.current = null
         return
      }
      keyDownRef.current = { timeStamp: event.timeStamp, isPlainEnter: isPlainEnter(event) }
      echo?.noteKey(event)
   })

   const onClipboard = useEffectEvent((event: ClipboardEvent) => {
      const element = inputRef.current
      const field = liveField()
      if (field === null || element === null || element.ownerDocument.activeElement !== element) return
      event.preventDefault()
      const range = selectedRange(resolvedCaretState(field, store.get()))
      if (event.type === 'paste') {
         const result = typingResultOf({ inputType: 'insertFromPaste', data: event.clipboardData?.getData('text/plain') ?? '' }, field.modelText, range)
         if (result?.kind === 'splice') commitSplice(result.splice, result.caret, event.timeStamp, false)
         return
      }
      if (range.start === range.end) return
      event.clipboardData?.setData('text/plain', plainTypedText(field.modelText.slice(range.start, range.end)))
      if (event.type === 'cut') commitSplice({ offset: range.start, deleteLength: range.end - range.start, insert: '' }, range.start, event.timeStamp, false)
   })

   /** A URL typed last in a field takes its link when the caret leaves the field, in the tab it was typed in. */
   const leaveField = useEffectEvent((current: string | null) => {
      if (current === null) setTracePage(null)
      const typed = typedEndRef.current
      if (typed === null || JSON.stringify(typed.target) === current) return
      typedEndRef.current = null
      keyDownRef.current = null
      if (typed.documentKey !== documentKey) return
      const { nodeId, field: ref } = typed.target
      const key = geometryKeyOf(editing.document, nodeId, ref)
      const text = key === null ? null : modelFieldOf(editing.document, nodeId, key)?.text ?? null
      const url = text === typed.text ? urlEndingAt(typed.text, typed.offset) : null
      if (url !== null) editing.commit(typstTextUndoKind(nodeId, ref), document => linkText(document, nodeId, ref, url.range.start, url.range.end, url.href))
   })
   useEffect(() => { leaveField(targetKey) }, [targetKey])

   const sync = useEffectEvent(() => {
      syncInput()
      repositionInNextFrame()
   })
   useLayoutEffect(() => { sync() })
   useEffect(() => () => {
      if (repositionFrameRef.current !== null) cancelAnimationFrame(repositionFrameRef.current)
      if (composingDocumentRef.current !== null) noteComposition(composingDocumentRef.current, null)
   }, [])

   useEffect(() => {
      const element = inputRef.current
      if (element === null) return
      const handleBeforeInput = (event: Event): void => onBeforeInput(event as InputEvent)
      const handleCompositionStart = (): void => onCompositionStart()
      const handleCompositionEnd = (event: Event): void => onCompositionEnd(event)
      const handleInput = (event: Event): void => onInput(event)
      const handleKey = (event: KeyboardEvent): void => onKey(event)
      const handleClipboard = (event: ClipboardEvent): void => onClipboard(event)
      const ownerDocument = element.ownerDocument
      element.addEventListener('beforeinput', handleBeforeInput)
      element.addEventListener('input', handleInput)
      element.addEventListener('keydown', handleKey)
      element.addEventListener('keyup', handleKey)
      // A copy with no text selected in the document can be aimed at the body rather than the focused input.
      for (const type of ['copy', 'cut', 'paste'] as const) ownerDocument.addEventListener(type, handleClipboard)
      // An EditContext reports a composition on itself; a textarea on the element.
      const composition: EventTarget = editContext ?? element
      composition.addEventListener('compositionstart', handleCompositionStart)
      composition.addEventListener('compositionend', handleCompositionEnd)
      const handleTextUpdate = (event: Event): void => onTextUpdate(event)
      const handleCharacterBounds = (event: Event): void => onCharacterBounds(event)
      const host = element as HTMLElement & { editContext?: PageEditContext | null }
      if (editContext !== null) {
         host.editContext = editContext
         editContext.addEventListener('textupdate', handleTextUpdate)
         editContext.addEventListener('characterboundsupdate', handleCharacterBounds)
      }
      return () => {
         element.removeEventListener('beforeinput', handleBeforeInput)
         element.removeEventListener('input', handleInput)
         element.removeEventListener('keydown', handleKey)
         element.removeEventListener('keyup', handleKey)
         for (const type of ['copy', 'cut', 'paste'] as const) ownerDocument.removeEventListener(type, handleClipboard)
         composition.removeEventListener('compositionstart', handleCompositionStart)
         composition.removeEventListener('compositionend', handleCompositionEnd)
         if (editContext !== null) {
            editContext.removeEventListener('textupdate', handleTextUpdate)
            editContext.removeEventListener('characterboundsupdate', handleCharacterBounds)
            // An EditContext belongs to one element at a time.
            host.editContext = null
         }
      }
   }, [inputRef, editContext])

   return { reposition }
}
