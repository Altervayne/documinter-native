/*
 * The compact paper field of a settings panel: a trigger showing the page's silhouette, its paper's name and its
 * size, opening the paper cards in a popover right-aligned to it, over the page. Enter, Space or Down opens it with
 * the focus on the chosen card; a pick closes it. Escape, or a press outside, closes it; Escape gives the focus back
 * to the trigger, as a pick of a catalog paper does. Custom closes it and leaves the focus to the host, which shows
 * Width and Height under the trigger.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { ChevronDown } from 'lucide-react'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'
import { useViewportClampedPosition } from '../../hooks/useViewportClampedPosition'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { formatSize } from '../../lib/lengthUnits'
import { pageSizeMm, paperChoiceIdOf, paperChoiceName } from '../../lib/typst/paperCatalog'

// -- Component Imports --
import { PaperCardGrid } from './PaperCardGrid'
import { PaperSheet } from './PaperSheet'

// -- Type Imports --
import type { PageShape, PaperChoiceId } from '../../lib/typst/paperCatalog'

// -- Style Imports --
import './paperCards.css'

// #########
// # TYPES #
// #########

interface PaperPickerProps {
   page:      PageShape
   onPick:    (id: PaperChoiceId) => void
   ariaLabel: string
}

// #############
// # CONSTANTS #
// #############

const POPOVER_WIDTH_PX = 600
const POPOVER_GAP_PX = 6

const OPEN_KEYS: ReadonlySet<string> = new Set(['ArrowDown', 'ArrowUp', 'Enter', ' '])

// #############
// # COMPONENT #
// #############

export function PaperPicker({ page, onPick, ariaLabel }: PaperPickerProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const triggerRef = useRef<HTMLButtonElement>(null)
   const size = pageSizeMm(page)
   const sizeText = formatSize(size.width, size.height, lengthFormat)
   const isOpen = anchorRect !== null

   function open(): void {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (rect === undefined) return
      // Right-aligned to the trigger, a small gap under it.
      setAnchorRect(new DOMRect(rect.right - POPOVER_WIDTH_PX, rect.top, POPOVER_WIDTH_PX, rect.height + POPOVER_GAP_PX))
   }

   function close(returnFocus: boolean): void {
      setAnchorRect(null)
      if (returnFocus) triggerRef.current?.focus()
   }

   function pick(id: PaperChoiceId): void {
      close(id !== 'custom')
      onPick(id)
   }

   function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
      if (!isOpen && OPEN_KEYS.has(event.key)) {
         event.preventDefault()
         open()
      } else if (isOpen && event.key === 'Escape') {
         event.preventDefault()
         close(true)
      }
   }

   return (
      <>
         <button
            ref={triggerRef}
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-label={`${ariaLabel}: ${paperChoiceName(paperChoiceIdOf(page.paper), t)}, ${sizeText}`}
            className="paper-trigger"
            onClick={() => { if (isOpen) close(true); else open() }}
            onKeyDown={handleKeyDown}
         >
            <span className="paper-trigger-art"><PaperSheet size={size} scale={18} /></span>
            <span className="paper-trigger-label">{paperChoiceName(paperChoiceIdOf(page.paper), t)}</span>
            <span className="paper-trigger-detail">{sizeText}</span>
            <ChevronDown size={13} aria-hidden="true" className="paper-trigger-chevron" />
         </button>
         {anchorRect !== null && (
            <PaperPopover anchorRect={anchorRect} triggerRef={triggerRef} onClose={close}>
               <PaperCardGrid page={page} onPick={pick} ariaLabel={ariaLabel} onEscape={() => close(true)} autoFocus />
            </PaperPopover>
         )}
      </>
   )
}

// ###########
// # POPOVER #
// ###########

interface PaperPopoverProps {
   anchorRect: DOMRect
   triggerRef: RefObject<HTMLButtonElement | null>
   onClose:    (returnFocus: boolean) => void
   children:   ReactNode
}

function PaperPopover({ anchorRect, triggerRef, onClose, children }: PaperPopoverProps) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })

   // A press outside closes it (the trigger toggles itself), as does an outside scroll, which would leave the fixed
   // popover detached from its trigger.
   useEffect(() => {
      function isInside(target: EventTarget | null): boolean {
         return target instanceof Node && (ref.current?.contains(target) === true || triggerRef.current?.contains(target) === true)
      }
      function handlePointerDown(event: PointerEvent): void {
         if (!isInside(event.target)) onClose(false)
      }
      function handleScroll(event: Event): void {
         if (!isInside(event.target)) onClose(false)
      }
      document.addEventListener('pointerdown', handlePointerDown)
      window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
      return () => {
         document.removeEventListener('pointerdown', handlePointerDown)
         window.removeEventListener('scroll', handleScroll, { capture: true })
      }
   }, [onClose, ref, triggerRef])

   // The focus moving to something else on the page closes it, leaving the focus there. The window losing the
   // focus keeps it open.
   function handleBlur(event: FocusEvent<HTMLDivElement>): void {
      const next = event.relatedTarget
      if (!(next instanceof Node) || event.currentTarget.contains(next) || triggerRef.current?.contains(next) === true) return
      onClose(false)
   }

   return createPortal(
      <div ref={ref} className="paper-popover shadow-xl" style={{ top, left }} onBlur={handleBlur}>
         {children}
      </div>,
      document.body,
   )
}
