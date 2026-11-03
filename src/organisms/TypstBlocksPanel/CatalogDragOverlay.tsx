// -- React Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { CatalogCardDrag } from './useCatalogCardDrag'
import type { PlacedCardDrop, ScreenBox, ScreenGuide, ShapeCardDrop, TemplateBandBoxes } from '../../lib/typst/catalogDropTarget'
import type { TemplateBand } from '../../lib/typst/templateDropTarget'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { nodeDisplayName } from '../../lib/typst/blockKinds'
import { cardPuckLabel, presetPuckLabel } from '../../lib/typst/dragPuckLabel'
import { findMaster, findNode } from '../../lib/typst/model/nodeIndex'
import { sideOfNode } from '../../lib/typst/model/placedAnchors'
import { dropMarkLook, markBoxOf } from './dropMarkLook'

// -- Component Imports --
import { BlockCard } from './BlockCard'
import { ShapePresetTile } from '../TypstShapeLibrary/ShapePresetTile'
import { TypstAnchorPin } from '../../molecules/TypstAnchorPin'
import { TypstPageMark } from '../../molecules/TypstPageMark'
import { TypstBlockPuck } from '../../molecules/TypstBlockPuck'

// Where the ghost hangs from the pointer: just below it, so the insertion line under the pointer stays visible.
const GHOST_OFFSET_X = 24
const GHOST_OFFSET_Y = 12

// The ghost's tilt, as it hangs and as it collapses into the puck's dot.
const GHOST_TRANSFORM = 'rotate(-2deg) scale(1.02)'
const FUNNELED_TRANSFORM = 'rotate(-2deg) scale(0.04)'
const GHOST_OPACITY = 0.86

const ANCHOR_NAME_LENGTH = 32

// The chip naming where a held shape will live hangs this far under its frame.
const PAGE_CHIP_GAP_PX = 6

const DROP_FRAME_CLASS = 'pointer-events-none fixed z-[9999] rounded-[2px] border-[1.5px] border-dashed border-accent-fill bg-accent-fill/8'

/** What a card drag draws over the app: a lifted copy of the card under the pointer and, over the page, where
 *  the block would land, or the muted puck saying why it cannot. Over the canvas the card collapses into the puck,
 *  so it never hides what it lands on.
 *  Portaled to the body so a docked or floating panel never clips it. */
export function CatalogDragOverlay({ drag }: { drag: CatalogCardDrag }) {
   const { t } = useLang()
   const { target, isOverCanvas } = drag
   return createPortal(
      <>
         {target !== null && (target.kind === 'flow' || target.kind === 'body') && <TypstPageMark look={dropMarkLook(target)} position="fixed" />}
         {target !== null && target.kind === 'placed' && <PlacedDropMarks drop={target.drop} />}
         {target !== null && target.kind === 'shape' && <ShapeDropMarks drop={target.drop} />}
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
               <div aria-hidden="true" className={DROP_FRAME_CLASS} style={markBoxOf(target.drop.frame)} />
            </>
         )}
         {/* As wide as the catalog, so the card's thumbnail keeps the size the catalog's width gives it. */}
         <div
            className="@container pointer-events-none fixed z-[9999]"
            style={{ left: drag.pointerX - GHOST_OFFSET_X, top: drag.pointerY + GHOST_OFFSET_Y, width: drag.catalogWidth }}
         >
            <div
               className="drag-funnel"
               style={{
                  width:           drag.cardWidth,
                  // The collapse heads for the pointer, which sits this far right of and above the ghost's corner.
                  transformOrigin: `${GHOST_OFFSET_X}px ${-GHOST_OFFSET_Y}px`,
                  transform:       isOverCanvas ? FUNNELED_TRANSFORM : GHOST_TRANSFORM,
                  opacity:         isOverCanvas ? 0 : GHOST_OPACITY,
               }}
            >
               {drag.preset === undefined ? <BlockCard kind={drag.kind} variant="ghost" /> : <ShapePresetTile preset={drag.preset} variant="ghost" />}
            </div>
         </div>
         <TypstBlockPuck
            label={drag.preset === undefined ? cardPuckLabel(drag.kind, t) : presetPuckLabel(drag.preset, t[drag.preset.nameKey])}
            isShown={isOverCanvas}
            startX={drag.pointerX}
            startY={drag.pointerY}
            refusal={drag.isRefused ? t.typstPlacedDropNoAnchor : undefined}
         />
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
         <div aria-hidden="true" className={DROP_FRAME_CLASS} style={frame} />
      </>
   )
}

/** A Shapes card held over the page: the frame it lands as, the guides it snapped to, the open template's bands, and
 *  under the frame a chip naming the page template it becomes an item of. */
function ShapeDropMarks({ drop }: { drop: ShapeCardDrop }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const master = findMaster(editing.document, drop.masterId)
   const frame = markBoxOf(drop.frame)
   return (
      <>
         {drop.bands !== null && <TemplateBandMarks bands={drop.bands} target={null} />}
         <GuideLines guides={drop.guides} />
         <div aria-hidden="true" className={DROP_FRAME_CLASS} style={frame} />
         {master !== null && (
            <span
               aria-hidden="true"
               data-shape-drop-chip=""
               className="pointer-events-none fixed z-[9999] flex items-center gap-1 whitespace-nowrap rounded border border-template bg-raised px-1.5 py-px text-[10.5px] font-semibold leading-[15px] text-template"
               style={{ left: frame.left, top: frame.top + frame.height + PAGE_CHIP_GAP_PX }}
            >
               <LayoutTemplate size={11} />
               {t.typstShapeDropChip.replace('{name}', () => master.name)}
            </span>
         )}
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
               className={`pointer-events-none fixed z-[9999] border-dashed border-accent-fill ${guide.orientation === 'vertical' ? 'w-0 border-l' : 'h-0 border-t'}`}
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
