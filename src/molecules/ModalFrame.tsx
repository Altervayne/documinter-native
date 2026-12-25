/*
 * The frame every dialog sits in: portaled to the body, one 40% scrim on the modal layer, the dialog centered on
 * the window with 32 px clear on every side, its height capped at the window less 64 px. The header, the strip and
 * the footer stay put; only the body scrolls. Each dialog keeps its own content, keys and buttons.
 *
 * Surfaces: the header slot is the band (a `ModalHeader`, nothing else, or the band paints it), the strip is the
 * front surface (the dialog's first choice, under the header), the body is the dialog's light grey, the footer the
 * front again.
 */

// -- React Imports --
import type { KeyboardEventHandler, MouseEvent, ReactNode, Ref } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Util Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

interface ModalFrameProps {
   /** The body; it scrolls when the window is too short for it. */
   children:        ReactNode
   /** Above the body, never scrolled away, on the band: a `ModalHeader`. */
   header?:         ReactNode
   /** Between the header and the body, never scrolled away: the primary choice that reshapes the dialog. */
   strip?:          ReactNode
   /** Under the body, never scrolled away. */
   footer?:         ReactNode
   /** A press on the scrim itself; without it the scrim does not dismiss. */
   onDismiss?:      () => void
   /** The dialog's width, as classes that keep it inside the frame (for example `w-full max-w-sm`). */
   className?:      string
   bodyClassName?:  string
   /** False: the body does not scroll and its content shrinks to fit, scrolling inside itself. */
   scrollBody?:     boolean
   /** The content brings its own card (an error card): the frame draws none around it. */
   bare?:           boolean
   label?:          string
   panelRef?:       Ref<HTMLDivElement>
   onKeyDown?:      KeyboardEventHandler<HTMLDivElement>
   /** A press where nothing takes the focus gives it to the dialog, so `onKeyDown` still hears the keys. */
   takesFocus?:     boolean
   dataAttributes?: Readonly<Record<`data-${string}`, string>>
}

// #############
// # COMPONENT #
// #############

export function ModalFrame({
   children, header, strip, footer, onDismiss, className, bodyClassName, scrollBody = true, bare = false,
   label, panelRef, onKeyDown, takesFocus = false, dataAttributes,
}: ModalFrameProps) {
   // Only a press that starts on the scrim dismisses: a press in a dialog stacked on this one bubbles through the
   // React tree to here, and must not close this one too.
   function handleScrimMouseDown(event: MouseEvent<HTMLDivElement>): void {
      if (event.target === event.currentTarget) onDismiss?.()
   }

   return createPortal(
      <div
         data-modal-scrim=""
         className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-8"
         onMouseDown={handleScrimMouseDown}
      >
         <div
            {...dataAttributes}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={takesFocus ? -1 : undefined}
            className={clsx(
               'flex max-h-full flex-col',
               takesFocus && 'outline-none',
               !bare && 'overflow-hidden rounded-lg border border-border bg-dialog shadow-2xl',
               className,
            )}
            style={{ animation: 'menu-in 120ms ease-out both' }}
            // Menus underneath close on an outside press; a press inside the dialog is not one.
            onMouseDown={event => event.stopPropagation()}
            onKeyDown={onKeyDown}
         >
            {header !== undefined && <div data-modal-header="" className="shrink-0 bg-band text-band-text">{header}</div>}
            {strip !== undefined && <div data-modal-strip="" className="shrink-0 border-b border-border bg-strip">{strip}</div>}
            <div
               data-modal-body=""
               className={clsx('min-h-0', scrollBody ? 'overflow-y-auto' : 'flex flex-col overflow-hidden', bodyClassName)}
            >
               {children}
            </div>
            {footer !== undefined && <div data-modal-footer="" className="shrink-0 bg-footer">{footer}</div>}
         </div>
      </div>,
      document.body,
   )
}
