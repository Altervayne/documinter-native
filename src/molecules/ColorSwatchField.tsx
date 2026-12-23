// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

// -- Library Imports --
import { ColorPicker } from 'react-piqua-color'

// -- Hook Imports --
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// #########
// # TYPES #
// #########

interface ColorSwatchFieldProps {
   /** Shown in the swatch, and the value the picker opens on. */
   value: string
   /** Heading shown atop the popover. */
   title: string
   ariaLabel: string
   /** Apply a picked hex; fires live while dragging/typing in the picker, unless `commitsOnRelease`. */
   onChange: (hex: string) => void
   /** Fires `onChange` once per choice: on a swatch, at the end of a drag, on Enter or blur of the hex, or on closing. */
   commitsOnRelease?: boolean
   /** A choice of the field's own above the picker; `close` closes the popover. */
   lead?: (close: () => void) => ReactNode
   /** Clear an override back to its fallback default. Omit to hide the reset row, for a field with no
    *  fallback to revert to (the image-markup stroke/fill/text colors). */
   onReset?: () => void
   /** Required whenever `onReset` is supplied. */
   resetLabel?: string
   /** Appended after the shared `color-swatch-btn` base class. */
   className?: string
   /** Draws the swatch muted: `value` is the color the field falls back to, not one set on it. */
   following?: boolean
   disabled?: boolean
   /** A button of another shape in place of the swatch, with no click of its own: the field opens and closes the
    *  popover at it. The focus may stay outside the popover then, so Escape closes it from anywhere. */
   trigger?: (isOpen: boolean) => ReactNode
   /** A row of colors to pick from under the picker. */
   swatches?: string[]
   /** The row's label, in the app's language. */
   swatchesLabel?: string
   /** Adds the picker's opacity slider, and an eight-digit hex for a color that carries its own alpha. */
   alpha?: boolean
}

// #############
// # CONSTANTS #
// #############

// What shows through a swatch whose color is partly transparent: a fixed light checkerboard in both themes.
const SWATCH_CHECKER = 'repeating-conic-gradient(#c8cbd1 0 25%, #ffffff 0 50%) 0 0 / 8px 8px'

// #############
// # COMPONENT #
// #############

/**
 * A swatch button that opens the app ColorPicker in a floating, portaled, viewport-clamped popover.
 * Backs the diagram inspector's `ColorRow` and the image-markup editor's stroke/fill/text controls.
 * Unlike the graph/meta-field popovers the reset row here is optional (pass `onReset` only when the
 * field can fall back to something).
 */
export function ColorSwatchField({ value, title, ariaLabel, onChange, onReset, resetLabel, className, following, disabled, swatches, swatchesLabel, alpha, commitsOnRelease, lead, trigger }: ColorSwatchFieldProps) {
   const [isOpen, setIsOpen]         = useState(false)
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const triggerRef = useRef<HTMLButtonElement>(null)
   // The color being dragged. The ref is the truth: the picker changes and commits a swatch in one task.
   const [draft, setDraft] = useState<string | null>(null)
   const pending = useRef<string | null>(null)
   const shown = draft ?? value

   function hold(hex: string | null): void {
      pending.current = hex
      setDraft(hex)
   }

   // The picker also reports a commit when a slider is only left; nothing is pending then.
   function release(): void {
      const hex = pending.current
      if (hex === null) return
      hold(null)
      if (hex.toLowerCase() !== value.toLowerCase()) onChange(hex)
   }

   function close(): void {
      release()
      setIsOpen(false)
   }

   function toggle(button: HTMLElement | null): void {
      if (isOpen) {
         close()
         return
      }
      setAnchorRect(button?.getBoundingClientRect() ?? null)
      setIsOpen(true)
   }

   return (
      <>
         {trigger !== undefined ? (
            <span className="contents" data-color-swatch-trigger onClick={event => toggle(event.currentTarget.firstElementChild as HTMLElement | null)}>
               {trigger(isOpen)}
            </span>
         ) : (
            <button
               type="button"
               ref={triggerRef}
               className={className ? `color-swatch-btn ${className}` : 'color-swatch-btn'}
               data-color-swatch-trigger
               data-following={following ? '' : undefined}
               disabled={disabled}
               style={{ background: alpha === true && shown !== 'transparent' ? `linear-gradient(${shown}, ${shown}), ${SWATCH_CHECKER}` : shown }}
               aria-label={ariaLabel}
               title={ariaLabel}
               onClick={() => toggle(triggerRef.current)}
            />
         )}
         {isOpen && anchorRect && (
            <ColorSwatchPopover
               anchorRect={anchorRect}
               value={shown}
               title={title}
               resetLabel={resetLabel}
               onPick={commitsOnRelease === true ? hold : onChange}
               onReset={onReset}
               onClose={close}
               picker={{ swatches, swatchesLabel, alpha, onCommitted: commitsOnRelease === true ? release : undefined }}
               lead={lead}
               closesOnOutsideEscape={trigger !== undefined}
            />
         )}
      </>
   )
}

