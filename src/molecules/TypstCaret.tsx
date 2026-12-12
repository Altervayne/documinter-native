/*
 * The caret of text typed on the page, drawn on its own page at the page's pt->px scale, so it follows the zoom and
 * the scroll. It blinks by a CSS animation alone, at the platform's rate; every move remounts it, which shows it
 * solid for half a period, and it stays solid while the model holds text the shown page does not print yet. Its
 * height is its line's. The page it is on is the priority page, which the live compile renders in its own call.
 */

// -- React Imports --
import { useLayoutEffect, useRef } from 'react'

// -- Hook Imports --
import { textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'

// -- Utils Imports --
import { priorityPageOf, setPriorityPage } from '../lib/typst/priorityPage'

// #########
// # TYPES #
// #########

interface TypstCaretProps {
   store:     TextCaretStore
   field:     EditedField
   pageIndex: number
   scale:     number
}

/** 'blink' at rest, 'solid' while the page lags the model, 'hidden' under a selection. */
export type CaretLook = 'blink' | 'solid' | 'hidden'

// #############
// # CONSTANTS #
// #############

// Windows' default caret blink: 530 ms shown, 530 ms hidden.
const BLINK_CLASS = 'animate-[typst-caret-blink_1060ms_step-end_infinite]'

// #############
// # COMPONENT #
// #############

export function TypstCaret({ store, field, pageIndex, scale }: TypstCaretProps) {
   const view = textCaretView(field, useTextCaretState(store))
   const caretRef = useRef<HTMLDivElement>(null)
   const caret = view.caret !== null && view.caret.page === pageIndex ? view.caret : null
   const isShown = caret !== null

   useLayoutEffect(() => {
      if (!isShown) return
      setPriorityPage(priorityPageOf(caretRef.current?.closest<HTMLElement>('[data-page-index]') ?? null))
      return () => setPriorityPage(null)
   }, [isShown, scale])

   if (caret === null) return null
   const look: CaretLook = view.selection.length > 0 ? 'hidden' : view.isPending ? 'solid' : 'blink'
   return (
      <div
         key={view.serial}
         ref={caretRef}
         aria-hidden="true"
         data-typst-caret=""
         data-caret-look={look}
         className={`pointer-events-none absolute z-30 -ml-[0.75px] w-[1.5px] bg-accent-fill ${look === 'hidden' ? 'opacity-0' : look === 'blink' ? BLINK_CLASS : ''}`}
         style={{ left: caret.x * scale, top: caret.top * scale, height: caret.height * scale }}
      />
   )
}
