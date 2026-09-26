// -- React Imports --
import { createPortal } from 'react-dom'

// -- Type Imports --
import type { CatalogCardDrag } from './useCatalogCardDrag'
import type { CatalogDropTarget, PlacedCardDrop, ScreenBox } from '../../lib/typst/catalogDropTarget'
import type { MarkBox, PageMarkLook } from '../../molecules/TypstPageMark'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { nodeDisplayName } from '../../lib/typst/blockKinds'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { sideOfNode } from '../../lib/typst/model/placedAnchors'

// -- Component Imports --
import { BlockCard } from './BlockCard'
import { TypstAnchorPin } from '../../molecules/TypstAnchorPin'
import { TypstPageMark } from '../../molecules/TypstPageMark'

// Where the ghost hangs from the pointer: just below it, so the insertion line under the pointer stays visible.
const GHOST_OFFSET_X = 24
const GHOST_OFFSET_Y = 12

const ANCHOR_NAME_LENGTH = 32

function markBoxOf(box: ScreenBox): MarkBox {
   return { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }
}

/** What a drop target shows over the viewport: a line in the flow or across a placed item, a cell outlined
 *  around its line, or the whole body a drop fills. A placed item's frame is drawn apart. */
function lookOf(target: Exclude<CatalogDropTarget, { kind: 'placed' }>): PageMarkLook {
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
         {target !== null && target.kind !== 'placed' && <TypstPageMark look={lookOf(target)} position="fixed" />}
         {target !== null && target.kind === 'placed' && <PlacedDropMarks drop={target.drop} />}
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

/** A Placed item card held over the page: not an insertion line, since a placed item does not go between blocks,
 *  but the frame it lands as, the guides it snapped to, and the pin to the block it will move with. */
function PlacedDropMarks({ drop }: { drop: PlacedCardDrop }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const anchor = findNode(editing.document, drop.anchorId)?.node
   const frame = markBoxOf(drop.frame)
   return (
      <>
         {drop.guides.map((guide, index) => (
            <div
               key={index}
               aria-hidden="true"
               className={`pointer-events-none fixed z-[9999] border-dashed border-accent ${guide.orientation === 'vertical' ? 'w-0 border-l' : 'h-0 border-t'}`}
               style={guide.orientation === 'vertical'
                  ? { left: guide.position, top: guide.from, height: guide.to - guide.from }
                  : { top: guide.position, left: guide.from, width: guide.to - guide.from }}
            />
         ))}
         {anchor !== undefined && (
            <TypstAnchorPin
               itemCenter={{ x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 }}
               anchorPoint={drop.anchorPoint}
               anchorBox={markBoxOf(drop.anchorBox)}
               label={t.typstPlacedAnchorChip.replace('{name}', () => nodeDisplayName(anchor, t, ANCHOR_NAME_LENGTH))}
               side={sideOfNode(anchor)}
               chipBelow
               position="fixed"
            />
         )}
         <div
            aria-hidden="true"
            className="pointer-events-none fixed z-[9999] rounded-[2px] border-[1.5px] border-dashed border-accent bg-accent/8"
            style={frame}
         />
      </>
   )
}
