/*
 * The caret of text typed on the page: one layer for the whole canvas, drawn into the page the caret is on at that
 * page's pt->px scale (pageHosts.ts), so it follows the zoom and the scroll and no other page renders when it moves.
 * It blinks by a CSS animation alone, at the platform's rate; every move remounts it, which shows it solid for half
 * a period, and it stays solid while the model holds text the shown page does not print yet. Its height is its
 * line's. The page it is on is the priority page, which the live compile renders in its own call. While an echo of the
 * typed text stands, the caret is drawn after it, where the echo puts it.
 */

// -- React Imports --
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Hook Imports --
import { textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'

// -- Utils Imports --
import { priorityPageOf, setPriorityPage } from '../lib/typst/priorityPage'

// -- Type Imports --
import type { EchoCaret, EchoCaretSource } from '../lib/typst/echoSpike/echoPlan'
import type { PageHostStore } from '../lib/typst/pageHosts'

// #########
// # TYPES #
// #########

interface TypstCaretProps {
   store: TextCaretStore
   field: EditedField
   /** The drawn pages the caret can go on. */
   hosts: PageHostStore
   /** The echo's caret, null with the echo off. */
   echo?: EchoCaretSource | null
}

/** 'blink' at rest, 'solid' while the page lags the model, 'hidden' under a selection. */
export type CaretLook = 'blink' | 'solid' | 'hidden'

// #############
// # CONSTANTS #
// #############

// Windows' default caret blink: 530 ms shown, 530 ms hidden.
const BLINK_CLASS = 'animate-[typst-caret-blink_1060ms_step-end_infinite]'

const NO_ECHO: EchoCaretSource = { caret: () => null, subscribe: () => () => {} }

// #############
// # COMPONENT #
// #############

export function TypstCaret({ store, field, hosts, echo }: TypstCaretProps) {
   const echoSource = echo ?? NO_ECHO
   const echoCaret: EchoCaret | null = useSyncExternalStore(echoSource.subscribe, echoSource.caret, echoSource.caret)
   const view = textCaretView(field, useTextCaretState(store), echoCaret)
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const caret = view.caret
   const host = caret === null ? undefined : pageHosts.get(caret.page)
   const hostElement = host?.element ?? null
   const scale = host?.scale ?? 0

   useLayoutEffect(() => {
      if (hostElement === null) return
      setPriorityPage(priorityPageOf(hostElement))
      return () => setPriorityPage(null)
   }, [hostElement, scale])

   if (caret === null || host === undefined) return null
   const look: CaretLook = view.selection.length > 0 ? 'hidden' : view.isPending ? 'solid' : 'blink'
   return createPortal(
      <div
         key={view.serial}
         aria-hidden="true"
         data-typst-caret=""
         data-caret-look={look}
         className={`pointer-events-none absolute z-30 -ml-[0.75px] w-[1.5px] bg-accent-fill ${look === 'hidden' ? 'opacity-0' : look === 'blink' ? BLINK_CLASS : ''}`}
         style={{ left: caret.x * scale, top: caret.top * scale, height: caret.height * scale }}
      />,
      host.element,
   )
}
