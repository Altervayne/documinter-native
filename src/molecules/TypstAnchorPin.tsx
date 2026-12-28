/*
 * The pin that ties a placed item to the block it moves with: a dashed line from the item's center to the anchor's
 * reference point (its top on its aligned side, at the line top), a badge on that point, the anchor outlined, and a
 * chip naming it. Shown while the item is selected, and while it is dragged or dropped, where it points at the block
 * it would anchor to. Positions are pixels in whatever the pin is positioned in: a page, or the viewport.
 */

// -- Icon Imports --
import { Anchor } from 'lucide-react'

// -- Type Imports --
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #########
// # TYPES #
// #########

interface Point {
   x: number
   y: number
}

export interface PinBox {
   left:   number
   top:    number
   width:  number
   height: number
}

interface TypstAnchorPinProps {
   itemCenter:  Point
   anchorPoint: Point
   anchorBox:   PinBox
   /** The chip's text, "Anchor: Totals". */
   label:       string
   /** The anchor's aligned side: the chip sits over that end of it. */
   side:        HorizontalSide
   /** Hangs the chip under the anchor instead of over it, clear of a frame held above it. */
   chipBelow?:  boolean
   position:    'absolute' | 'fixed'
}

// #############
// # CONSTANTS #
// #############

// The line's box reaches past both ends by this much, so its dot is never cut.
const LINE_MARGIN_PX = 4
const OUTLINE_GAP_PX = 2
// The chip sits this far above the anchor (or below it) and in from its aligned end.
const CHIP_RISE_PX = 2
const CHIP_DROP_PX = 6
const CHIP_INSET_PX = 16

// #############
// # COMPONENT #
// #############

export function TypstAnchorPin({ itemCenter, anchorPoint, anchorBox, label, side, chipBelow = false, position }: TypstAnchorPinProps) {
   const layer = position === 'fixed' ? 'fixed z-[9999]' : 'absolute z-20'
   const lineLeft = Math.min(itemCenter.x, anchorPoint.x) - LINE_MARGIN_PX
   const lineTop = Math.min(itemCenter.y, anchorPoint.y) - LINE_MARGIN_PX
   const chipLeft = side === 'right' ? anchorBox.left + anchorBox.width - CHIP_INSET_PX : anchorBox.left + CHIP_INSET_PX
   const chipTop = chipBelow ? anchorBox.top + anchorBox.height + CHIP_DROP_PX : anchorBox.top - CHIP_RISE_PX
   const chipFlip = { side: chipBelow ? 'below' : 'above', gap: chipBelow ? CHIP_DROP_PX : CHIP_RISE_PX, across: anchorBox.height } as const
   return (
      <>
         <div
            aria-hidden="true"
            className={`pointer-events-none ${layer} rounded-[2px] border border-dashed border-(--paper-accent)/75`}
            style={{
               left:   anchorBox.left - OUTLINE_GAP_PX,
               top:    anchorBox.top - OUTLINE_GAP_PX,
               width:  anchorBox.width + OUTLINE_GAP_PX * 2,
               height: anchorBox.height + OUTLINE_GAP_PX * 2,
            }}
         />
         <svg
            aria-hidden="true"
            className={`pointer-events-none ${layer} overflow-visible`}
            style={{ left: lineLeft, top: lineTop }}
            width={Math.abs(itemCenter.x - anchorPoint.x) + LINE_MARGIN_PX * 2}
            height={Math.abs(itemCenter.y - anchorPoint.y) + LINE_MARGIN_PX * 2}
         >
            <line
               x1={itemCenter.x - lineLeft}
               y1={itemCenter.y - lineTop}
               x2={anchorPoint.x - lineLeft}
               y2={anchorPoint.y - lineTop}
               className="stroke-(--paper-accent)"
               strokeWidth={1.5}
               strokeDasharray="5 3"
               fill="none"
            />
            <circle cx={itemCenter.x - lineLeft} cy={itemCenter.y - lineTop} r={3} className="fill-(--paper-accent)" />
         </svg>
         <span
            aria-hidden="true"
            className={`pointer-events-none ${layer} flex h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-accent-fill bg-raised text-accent-text shadow-lg`}
            style={{ left: anchorPoint.x, top: anchorPoint.y }}
         >
            <Anchor size={12} />
         </span>
         <TypstCanvasLabel
            className={`pointer-events-none ${layer} inline-flex items-center gap-[5px] whitespace-nowrap rounded border border-accent-fill/50 bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-accent-text shadow-lg ${side === 'right' ? '-translate-x-full' : ''} ${chipBelow ? '' : '-translate-y-full'}`}
            style={{ left: chipLeft, top: chipTop }}
            flip={chipFlip}
         >
            <Anchor size={11} />
            {label}
         </TypstCanvasLabel>
      </>
   )
}
