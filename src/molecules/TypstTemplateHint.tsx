// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

// -- Type Imports --
import type { LabelFlip } from '../lib/typst/canvasLabelPlacement'

// -- Lib Imports --
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #############
// # CONSTANTS #
// #############

// A box this close to the page's top edge gets its hint below it, where there is room.
const TOP_ROOM_PX = 40

const HINT_GAP_PX = 6
const HINT_HEIGHT_PX = 22

type HintPlace =
   /** Beside a box on the page, in page points: above it, or below it near the top of the page. */
   | { box: PageRect; above?: boolean }
   /** At a page point: its top-left corner. */
   | { point: { x: number; y: number } }

type TypstTemplateHintProps = HintPlace & {
   scale: number
   text:  string
   icon?: ReactNode
}

/** Where the hint sits, and for a hint beside a box, the other side of the box it goes to when out of view. */
function positionOf(place: HintPlace, scale: number): { left: number; top: number; flip?: LabelFlip } {
   if ('point' in place) return { left: place.point.x * scale, top: place.point.y * scale }
   const { box, above = false } = place
   const top = box.y * scale - REGION_PADDING_PX
   const bottom = (box.y + box.height) * scale + REGION_PADDING_PX
   const isBelow = !above && top < TOP_ROOM_PX
   return {
      left: box.x * scale - REGION_PADDING_PX,
      top:  isBelow ? bottom + HINT_GAP_PX : top - HINT_GAP_PX - HINT_HEIGHT_PX,
      flip: { side: isBelow ? 'below' : 'above', gap: HINT_GAP_PX, across: bottom - top },
   }
}

/** A chrome label in the template hue on the page: what a click or a double-click there does to the page
 *  template. */
export function TypstTemplateHint({ scale, text, icon, ...place }: TypstTemplateHintProps) {
   const { left, top, flip } = positionOf(place, scale)
   return (
      <TypstCanvasLabel
         className="pointer-events-none absolute z-[25] flex items-center gap-1.5 whitespace-nowrap rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-template shadow-lg"
         style={{ left, top }}
         flip={flip}
      >
         {icon ?? <LayoutTemplate size={12} />}
         {text}
      </TypstCanvasLabel>
   )
}
