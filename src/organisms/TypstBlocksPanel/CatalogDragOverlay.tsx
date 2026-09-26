// -- React Imports --
import { createPortal } from 'react-dom'

// -- Type Imports --
import type { CatalogCardDrag } from './useCatalogCardDrag'
import type { CatalogDropTarget, ScreenBox } from '../../lib/typst/catalogDropTarget'
import type { MarkBox, PageMarkLook } from '../../molecules/TypstPageMark'

// -- Component Imports --
import { BlockCard } from './BlockCard'
import { TypstPageMark } from '../../molecules/TypstPageMark'

// Where the ghost hangs from the pointer: just below it, so the insertion line under the pointer stays visible.
const GHOST_OFFSET_X = 24
const GHOST_OFFSET_Y = 12

function markBoxOf(box: ScreenBox): MarkBox {
   return { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }
}

/** What a drop target shows over the viewport: a line in the flow or across a placed item, a cell outlined
 *  around its line, or the whole body a drop fills. */
function lookOf(target: CatalogDropTarget): PageMarkLook {
   if (target.kind === 'flow') return { kind: 'line', left: target.gap.left, top: target.gap.y, width: target.gap.right - target.gap.left }
   const { body, line } = target
   if (line === null) return { kind: 'fill', box: markBoxOf(body.box) }
   const lineLook = { left: line.left, top: line.y, width: line.right - line.left }
   return body.parent.kind === 'cell' ? { kind: 'cell', box: markBoxOf(body.box), line: lineLook } : { kind: 'line', ...lineLook }
}

/** What a card drag draws over the app: a lifted copy of the card under the pointer and, over the page, where
 *  the block would land. Portaled to the body so a docked or floating panel never clips it. */
export function CatalogDragOverlay({ drag }: { drag: CatalogCardDrag }) {
   const { target } = drag
   return createPortal(
      <>
         {target !== null && <TypstPageMark look={lookOf(target)} position="fixed" />}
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
