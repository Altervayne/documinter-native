// -- React Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { CatalogCardDrag } from './useCatalogCardDrag'
import type {
   CatalogDropTarget, PlacedCardDrop, ScreenBox, ScreenGuide, TemplateBandBoxes,
} from '../../lib/typst/catalogDropTarget'
import type { TemplateBand } from '../../lib/typst/templateDropTarget'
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
 *  around its line, or the whole body a drop fills. A placed item's frame and the template's drops are drawn
 *  apart. */
function lookOf(target: Extract<CatalogDropTarget, { kind: 'flow' | 'body' }>): PageMarkLook {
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
         {target !== null && (target.kind === 'flow' || target.kind === 'body') && <TypstPageMark look={lookOf(target)} position="fixed" />}
         {target !== null && target.kind === 'placed' && <PlacedDropMarks drop={target.drop} />}
         {target !== null && target.kind === 'band' && (
            <>
               <TemplateBandMarks bands={target.drop.bands} target={target.drop.band} />
               <TypstPageMark
                  look={{ kind: 'line', left: target.drop.line.left, top: target.drop.line.y, width: target.drop.line.right - target.drop.line.left }}
                  position="fixed"
               />
            </>
         )}
         {target !== null && target.kind === 'pageItem' && (
            <>
               <TemplateBandMarks bands={target.drop.bands} target={null} />
               <GuideLines guides={target.drop.guides} />
               <div
                  aria-hidden="true"
                  className="pointer-events-none fixed z-[9999] rounded-[2px] border-[1.5px] border-dashed border-accent bg-accent/8"
                  style={markBoxOf(target.drop.frame)}
               />
            </>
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

/** A Placed item card held over the page: not an insertion line, since a placed item does not go between blocks,
 *  but the frame it lands as, the guides it snapped to, and the pin to the block it will move with. */
function PlacedDropMarks({ drop }: { drop: PlacedCardDrop }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const anchor = findNode(editing.document, drop.anchorId)?.node
   const frame = markBoxOf(drop.frame)
   return (
      <>
         <GuideLines guides={drop.guides} />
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

/** The guides a held frame snapped to, across the page. */
function GuideLines({ guides }: { guides: readonly ScreenGuide[] }) {
   return (
      <>
         {guides.map((guide, index) => (
            <div
               key={index}
               aria-hidden="true"
               className={`pointer-events-none fixed z-[9999] border-dashed border-accent ${guide.orientation === 'vertical' ? 'w-0 border-l' : 'h-0 border-t'}`}
               style={guide.orientation === 'vertical'
                  ? { left: guide.position, top: guide.from, height: guide.to - guide.from }
                  : { top: guide.position, left: guide.from, width: guide.to - guide.from }}
            />
         ))}
      </>
   )
}

/** The header and footer bands of the open template while a card is held over its page, each outlined in the
 *  template hue and labelled; the band the card would join is filled. */
function TemplateBandMarks({ bands, target }: { bands: TemplateBandBoxes; target: TemplateBand | null }) {
   const { t } = useLang()
   const entries: [TemplateBand, ScreenBox, string][] = [
      ['header', bands.header, t.typstTemplateBandHeader],
      ['footer', bands.footer, t.typstTemplateBandFooter],
   ]
   return (
      <>
         {entries.map(([band, box, label]) => (
            <div
               key={band}
               aria-hidden="true"
               className={`pointer-events-none fixed z-[9999] rounded-[3px] outline-[1.5px] -outline-offset-[1.5px] outline-template ${
                  band === target ? 'bg-template/13 outline-solid' : 'bg-template/7 outline-dashed'
               }`}
               style={markBoxOf(box)}
            >
               <span className="absolute left-1.5 top-0 flex -translate-y-full items-center gap-1 whitespace-nowrap rounded-t bg-template px-1.5 text-[10px] font-semibold leading-[15px] text-on-template">
                  <LayoutTemplate size={10} />
                  {label}
               </span>
            </div>
         ))}
      </>
   )
}
