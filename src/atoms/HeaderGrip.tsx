// -- React Imports --
import type { PointerEvent } from 'react'

// -- Icon Imports --
import { GripVertical } from 'lucide-react'

// -- Library Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

interface HeaderGripProps {
   label:          string
   /** On a window header's band. */
   band?:          boolean
   /** Starts this grip's own drag. Without it the grip is a mark on a header that drags as a whole. */
   onPointerDown?: (event: PointerEvent<HTMLSpanElement>) => void
}

// #############
// # COMPONENT #
// #############

/** The grip at the start of a draggable header: faint at rest, muted while the header (Tailwind's `group`) is
 *  hovered. A plain grip lets the press reach the header, which drags; a grip with its own drag stops it. */
export function HeaderGrip({ label, band = false, onPointerDown }: HeaderGripProps) {
   const interactive = onPointerDown !== undefined
   return (
      <span
         title={label}
         aria-label={interactive ? label : undefined}
         aria-hidden={interactive ? undefined : true}
         role={interactive ? 'button' : undefined}
         data-header-grip=""
         onPointerDown={interactive ? event => { event.stopPropagation(); onPointerDown(event) } : undefined}
         className={clsx(
            'shrink-0 w-4 h-6 flex items-center justify-center rounded cursor-grab touch-none select-none',
            band ? 'text-band-muted hover:text-band-text' : 'text-faint group-hover:text-muted',
         )}
      >
         <GripVertical size={13} />
      </span>
   )
}
