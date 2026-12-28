// -- React Imports --
import type { PointerEvent } from 'react'

// -- Icon Imports --
import { GripVertical } from 'lucide-react'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

interface TypstVeilHandleProps {
   /** The veil's top edge on page one, in page points, and the page's width. */
   topPt:       number
   pageWidthPt: number
   scale:       number
   /** The readout beside the handle ("Text starts at 51 mm"), null to hide it. */
   readout:     string | null
   title:       string
   isDragging:  boolean
   onDragStart: (event: PointerEvent<HTMLElement>) => void
}

/** The top edge of page one's veil in template mode, with the handle that drags where the text starts on the
 *  first page and its readout. */
export function TypstVeilHandle({ topPt, pageWidthPt, scale, readout, title, isDragging, onDragStart }: TypstVeilHandleProps) {
   const top = topPt * scale
   const centerX = pageWidthPt * scale / 2
   return (
      <>
         <div className="pointer-events-none absolute left-0 right-0 h-0 border-t-[1.5px] border-(--paper-template)" style={{ top }} />
         <button
            type="button"
            title={title}
            aria-label={title}
            onPointerDown={onDragStart}
            onClick={event => event.stopPropagation()}
            onDoubleClick={event => event.stopPropagation()}
            className={`absolute z-[32] flex h-3.5 w-[34px] -translate-x-1/2 -translate-y-1/2 cursor-ns-resize items-center justify-center rounded-[7px] border-[1.5px] border-(--paper-template) shadow-lg ${
               isDragging ? 'bg-template text-on-template' : 'bg-raised text-template hover:bg-template hover:text-on-template'
            }`}
            style={{ left: centerX, top }}
         >
            <GripVertical size={12} className="rotate-90" />
         </button>
         {readout !== null && (
            <TypstCanvasLabel
               className="pointer-events-none absolute z-[35] -translate-y-1/2 whitespace-nowrap rounded bg-template px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 text-on-template shadow-lg"
               style={{ left: centerX + 26, top }}
            >
               {readout}
            </TypstCanvasLabel>
         )}
      </>
   )
}
