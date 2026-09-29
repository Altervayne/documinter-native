/*
 * The puck a drag travels as where a lifted copy would hide what it is dropped on: a dot on the pointer and a pill
 * naming what is dragged. It follows the pointer by writing its own position on every pointer move rather than
 * through a render, and fades in and out with `isShown` instead of mounting and unmounting, so it springs in each
 * time it comes back. Portaled to the body, above every window and menu.
 */

// -- React Imports --
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

// -- Utils Imports --
import { isPuckFlipped } from '../lib/dragPuck'

// -- Type Imports --
import type { DragPuckPlacement } from '../lib/dragPuck'

// -- Style Imports --
import './dragPuck.css'

// #########
// # TYPES #
// #########

/** The hue of the dot and the pill's border: the accent for a block or a card, the data violet for a field, muted
 *  for what the pointer cannot drop here. */
export type DragPuckTone = 'accent' | 'data' | 'refused'

/** What the pill says: a kind and its detail, the chip a field will insert, or a field row's icon and name. */
export type DragPuckPill =
   | { look: 'label'; icon: ReactNode; kind: string; detail: string }
   | { look: 'chip'; prefix: string; name: string }
   | { look: 'row'; icon: ReactNode; name: string }

interface DragPuckProps {
   tone:      DragPuckTone
   placement: DragPuckPlacement
   /** Whether it is on screen; it fades rather than leaves. */
   isShown:   boolean
   /** Hollows the dot over a text that takes a caret, so the caret under the pointer shows through. */
   isRing?:   boolean
   /** The pointer when the puck mounts; from there it follows the pointer itself. */
   startX:    number
   startY:    number
   pill:      DragPuckPill
}

// ###########
// # HELPERS #
// ###########

/** Pins the puck to the pointer, its pill turned to the pointer's left near the window's right edge. */
function placePuck(element: HTMLElement, x: number, y: number): void {
   element.style.left = `${x}px`
   element.style.top = `${y}px`
   const pill = element.querySelector<HTMLElement>('[data-drag-puck-pill]')
   const placement: DragPuckPlacement = element.dataset.place === 'above' ? 'above' : 'beside'
   // The pill's layout width, which its scale transition leaves alone.
   element.dataset.flipped = String(pill !== null && isPuckFlipped(x, pill.offsetWidth, window.innerWidth, placement))
}

function PillContent({ pill }: { pill: DragPuckPill }) {
   switch (pill.look) {
      case 'label':
         return (
            <>
               <span className="drag-puck-icon flex">{pill.icon}</span>
               <span className="drag-puck-kind">{pill.kind}</span>
               {pill.detail !== '' && <span className="drag-puck-detail">{pill.detail}</span>}
            </>
         )
      case 'chip':
         return (
            <span className="drag-puck-name">
               {pill.prefix !== '' && <span className="drag-puck-chip-prefix">{pill.prefix}</span>}
               {pill.name}
            </span>
         )
      case 'row':
         return (
            <>
               <span className="drag-puck-icon flex">{pill.icon}</span>
               <span className="drag-puck-name">{pill.name}</span>
            </>
         )
   }
}

// #############
// # COMPONENT #
// #############

export function DragPuck({ tone, placement, isShown, isRing = false, startX, startY, pill }: DragPuckProps) {
   const puckRef = useRef<HTMLDivElement>(null)
   // Mounted at rest and shown a frame later, so the dot springs in from its small size.
   const [hasEntered, setHasEntered] = useState(false)

   const placeAtStart = useEffectEvent((element: HTMLElement) => placePuck(element, startX, startY))
   useLayoutEffect(() => {
      const element = puckRef.current
      if (element === null) return
      placeAtStart(element)
      let frame = window.requestAnimationFrame(() => {
         frame = window.requestAnimationFrame(() => setHasEntered(true))
      })
      const follow = (event: PointerEvent): void => placePuck(element, event.clientX, event.clientY)
      window.addEventListener('pointermove', follow)
      return () => {
         window.cancelAnimationFrame(frame)
         window.removeEventListener('pointermove', follow)
      }
   }, [])

   return createPortal(
      <div
         ref={puckRef}
         aria-hidden="true"
         data-drag-puck=""
         data-tone={tone}
         data-place={placement}
         data-dot={isRing ? 'ring' : 'solid'}
         data-shown={isShown && hasEntered ? 'true' : 'false'}
         className="drag-puck"
      >
         <span className="drag-puck-dot" />
         <span data-drag-puck-pill="" data-look={pill.look} className="drag-puck-pill">
            <PillContent pill={pill} />
         </span>
      </div>,
      document.body,
   )
}
