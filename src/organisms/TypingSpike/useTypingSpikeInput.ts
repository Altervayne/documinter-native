/*
 * The typing spike's input: an EditContext on a focusable element when the webview has one, else a hidden textarea,
 * either kept at the caret so an input method opens its window there. It mirrors the caret's field and reports each
 * change as one splice of the field's text; a composition reports nothing until it ends. Every key stops at the input,
 * so no canvas shortcut runs while typing.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { CompositionEvent, FormEvent, KeyboardEvent } from 'react'

// -- Lib Imports --
import { nowMs } from '../../lib/typst/perfTrace'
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
   /** The caret's offset in the field's text, or null with no caret. */
   offset:   number | null
   /** The field's text in the model. */
   text:     string | null
   onSplice: (splice: TextSplice, timeStamp: number) => void
   onOffset: (offset: number) => void
   onEscape: () => void
}

const EDIT_CONTEXT = (globalThis as { EditContext?: new () => SpikeEditContext }).EditContext

/** Whether this webview types through an EditContext. */
export const HAS_EDIT_CONTEXT = EDIT_CONTEXT !== undefined

// ########
// # HOOK #
// ########

export function useTypingSpikeInput({ offset, text, onSplice, onOffset, onEscape }: SpikeInputOptions) {
   const [element, setElement] = useState<HTMLElement | null>(null)
   const [editContext] = useState(() => (EDIT_CONTEXT === undefined ? null : new EDIT_CONTEXT()))
   const composingRef = useRef(false)
   // The field's text as the input holds it, which the next change is measured against.
   const mirroredRef = useRef('')
   const keyDownAtRef = useRef<number | null>(null)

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
      if (editContext !== null) {
         const bounds = element.getBoundingClientRect()
         editContext.updateControlBounds(bounds)
         editContext.updateSelectionBounds(bounds)
      }
      if (document.activeElement !== element) element.focus({ preventScroll: true })
   }, [element, editContext, text, offset])

   useEffect(() => {
      if (element === null || editContext === null) return
      const host = element as HTMLElement & { editContext: SpikeEditContext | null }
      host.editContext = editContext
      const onTextUpdate = (event: Event): void => {
         if (composingRef.current) return
         const update = event as SpikeTextUpdateEvent
         mirroredRef.current = editContext.text
         onSplice({ offset: update.updateRangeStart, deleteLength: update.updateRangeEnd - update.updateRangeStart, insert: update.text }, originOf(event.timeStamp))
      }
      const onCompositionStart = (): void => { composingRef.current = true }
      const onCompositionEnd = (event: Event): void => {
         composingRef.current = false
         report(editContext.text, event.timeStamp)
      }
      const onCharacterBounds = (event: Event): void => {
         const { rangeStart, rangeEnd } = event as SpikeCharacterBoundsEvent
         const bounds = element.getBoundingClientRect()
         editContext.updateCharacterBounds(rangeStart, Array.from({ length: Math.max(0, rangeEnd - rangeStart) }, () => bounds))
      }
      editContext.addEventListener('textupdate', onTextUpdate)
      editContext.addEventListener('compositionstart', onCompositionStart)
      editContext.addEventListener('compositionend', onCompositionEnd)
      editContext.addEventListener('characterboundsupdate', onCharacterBounds)
      return () => {
         editContext.removeEventListener('textupdate', onTextUpdate)
         editContext.removeEventListener('compositionstart', onCompositionStart)
         editContext.removeEventListener('compositionend', onCompositionEnd)
         editContext.removeEventListener('characterboundsupdate', onCharacterBounds)
      }
   })

   function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
      event.stopPropagation()
      keyDownAtRef.current ??= event.timeStamp
      if (event.key === 'Escape') onEscape()
      // Enter breaks the line inside the field; inside a composition it is the input method's.
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && !composingRef.current) {
         event.preventDefault()
         type('\n')
      }
      // An EditContext moves no caret itself.
      if (editContext !== null && offset !== null && text !== null && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
         event.preventDefault()
         const step = event.key === 'ArrowLeft' ? -1 : 1
         onOffset(Math.max(0, Math.min(text.length, offset + step)))
      }
   }

   /** Types `insert` at the caret through the same path as a key, for the driver. */
   function type(insert: string): void {
      if (offset === null || element === null) return
      const next = mirroredRef.current.slice(0, offset) + insert + mirroredRef.current.slice(offset)
      if (element instanceof HTMLTextAreaElement) {
         element.value = next
         element.setSelectionRange(offset + insert.length, offset + insert.length)
      }
      editContext?.updateText(offset, offset, insert)
      report(next, nowMs())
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

   return { attach: setElement, onKeyDown, textareaProps, type, focus: () => element?.focus({ preventScroll: true }), isComposing: () => composingRef.current }
}
