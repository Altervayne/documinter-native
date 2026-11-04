/*
 * The typing spike's input: an EditContext on a focusable element when the webview has one, else a hidden textarea,
 * either kept at the caret so an input method opens its window there. It mirrors the caret's field and reports each
 * change as one splice of the field's text; a composition reports nothing until it ends. Every key stops at the input,
 * so no canvas shortcut runs while typing, and a key pressed while the focus is lost on the canvas is routed back.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CompositionEvent, FormEvent, KeyboardEvent, RefObject } from 'react'

// -- Lib Imports --
import { nowMs } from '../../lib/typst/perfTrace'
import { isTypedKey } from '../../lib/typst/typingSpike/caretKeys'
import { spliceBetween } from '../../lib/typst/typingSpike/fieldText'

// -- Type Imports --
import type { TextSplice } from '../../lib/typst/model/textEdits'

// #########
// # TYPES #
// #########

/** The part of the EditContext API the spike uses; the DOM types of this build do not carry it. */
interface SpikeEditContext extends EventTarget {
   readonly text: string
   updateText:            (start: number, end: number, text: string) => void
   updateSelection:       (start: number, end: number) => void
   updateControlBounds:   (bounds: DOMRect) => void
   updateSelectionBounds: (bounds: DOMRect) => void
   updateCharacterBounds: (start: number, bounds: DOMRect[]) => void
}

interface SpikeTextUpdateEvent extends Event {
   updateRangeStart: number
   updateRangeEnd:   number
   text:             string
}

interface SpikeCharacterBoundsEvent extends Event {
   rangeStart: number
   rangeEnd:   number
}

export interface SpikeInputOptions {
   /** The canvas: a key pressed on it, or on nothing, while the input is mounted is the input's. */
   rootRef:  RefObject<HTMLElement | null>
   /** The caret's offset in the field's text, or null with no caret. */
   offset:   number | null
   /** The field's text in the model. */
   text:     string | null
   onSplice: (splice: TextSplice, timeStamp: number) => void
   onOffset: (offset: number) => void
   /** A key the input does not type itself; true when it was taken. `edit` applies a splice through the input. */
   onKey:    (event: globalThis.KeyboardEvent, edit: (splice: TextSplice) => void) => boolean
   /** The caret's rectangle on screen, where the input and an input method's window stand. */
   boundsOf: () => DOMRect | null
}

const EDIT_CONTEXT = (globalThis as { EditContext?: new () => SpikeEditContext }).EditContext

/** Whether this webview types through an EditContext. */
export const HAS_EDIT_CONTEXT = EDIT_CONTEXT !== undefined

// ########
// # HOOK #
// ########

