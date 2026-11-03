/*
 * The popover a Ctrl+click on stacked items opens: what lies under the pointer, front to back under its group heads,
 * each row with its icon (a dot in a shape's color), name, muted chips and the digit that picks it. The first row is
 * what a plain click selects. Up and Down, Enter, Escape and the digits 1 to 9 drive it; the row under the pointer or
 * the arrows rings its item on the page. A press or a scroll outside closes it.
 */

// -- React Imports --
import { Fragment, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Layers } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { candidateChipLabels, candidateGroupHead, candidateLabel } from '../lib/typst/candidateWords'

// -- Component Imports --
import { TypstCandidateIcon } from '../atoms/TypstCandidateIcon'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'
import type { SelectionPickerRequest } from '../hooks/useTypstSelectionPicker'

// #########
// # TYPES #
// #########

interface TypstSelectionPickerProps {
   request: SelectionPickerRequest
   onPick:  (candidate: SelectionCandidate) => void
   /** Rings a node on the page while its row is lit; null clears it. */
   onRing:  (nodeId: NodeId | null) => void
   onClose: () => void
}

// #############
// # CONSTANTS #
// #############

const ICON_SIZE = 13

// About eight rows, then the list scrolls.
const LIST_MAX_HEIGHT_PX = 296

const KEY_CLASS = 'inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded border border-border bg-control px-1 font-mono text-[10px] leading-none text-muted'

const CHIP_CLASS = 'inline-flex h-4 shrink-0 items-center rounded-full border border-border px-1.5 text-[10px] leading-[14px] font-medium whitespace-nowrap text-muted'

// ###########
// # HELPERS #
// ###########

/** The digit 1 to 9 a key press types, read by its place so a layout whose digit row types symbols still works. */
function digitOf(event: KeyboardEvent): number | null {
   const byPlace = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)
   if (byPlace !== null) return Number(byPlace[1])
   return /^[1-9]$/.test(event.key) ? Number(event.key) : null
}

function Key({ children }: { children: ReactNode }) {
   return <kbd className={KEY_CLASS}>{children}</kbd>
}

// #############
// # COMPONENT #
// #############

export function TypstSelectionPicker({ request, onPick, onRing, onClose }: TypstSelectionPickerProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'point', x: request.x, y: request.y })
   const listRef = useRef<HTMLDivElement>(null)
   const [lit, setLit] = useState(0)
   const { candidates } = request

   const ring = useEffectEvent(onRing)
   useEffect(() => {
      const candidate = candidates[lit]
      ring(candidate?.kind === 'node' ? candidate.nodeId : null)
      return () => ring(null)
   }, [candidates, lit])

   // The lit row stays inside the scrolled list.
   useEffect(() => {
      const list = listRef.current
      const row = list?.querySelector<HTMLElement>(`[data-candidate-index="${lit}"]`)
      if (list === null || list === undefined || row === null || row === undefined) return
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
      else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
   }, [lit])

   const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
      const count = candidates.length
      const digit = digitOf(event)
      if (event.key === 'ArrowDown') setLit(current => (current + 1) % count)
      else if (event.key === 'ArrowUp') setLit(current => (current + count - 1) % count)
      else if (event.key === 'Enter') onPick(candidates[lit])
      else if (event.key === 'Escape') onClose()
      else if (digit !== null) {
         if (digit <= count) onPick(candidates[digit - 1])
      } else return
      event.preventDefault()
      event.stopPropagation()
   })

   const handlePointerDown = useEffectEvent((event: PointerEvent) => {
      if (!(event.target instanceof Node) || ref.current?.contains(event.target) !== true) onClose()
   })

   const handleScroll = useEffectEvent((event: Event) => {
      if (!(event.target instanceof Node) || ref.current?.contains(event.target) !== true) onClose()
   })

   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void { handleKeyDown(event) }
      function onPointerDown(event: PointerEvent): void { handlePointerDown(event) }
      function onScroll(event: Event): void { handleScroll(event) }
      window.addEventListener('keydown', onKeyDown, true)
      document.addEventListener('pointerdown', onPointerDown)
      window.addEventListener('scroll', onScroll, { capture: true, passive: true })
      return () => {
         window.removeEventListener('keydown', onKeyDown, true)
         document.removeEventListener('pointerdown', onPointerDown)
         window.removeEventListener('scroll', onScroll, { capture: true })
      }
   }, [])

   return createPortal(
      <div
         ref={ref}
         data-selection-picker=""
         className="fixed z-[9999] w-[316px] max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-border bg-raised py-1 shadow-xl"
         style={{ top, left, maxHeight: `calc(100vh - ${2 * DEFAULT_MARGIN}px)`, animation: 'menu-in 120ms ease-out both', transformOrigin: '0% 0%' }}
      >
         <div data-picker-title="" className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-border px-3 pt-2 pb-1.5 text-xs font-semibold text-text select-none">
            <span className="flex shrink-0 text-muted"><Layers size={ICON_SIZE} aria-hidden="true" /></span>
            <span>{t.typstMenuSelect}</span>
            <span className="basis-full pl-[22px] text-[11px] font-normal text-muted">{t.typstPickerCount.replace('{count}', String(candidates.length))}</span>
         </div>
         <div ref={listRef} role="listbox" aria-label={t.typstMenuSelect} className="relative overflow-y-auto" style={{ maxHeight: LIST_MAX_HEIGHT_PX }}>
            {candidates.map((candidate, index) => {
               const chips = candidateChipLabels(candidate, t)
               const isLit = index === lit
               return (
                  <Fragment key={`${candidate.kind}:${index}`}>
                     {(index === 0 || candidates[index - 1].group !== candidate.group) && (
                        <div data-picker-head="" className="px-3 pt-2 pb-1 text-[0.6rem] leading-tight font-semibold tracking-wider text-muted uppercase select-none">
                           {candidateGroupHead(candidate.group, t)}
                        </div>
                     )}
                     <button
                        type="button"
                        role="option"
                        aria-selected={isLit}
                        data-candidate-index={index}
                        className={clsx('flex w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left text-xs', isLit ? 'bg-hover text-text' : 'text-text/75')}
                        onPointerEnter={() => setLit(index)}
                        onClick={() => onPick(candidate)}
                     >
                        <span className="flex shrink-0 text-muted"><TypstCandidateIcon candidate={candidate} size={ICON_SIZE} /></span>
                        <span className="min-w-0 truncate">{candidateLabel(candidate, t, format)}</span>
                        {chips.map((chip, chipIndex) => (
                           <span key={chip} className={clsx(CHIP_CLASS, chipIndex === 0 ? 'ml-auto' : '-ml-1')}>{chip}</span>
                        ))}
                        {index < 9 && <span className={chips.length === 0 ? 'ml-auto' : ''}><Key>{index + 1}</Key></span>}
                     </button>
                  </Fragment>
               )
            })}
         </div>
         <div data-picker-footer="" className="mt-1 flex items-center gap-1 border-t border-border px-3 pt-1.5 pb-1 text-[11px] whitespace-nowrap text-muted select-none">
            <Key>{t.keyUp}</Key>
            <Key>{t.keyDown}</Key>
            <Key>{t.keyEnter}</Key>
            <span>{t.typstPickerChoose}</span>
            <Key>{t.keyEscape}</Key>
            <span>{t.typstPickerClose}</span>
            <span className="flex-1" />
            <Key>1-9</Key>
         </div>
      </div>,
      document.body,
   )
}
