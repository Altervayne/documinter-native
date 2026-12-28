/*
 * What a placed item just switched to Stay on page shows on its page: a dashed line in the template hue from its
 * center to the page corner its offsets count from, a pin on that corner with the template list it now lives on,
 * and under the item a chip naming the pages it now prints on. Positions are page pixels.
 */

// -- Icon Imports --
import { Copy, LayoutTemplate, Pin } from 'lucide-react'

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #############
// # CONSTANTS #
// #############

const LINE_MARGIN_PX = 4
const LABEL_LEFT_PX = 30
const LABEL_TOP_PX = 10
const CHIP_DROP_PX = 10

interface TypstPageItemPinProps {
   /** The item's bounds on the page, in page points. */
   bounds:   PageRect
   scale:    number
   /** "Page template: Following pages". */
   label:    string
   /** "On every following page: page 2 and after". */
   scope:    string
}

export function TypstPageItemPin({ bounds, scale, label, scope }: TypstPageItemPinProps) {
   const center = { x: (bounds.x + bounds.width / 2) * scale, y: (bounds.y + bounds.height / 2) * scale }
   const chipTop = (bounds.y + bounds.height) * scale + CHIP_DROP_PX
   return (
      <>
         <svg
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-20 overflow-visible"
            width={center.x + LINE_MARGIN_PX}
            height={center.y + LINE_MARGIN_PX}
         >
            <line x1={center.x} y1={center.y} x2={0} y2={0} className="stroke-(--paper-template)" strokeWidth={1.5} strokeDasharray="5 3" fill="none" />
            <circle cx={center.x} cy={center.y} r={3} className="fill-(--paper-template)" />
         </svg>
         <span className="pointer-events-none absolute left-0 top-0 z-20 flex h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[1.5px] border-template bg-raised text-template shadow-lg">
            <Pin size={12} />
         </span>
         <TypstCanvasLabel
            className="pointer-events-none absolute z-20 inline-flex items-center gap-[5px] whitespace-nowrap rounded border border-template/50 bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-template shadow-lg"
            style={{ left: LABEL_LEFT_PX, top: LABEL_TOP_PX }}
         >
            <LayoutTemplate size={11} />
            {label}
         </TypstCanvasLabel>
         <TypstCanvasLabel
            className="pointer-events-none absolute z-20 inline-flex items-center gap-[5px] whitespace-nowrap rounded border border-template/50 bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-template shadow-lg"
            style={{ left: center.x, top: chipTop, transform: 'translateX(-50%)' }}
            flip={{ side: 'below', gap: CHIP_DROP_PX, across: bounds.height * scale }}
         >
            <Copy size={11} />
            {scope}
         </TypstCanvasLabel>
      </>
   )
}
