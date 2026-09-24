// -- React Imports --
import { createPortal } from 'react-dom'

// -- Type Imports --
import type { CatalogCardDrag } from './useCatalogCardDrag'

// -- Component Imports --
import { BlockCard } from './BlockCard'

// Where the ghost hangs from the pointer: just below it, so the insertion line under the pointer stays visible.
const GHOST_OFFSET_X = 24
const GHOST_OFFSET_Y = 12

/** What a card drag draws over the app: a lifted copy of the card under the pointer and, over the page, the
 *  insertion line in the gap the block would land in. Portaled to the body so a docked or floating panel never
 *  clips it. */
export function CatalogDragOverlay({ drag }: { drag: CatalogCardDrag }) {
   const { gap } = drag
   return createPortal(
      <>
         {gap !== null && (
            <div
               className="pointer-events-none fixed z-[9999] h-0.5 rounded-[1px] bg-accent"
               style={{ left: gap.left, top: gap.y - 1, width: Math.max(0, gap.right - gap.left) }}
            >
               <span className="absolute -left-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2 border-accent bg-white" />
               <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2 border-accent bg-white" />
            </div>
         )}
         {/* As wide as the catalog, so the card's thumbnail keeps the size the catalog's width gives it. */}
         <div
            className="@container pointer-events-none fixed z-[9999]"
            style={{ left: drag.pointerX - GHOST_OFFSET_X, top: drag.pointerY + GHOST_OFFSET_Y, width: drag.catalogWidth }}
         >
            <div className="opacity-[0.86]" style={{ width: drag.cardWidth, transform: 'rotate(-2deg) scale(1.02)' }}>
               <BlockCard kind={drag.kind} variant="ghost" />
            </div>
         </div>
      </>,
      document.body,
   )
}