export function useTypingSpikeInput({ rootRef, offset, text, onSplice, onOffset, onKey, boundsOf }: SpikeInputOptions) {
   const [element, setElement] = useState<HTMLElement | null>(null)
   const [editContext] = useState(() => (EDIT_CONTEXT === undefined ? null : new EDIT_CONTEXT()))
   const elementRef = useRef<HTMLElement | null>(null)
   const composingRef = useRef(false)
   // The field's text as the input holds it, which the next change is measured against.
   const mirroredRef = useRef('')
   const keyDownAtRef = useRef<number | null>(null)

   function attach(next: HTMLElement | null): void {
      elementRef.current = next
      setElement(next)
   }

   function focus(): void {
      elementRef.current?.focus({ preventScroll: true })
   }

   /** The origin of a change: the keydown that caused it, else the input event. */
   function originOf(timeStamp: number): number {
      const origin = keyDownAtRef.current ?? timeStamp
      keyDownAtRef.current = null
      return origin
   }

   function report(next: string, timeStamp: number): void {
      const splice = spliceBetween(mirroredRef.current, next)
      mirroredRef.current = next
      if (splice !== null) onSplice(splice, originOf(timeStamp))
   }

   /** Applies `splice` to the input's text and reports it as is: measured afresh, typing a letter before the same
    *  letter would read as typed after it. */
   function edit(splice: TextSplice): void {
      if (element === null) return
      const before = mirroredRef.current
      const caretAfter = splice.offset + splice.insert.length
      const next = before.slice(0, splice.offset) + splice.insert + before.slice(splice.offset + splice.deleteLength)
      if (element instanceof HTMLTextAreaElement) {
         element.value = next
         element.setSelectionRange(caretAfter, caretAfter)
      }
      editContext?.updateText(splice.offset, splice.offset + splice.deleteLength, splice.insert)
      editContext?.updateSelection(caretAfter, caretAfter)
      mirroredRef.current = next
      onSplice(splice, originOf(nowMs()))
   }

   /** Types `insert` at the caret through the same path as a key, for the driver. */
   function type(insert: string): void {
      if (offset !== null) edit({ offset, deleteLength: 0, insert })
   }

   function takeKey(event: globalThis.KeyboardEvent): boolean {
      keyDownAtRef.current ??= event.timeStamp
      const isTaken = onKey(event, edit)
      // A key that changed no text leaves no origin for the next change.
      if (isTaken) keyDownAtRef.current = null
      return isTaken
   }

   // The input follows the caret's field while no composition is open: its text, its selection, its focus.
   useEffect(() => {
      if (element === null || text === null || offset === null || composingRef.current) return
      if (mirroredRef.current !== text) {
         mirroredRef.current = text
         if (element instanceof HTMLTextAreaElement) element.value = text
         editContext?.updateText(0, editContext.text.length, text)
      }
      if (element instanceof HTMLTextAreaElement) element.setSelectionRange(offset, offset)
      editContext?.updateSelection(offset, offset)
      if (document.activeElement !== element) element.focus({ preventScroll: true })
   }, [element, editContext, text, offset])

   // The input stands where the caret is drawn, which moves when a page lands without any key.
   useEffect(() => {
      const bounds = boundsOf()
      if (element === null || bounds === null) return
      element.style.left = `${bounds.left}px`
      element.style.top = `${bounds.top}px`
      element.style.height = `${bounds.height}px`
      editContext?.updateControlBounds(bounds)
      editContext?.updateSelectionBounds(bounds)
   })

   const onTextUpdate = useEffectEvent((event: Event) => {
      if (composingRef.current || editContext === null) return
      const update = event as SpikeTextUpdateEvent
      mirroredRef.current = editContext.text
      onSplice({ offset: update.updateRangeStart, deleteLength: update.updateRangeEnd - update.updateRangeStart, insert: update.text }, originOf(event.timeStamp))
   })

   const onCompositionEnd = useEffectEvent((event: Event) => {
      composingRef.current = false
      if (editContext !== null) report(editContext.text, event.timeStamp)
   })

   const onCharacterBounds = useEffectEvent((event: Event) => {
      const { rangeStart, rangeEnd } = event as SpikeCharacterBoundsEvent
      const bounds = boundsOf() ?? element?.getBoundingClientRect()
      if (bounds !== undefined) editContext?.updateCharacterBounds(rangeStart, Array.from({ length: Math.max(0, rangeEnd - rangeStart) }, () => bounds))
   })

   useEffect(() => {
      if (element === null || editContext === null) return
      const host = element as HTMLElement & { editContext: SpikeEditContext | null }
      host.editContext = editContext
      const handleTextUpdate = (event: Event): void => onTextUpdate(event)
      const handleCompositionStart = (): void => { composingRef.current = true }
      const handleCompositionEnd = (event: Event): void => onCompositionEnd(event)
      const handleCharacterBounds = (event: Event): void => onCharacterBounds(event)
      editContext.addEventListener('textupdate', handleTextUpdate)
      editContext.addEventListener('compositionstart', handleCompositionStart)
      editContext.addEventListener('compositionend', handleCompositionEnd)
      editContext.addEventListener('characterboundsupdate', handleCharacterBounds)
      return () => {
         editContext.removeEventListener('textupdate', handleTextUpdate)
         editContext.removeEventListener('compositionstart', handleCompositionStart)
         editContext.removeEventListener('compositionend', handleCompositionEnd)
         editContext.removeEventListener('characterboundsupdate', handleCharacterBounds)
         // An EditContext belongs to one element at a time: the input mounted again for the next caret takes it.
         host.editContext = null
      }
   }, [element, editContext])

   // A key that lands on the canvas or on nothing (the focus lost to a click, a page swap) is the input's: it never
   // reaches the canvas's own keys, which would delete or nudge the selected block.
   const routeKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
      const target = event.target
      if (element === null || target === element || event.isComposing) return
      const root = rootRef.current
      const isLost = target === null || target === document.body || target === document.documentElement || (target instanceof Node && root !== null && root.contains(target))
      if (!isLost) return
      event.stopPropagation()
      event.preventDefault()
      focus()
      console.log(`[typing-spike] ${event.key} pressed off the input: routed back to it`)
      if (!takeKey(event) && isTypedKey(event)) type(event.key)
   })

   useEffect(() => {
      if (element === null) return
      const listener = (event: globalThis.KeyboardEvent): void => routeKey(event)
      window.addEventListener('keydown', listener, true)
      return () => window.removeEventListener('keydown', listener, true)
   }, [element])

   function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
      event.stopPropagation()
      keyDownAtRef.current ??= event.timeStamp
      if (event.nativeEvent.isComposing || composingRef.current) return
      if (takeKey(event.nativeEvent)) event.preventDefault()
   }

   const textareaProps = {
      onKeyDown,
      onInput:            (event: FormEvent<HTMLTextAreaElement>) => { if (!composingRef.current) report(event.currentTarget.value, event.timeStamp) },
      onCompositionStart: () => { composingRef.current = true },
      onCompositionEnd:   (event: CompositionEvent<HTMLTextAreaElement>) => {
         composingRef.current = false
         report(event.currentTarget.value, event.timeStamp)
      },
      onSelect:           (event: FormEvent<HTMLTextAreaElement>) => { if (!composingRef.current) onOffset(event.currentTarget.selectionStart) },
   }

   return { attach, onKeyDown, textareaProps, type, focus, isComposing: () => composingRef.current }
}
