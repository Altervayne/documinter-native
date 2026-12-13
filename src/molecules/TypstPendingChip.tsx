/*
 * The pending chip: under the caret line, in chrome type, what the writer typed that the shown page does not carry
 * yet, with an open composition's preedit underlined after it. It shows once the oldest pending key is old enough
 * (pendingText.ts) and only for text the echo is not drawing on the page. While it shows, the compile status reads
 * "Compiling..." (the progress store's isTypingBehind).
 */

// -- React Imports --
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Hook / Context Imports --
import { liveFieldOf, textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { useLang } from '../contexts/LangContext'
import type { CompileProgressStore } from '../hooks/useTypstCompile'

// -- Utils Imports --
import { advancePending, chipTextOf, IDLE_PENDING_CLOCK, pendingTextOf } from '../lib/typst/pendingText'

// -- Type Imports --
import type { EchoLayer } from '../organisms/EchoSpike/echoLayer'
import type { EchoCaret, EchoCaretSource } from '../lib/typst/echoSpike/echoPlan'
import type { PageHostStore } from '../lib/typst/pageHosts'

// #########
// # TYPES #
// #########

interface TypstPendingChipProps {
   store:     TextCaretStore
   field:     EditedField
   /** The drawn pages the chip can go on. */
   hosts:     PageHostStore
   /** The echo layer, null with the echo off. */
   echo?:     EchoLayer | null
   /** The compile's progress, told while the chip shows. */
   progress?: CompileProgressStore | null
}

// #############
// # CONSTANTS #
// #############

const NO_ECHO: EchoCaretSource = { caret: () => null, subscribe: () => () => {} }

/** Space between the caret's line and the chip, in CSS pixels. */
const CHIP_GAP_PX = 6

// #############
// # COMPONENT #
// #############

export function TypstPendingChip({ store, field, hosts, echo = null, progress = null }: TypstPendingChipProps) {
   const { t } = useLang()
   const echoSource = echo ?? NO_ECHO
   const echoCaret: EchoCaret | null = useSyncExternalStore(echoSource.subscribe, echoSource.caret, echoSource.caret)
   const caretState = useTextCaretState(store)
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const live = liveFieldOf(field, caretState)
   const view = textCaretView(field, caretState, echoCaret)
   // Text the echo draws on the page is not pending to the eye.
   const isDrawn = echo?.covers(`${live.target.nodeId}|${live.key}`, live.modelText) ?? false
   const pending = isDrawn ? '' : pendingTextOf(live.shownText, live.modelText)
   const preedit = caretState?.preedit ?? ''

   const clockRef = useRef(IDLE_PENDING_CLOCK)
   const [isAged, setAged] = useState(false)
   useEffect(() => {
      let timer: ReturnType<typeof setTimeout> | null = null
      const look = (): void => {
         const step = advancePending(clockRef.current, pending, performance.now())
         clockRef.current = step.clock
         setAged(step.isShown)
         timer = step.recheckInMs === null ? null : setTimeout(look, Math.max(0, step.recheckInMs))
      }
      look()
      return () => {
         if (timer !== null) clearTimeout(timer)
      }
   }, [pending])

   const isBehind = isAged && pending !== ''
   useEffect(() => {
      if (progress === null) return
      progress.set({ ...progress.get(), isTypingBehind: isBehind })
      return () => progress.set({ ...progress.get(), isTypingBehind: false })
   }, [isBehind, progress])

   const caret = view.caret
   const host = caret === null ? undefined : pageHosts.get(caret.page)
   const isShown = (isBehind || preedit !== '') && caret !== null && host !== undefined
   if (!isShown) return null
   const shownText = chipTextOf(isAged ? pending : '')
   return createPortal(
      <div
         role="status"
         title={t.typstPendingTitle}
         className="pointer-events-none absolute z-[31] flex h-6 max-w-[300px] items-center gap-1.5 whitespace-pre rounded-md bg-raised px-2 text-[13px] text-text shadow-lg"
         style={{ left: caret.x * host.scale - 8, top: (caret.top + caret.height) * host.scale + CHIP_GAP_PX }}
      >
         <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow" />
         {shownText.isCut && <span className="text-muted">...</span>}
         <span>{shownText.text}</span>
         {preedit !== '' && <u className="decoration-current decoration-1 underline-offset-[3px]">{preedit}</u>}
      </div>,
      host.element,
   )
}
