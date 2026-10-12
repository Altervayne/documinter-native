// -- Icon Imports --
import { Ban, CornerDownRight } from 'lucide-react'

// -- Component Imports --
import { CodeMessage } from './CodeMessage'

// -- Type Imports --
import type { FieldRowDrag } from './useFieldRowDrag'

/** What a field held over the list draws in it: the insertion line at the target level, and the pill above it
 *  (or above the object it goes into) naming the new path or why the drop is refused. The ring on an object's
 *  row is the row's own. */
export function FieldDropMarks({ drag }: { drag: FieldRowDrag }) {
   const { mark, pill } = drag
   return (
      <>
         {mark !== null && mark.kind === 'line' && (
            <div aria-hidden="true" className={`field-drop-line${mark.isRefused ? ' is-refused' : ''}`} style={{ top: mark.top, left: mark.left }} />
         )}
         {pill !== null && (
            <div
               role="status"
               className={`pointer-events-none absolute right-1 z-[4] flex max-w-[calc(100%-24px)] items-center gap-[5px] rounded-md border bg-raised px-2 py-[3px] text-[11px] leading-[15px] text-text shadow-lg ${
                  pill.isRefused ? 'whitespace-normal border-[color-mix(in_srgb,var(--color-red)_60%,var(--color-border))]' : 'whitespace-nowrap border-[color-mix(in_srgb,var(--color-accent-fill)_55%,var(--color-border))]'
               }`}
               style={{ top: pill.anchor, left: pill.left ?? undefined, transform: pill.isBelow ? undefined : 'translateY(-100%)' }}
            >
               {pill.isRefused ? <Ban size={13} className="shrink-0 text-red" /> : <CornerDownRight size={13} className="shrink-0 text-accent-text" />}
               <span className="min-w-0"><CodeMessage message={pill.message} /></span>
            </div>
         )}
      </>
   )
}
