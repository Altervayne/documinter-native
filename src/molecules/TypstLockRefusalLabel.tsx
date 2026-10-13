// -- Icon Imports --
import { Ban } from 'lucide-react'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

interface TypstLockRefusalLabelProps {
   /** The pointer, in page points. */
   x:     number
   y:     number
   scale: number
   text:  string
}

// The label's distance right of and below the pointer.
const POINTER_OFFSET_X_PX = 14
const POINTER_OFFSET_Y_PX = 12

/** The label by the pointer when a drag on a locked page template item is refused: what holds it. */
export function TypstLockRefusalLabel({ x, y, scale, text }: TypstLockRefusalLabelProps) {
   return (
      <TypstCanvasLabel
         className="pointer-events-none absolute z-40 flex items-center gap-1.5 whitespace-nowrap rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-text shadow-lg"
         style={{ left: x * scale + POINTER_OFFSET_X_PX, top: y * scale + POINTER_OFFSET_Y_PX }}
         flip={{ side: 'below', gap: POINTER_OFFSET_Y_PX, across: 0 }}
      >
         <Ban size={12} className="text-red" />
         {text}
      </TypstCanvasLabel>
   )
}
