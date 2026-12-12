/*
 * The page's text input: one hidden element for the whole canvas, outside the page images, so a page swap never takes
 * the focus off it. It holds the focus while text is typed on the page and sits on the caret, where the system
 * places an IME window. It takes no text itself: what it receives is cleared.
 */

// -- React Imports --
import { useEffect, useLayoutEffect } from 'react'
import type { RefObject } from 'react'

// -- Hook Imports --
import { useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'

// -- Utils Imports --
import { PAGE_TEXT_INPUT_ATTRIBUTE } from '../lib/typst/canvasShortcuts'

// #########
// # TYPES #
// #########

interface TypstTextInputProps {
   store:     TextCaretStore
   field:     EditedField | null
   inputRef:  RefObject<HTMLTextAreaElement | null>
   /** The scrolling canvas column, which holds the caret and takes the focus back when typing ends. */
   canvasRef: RefObject<HTMLDivElement | null>
}

// ###########
// # HELPERS #
// ###########

/** Puts the input over the drawn caret, in viewport pixels. */
function placeOnCaret(input: HTMLTextAreaElement | null, canvas: HTMLElement | null): void {
   const caret = canvas?.querySelector<HTMLElement>('[data-typst-caret]')
   if (input === null || caret === null || caret === undefined) return
   const rect = caret.getBoundingClientRect()
   input.style.left = `${rect.left}px`
   input.style.top = `${rect.top}px`
   input.style.height = `${Math.max(rect.height, 1)}px`
}

// #############
// # COMPONENT #
// #############

export function TypstTextInput({ store, field, inputRef, canvasRef }: TypstTextInputProps) {
   const caretState = useTextCaretState(store)
   const isActive = field !== null

   useLayoutEffect(() => placeOnCaret(inputRef.current, canvasRef.current), [caretState, field, inputRef, canvasRef])

   useEffect(() => {
      const canvas = canvasRef.current
      if (!isActive || canvas === null) return
      const onScroll = (): void => placeOnCaret(inputRef.current, canvas)
      canvas.addEventListener('scroll', onScroll, { passive: true })
      return () => canvas.removeEventListener('scroll', onScroll)
   }, [isActive, inputRef, canvasRef])

   // The input takes the focus when typing starts, and gives it back to the canvas when typing ends, so the canvas
   // keys reach their handler again.
   useEffect(() => {
      const input = inputRef.current
      if (input === null) return
      if (isActive) input.focus({ preventScroll: true })
      else if (input.ownerDocument.activeElement === input) canvasRef.current?.focus({ preventScroll: true })
   }, [isActive, inputRef, canvasRef])

   return (
      <textarea
         ref={inputRef}
         {...{ [PAGE_TEXT_INPUT_ATTRIBUTE]: '' }}
         tabIndex={-1}
         rows={1}
         aria-hidden="true"
         spellCheck={false}
         autoComplete="off"
         onInput={event => { event.currentTarget.value = '' }}
         className="pointer-events-none fixed left-0 top-0 h-4 w-px resize-none overflow-hidden border-0 bg-transparent p-0 opacity-0 outline-none"
      />
   )
}
