/*
 * The page's text input: one hidden element for the whole canvas, outside the page images, so a page swap never takes
 * the focus off it. It holds the focus while text is typed on the page and sits on the caret, where the system
 * places an IME window. Where the webview has an EditContext it is an element carrying one, else a textarea; what it
 * receives becomes edits of the field (useTypstTextInput.ts).
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'
import type { RefObject } from 'react'

// -- Hook Imports --
import { HAS_EDIT_CONTEXT, useTypstTextInput } from '../hooks/useTypstTextInput'
import type { EditedField, TextCaretStore } from '../hooks/useTypstTextEditing'
import type { EchoLayer } from '../organisms/EchoSpike/echoLayer'

// -- Utils Imports --
import { PAGE_TEXT_INPUT_ATTRIBUTE } from '../lib/typst/canvasShortcuts'

// #########
// # TYPES #
// #########

interface TypstTextInputProps {
   store:       TextCaretStore
   field:       EditedField | null
   inputRef:    RefObject<HTMLElement | null>
   /** The scrolling canvas column, which holds the caret and takes the focus back when typing ends. */
   canvasRef:   RefObject<HTMLDivElement | null>
   /** The open tab's key. */
   documentKey: string
   /** The echo spike's layer, null with the spike off. */
   echo?:       EchoLayer | null
   /** Typed text the field picker takes instead of the field. */
   takeText?:   (text: string) => boolean
}

// #############
// # CONSTANTS #
// #############

const INPUT_CLASS = 'pointer-events-none fixed left-0 top-0 h-4 w-px resize-none overflow-hidden border-0 bg-transparent p-0 opacity-0 outline-none'

// #############
// # COMPONENT #
// #############

export function TypstTextInput({ store, field, inputRef, canvasRef, documentKey, echo = null, takeText }: TypstTextInputProps) {
   const { reposition } = useTypstTextInput({ store, field, inputRef, canvasRef, documentKey, echo, takeText })
   const isActive = field !== null

   const onScroll = useEffectEvent(() => reposition())
   useEffect(() => {
      const canvas = canvasRef.current
      if (!isActive || canvas === null) return
      const listener = (): void => onScroll()
      canvas.addEventListener('scroll', listener, { passive: true })
      return () => canvas.removeEventListener('scroll', listener)
   }, [isActive, canvasRef])

   // The input takes the focus when typing starts, and gives it back to the canvas when typing ends, so the canvas
   // keys reach their handler again.
   useEffect(() => {
      const input = inputRef.current
      if (input === null) return
      if (isActive) input.focus({ preventScroll: true })
      else if (input.ownerDocument.activeElement === input) canvasRef.current?.focus({ preventScroll: true })
   }, [isActive, inputRef, canvasRef])

   const attach = (element: HTMLElement | null): void => {
      inputRef.current = element
   }
   const marker = { [PAGE_TEXT_INPUT_ATTRIBUTE]: '' }
   // An EditContext takes no textarea; its element is a text box to the canvas keys, as the textarea is.
   return HAS_EDIT_CONTEXT ? (
      <div ref={attach} {...marker} role="textbox" tabIndex={-1} aria-hidden="true" className={INPUT_CLASS} />
   ) : (
      <textarea ref={attach} {...marker} tabIndex={-1} rows={1} aria-hidden="true" spellCheck={false} autoComplete="off" className={INPUT_CLASS} />
   )
}
