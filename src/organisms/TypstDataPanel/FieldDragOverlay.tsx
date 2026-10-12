// -- React Imports --
import { createPortal } from 'react-dom'

// -- Context Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { DragPuck, type DragPuckPill } from '../../molecules/DragPuck'

// -- Type Imports --
import type { DataFieldType } from '../../lib/typst/model/types'
import type { FieldRowDrag } from './useFieldRowDrag'

// Where the lifted copy hangs from the pointer: just below-right, so the line under the pointer stays visible.
const GHOST_OFFSET_X = 10
const GHOST_OFFSET_Y = 9

// The lifted copy's tilt, as it hangs and as it collapses into the puck's dot at the pointer.
const GHOST_TRANSFORM = `translate(${GHOST_OFFSET_X}px, ${GHOST_OFFSET_Y}px) rotate(-1deg)`
const FUNNELED_TRANSFORM = 'rotate(-1deg) scale(0.04)'

interface FieldDragOverlayProps {
   drag: FieldRowDrag
   name: string
   type: DataFieldType
}

/** A held field row over the app: its lifted copy under the pointer while over the Data panel, and outside it the
 *  puck the copy collapses into: in the data violet with the chip it will insert, hollowed to a ring over the caret
 *  of a text that takes it; muted with the field's name for an object or an array, which never goes into a text.
 *  Over a text that takes it, the caret shows where the chip goes. Portaled to the body so a docked or floating
 *  panel never clips it. */
export function FieldDragOverlay({ drag, name, type }: FieldDragOverlayProps) {
   const chips = useFieldChips()
   const caret = drag.textTarget?.caret ?? null
   const isOutside = !drag.isOverPanel
   const view = chips?.chipView(drag.path) ?? { prefix: '', name: drag.path }
   const pill: DragPuckPill = drag.isContainer
      ? { look: 'row', icon: <DataTypeIcon type={type} size={12} />, name }
      : { look: 'chip', prefix: view.prefix, name: view.name }
   return createPortal(
      <>
         {caret !== null && (
            <div aria-hidden="true" className="pointer-events-none fixed z-[9999] w-0.5 rounded-full bg-accent-fill" style={{ left: caret.left - 1, top: caret.top, height: caret.height }} />
         )}
         <div
            aria-hidden="true"
            data-field-ghost=""
            className="drag-funnel pointer-events-none fixed z-[10002]"
            style={{
               left:            drag.pointerX,
               top:             drag.pointerY,
               transformOrigin: '0 0',
               transform:       isOutside ? FUNNELED_TRANSFORM : GHOST_TRANSFORM,
               opacity:         isOutside ? 0 : 1,
            }}
         >
            <div className="flex h-7 items-center gap-1.5 rounded-md border border-border bg-raised px-2 text-xs text-text opacity-95 shadow-xl">
               <DataTypeIcon type={type} className="shrink-0 text-data" />
               <span className="font-mono text-[11.5px]">{name}</span>
            </div>
         </div>
         <DragPuck
            tone={drag.isContainer && drag.isRefused ? 'refused' : 'data'}
            placement="above"
            isShown={isOutside}
            isRing={caret !== null}
            startX={drag.pointerX}
            startY={drag.pointerY}
            pill={pill}
         />
      </>,
      document.body,
   )
}
