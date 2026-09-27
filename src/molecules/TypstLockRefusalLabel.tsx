// -- Icon Imports --
import { Ban } from 'lucide-react'

interface TypstLockRefusalLabelProps {
   /** The pointer, in page points. */
   x:     number
   y:     number
   scale: number
   text:  string
}

/** The label by the pointer when a drag on a locked page template item is refused: what holds it. */
export function TypstLockRefusalLabel({ x, y, scale, text }: TypstLockRefusalLabelProps) {
   return (
      <span
         className="pointer-events-none absolute z-40 flex items-center gap-1.5 whitespace-nowrap rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 text-text shadow-lg"
         style={{ left: x * scale + 14, top: y * scale + 12 }}
      >
         <Ban size={12} className="text-red" />
         {text}
      </span>
   )
}
