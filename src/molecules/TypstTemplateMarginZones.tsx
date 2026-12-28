// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

// -- Lib Imports --
import { PT_PER_MM } from '../lib/typst/pageContentArea'

// -- Component Imports --
import { TypstTemplateHint } from './TypstTemplateHint'

// #############
// # CONSTANTS #
// #############

// Where the hint sits inside its margin, from the margin's top.
const HINT_DROP_MM = 8

interface TypstTemplateMarginZonesProps {
   /** The page's top and bottom margins, in page points. */
   top:        PageRect
   bottom:     PageRect
   /** Where the hint starts across, the left margin, in page points. */
   hintX:      number
   scale:      number
   headerHint: string
   footerHint: string
   /** A double-click in either margin opens the page template. */
   onEnter:    () => void
}

/** The empty margins of a page whose template holds nothing yet: hovering one says what a double-click there does
 *  (add a header, add a footer), and the double-click opens the template. */
export function TypstTemplateMarginZones({ top, bottom, hintX, scale, headerHint, footerHint, onEnter }: TypstTemplateMarginZonesProps) {
   const [hovered, setHovered] = useState<'top' | 'bottom' | null>(null)
   const zones: ['top' | 'bottom', PageRect, string][] = [['top', top, headerHint], ['bottom', bottom, footerHint]]
   return (
      <>
         {zones.map(([side, rect]) => (
            <div
               key={side}
               onMouseEnter={() => setHovered(side)}
               onMouseLeave={() => setHovered(current => (current === side ? null : current))}
               onClick={event => event.stopPropagation()}
               onDoubleClick={event => { event.stopPropagation(); onEnter() }}
               className="absolute cursor-default hover:bg-(--paper-template)/6 hover:outline-dashed hover:outline-[1.5px] hover:-outline-offset-[1.5px] hover:outline-(--paper-template)"
               style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }}
            />
         ))}
         {zones.map(([side, rect, hint]) => hovered === side && (
            <TypstTemplateHint
               key={`hint-${side}`}
               point={{ x: hintX, y: rect.y + Math.min(HINT_DROP_MM * PT_PER_MM, rect.height / 3) }}
               scale={scale}
               text={hint}
            />
         ))}
      </>
   )
}
