// -- React Imports --
import type { ReactNode } from 'react'

// Where the ghost hangs from the pointer: just below it, so the insertion line under the pointer stays visible.
const GHOST_OFFSET_X = 24
const GHOST_OFFSET_Y = 12

// The ghost's tilt, as it hangs and as it collapses into the puck's dot.
const GHOST_TRANSFORM = 'rotate(-2deg) scale(1.02)'
const FUNNELED_TRANSFORM = 'rotate(-2deg) scale(0.04)'
const GHOST_OPACITY = 0.86

interface CatalogCardGhostProps {
   pointerX:     number
   pointerY:     number
   /** The catalog's width, so the card's thumbnail keeps the size the catalog gives it. */
   catalogWidth: number
   cardWidth:    number
   /** Over the canvas the ghost collapses into the puck, so it never hides what it lands on. */
   isOverCanvas: boolean
   /** The card, in its ghost variant. */
   children:     ReactNode
}

/** A lifted copy of the dragged card under the pointer, fixed over the app. Rendered inside a portal by the drag overlay. */
export function CatalogCardGhost({ pointerX, pointerY, catalogWidth, cardWidth, isOverCanvas, children }: CatalogCardGhostProps) {
   return (
      <div
         className="@container pointer-events-none fixed z-[9999]"
         style={{ left: pointerX - GHOST_OFFSET_X, top: pointerY + GHOST_OFFSET_Y, width: catalogWidth }}
      >
         <div
            className="drag-funnel"
            style={{
               width:           cardWidth,
               // The collapse heads for the pointer, which sits this far right of and above the ghost's corner.
               transformOrigin: `${GHOST_OFFSET_X}px ${-GHOST_OFFSET_Y}px`,
               transform:       isOverCanvas ? FUNNELED_TRANSFORM : GHOST_TRANSFORM,
               opacity:         isOverCanvas ? 0 : GHOST_OPACITY,
            }}
         >
            {children}
         </div>
      </div>
   )
}