// #############
// # POPOVER   #
// #############

interface ColorSwatchPopoverProps {
   /** Viewport rect of the swatch trigger; drives the clamped placement below/above it. */
   anchorRect:  DOMRect
   value:       string
   title:       string
   resetLabel?: string
   onPick:      (hex: string) => void
   onReset?:    () => void
   onClose:     () => void
   /** Shown between the title and the picker; `close` closes the popover. */
   lead?:       (close: () => void) => ReactNode
   /** Closes on an Escape pressed with the focus outside the popover too. */
   closesOnOutsideEscape?: boolean
   /** The picker's extras, for a field that accepts every hex form: opacity, the colors to pick from and the
    *  recents (each row hidden when its list is empty), what a committed pick or drag release does, and a line
    *  under the picker. */
   picker?: {
      alpha?:         boolean
      swatches?:      string[]
      swatchesLabel?: string
      recentColors?:  string[]
      recentLabel?:   string
      onCommitted?:   (hex: string) => void
      footer?:        ReactNode
   }
}

/** The field's popover alone, for a trigger of another shape (a segmented option): the ColorPicker under a title,
 *  placed below or above its anchor rect, closed by a press outside it or by Escape. */
export function ColorSwatchPopover({ anchorRect, value, title, resetLabel, onPick, onReset, onClose, lead, closesOnOutsideEscape, picker }: ColorSwatchPopoverProps) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })

   // Dismiss on outside pointerdown, ignoring the swatch trigger (its own click toggles the popover;
   // closing here too would just re-open it).
   useEffect(() => {
      function handlePointerDown(event: PointerEvent) {
         const target = event.target as HTMLElement
         if (ref.current?.contains(target)) return
         if (target.closest('[data-color-swatch-trigger]')) return
         onClose()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
   }, [onClose, ref])

   // An Escape from inside the popover is its own handler's, below, and never gets here.
   useEffect(() => {
      if (closesOnOutsideEscape !== true) return
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key !== 'Escape' || ref.current?.contains(event.target as Node)) return
         event.preventDefault()
         onClose()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [closesOnOutsideEscape, onClose, ref])

   return createPortal(
      // z above the modal layer (dialogs are z-[10000]): the swatch is used inside modals, and an
      // open picker is always the topmost transient interaction.
      <div
         ref={ref}
         className="fixed z-[10001] w-62 rounded-lg border border-border bg-raised shadow-xl overflow-x-hidden overflow-y-auto"
         // Capped to the viewport minus the clamp's edge margins, so a picker taller than the room scrolls inside.
         style={{ top, left, maxHeight: `calc(100vh - ${2 * DEFAULT_MARGIN}px)`, animation: 'menu-in 120ms ease-out both', transformOrigin: '0% 0%' }}
         onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}
      >
         <div className="px-2 pt-2 pb-1.5">
            <span className="text-[0.7rem] uppercase tracking-wider text-muted font-semibold select-none">{title}</span>
         </div>
         {lead?.(onClose)}
         <div className="p-2 border-t border-border">
            <ColorPicker
               value={value}
               onChange={onPick}
               alpha={picker?.alpha}
               swatches={picker?.swatches}
               swatchesLabel={picker?.swatchesLabel}
               recentColors={picker?.recentColors}
               recentLabel={picker?.recentLabel}
               onColorCommitted={picker?.onCommitted}
            />
         </div>
         {picker?.footer !== undefined && <div className="border-t border-border px-3 py-2 text-[11px] leading-snug text-muted">{picker.footer}</div>}
         {onReset && (
            <div className="border-t border-border px-2 py-1.5">
               <button
                  onClick={() => { onReset(); onClose() }}
                  className="w-full text-left text-xs text-muted hover:text-text transition-colors cursor-pointer px-1 py-0.5 rounded"
               >
                  {resetLabel}
               </button>
            </div>
         )}
      </div>,
      document.body,
   )
}
