/*
 * The dashed outline of the grid cell the selected node sits in, so the room its Align content works in shows.
 * Chrome only: never printed, transparent to the pointer. In the page template's hue for template content.
 */

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

interface TypstCellOutlineProps {
   box:        PageRect
   scale:      number
   isTemplate: boolean
}

export function TypstCellOutline({ box, scale, isTemplate }: TypstCellOutlineProps) {
   return (
      <div
         aria-hidden="true"
         data-cell-outline=""
         className={`pointer-events-none absolute rounded-[2px] outline-1 outline-dashed ${isTemplate ? 'outline-(--paper-template)/75' : 'outline-(--paper-accent)/75'}`}
         style={{ left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale }}
      />
   )
}
