// -- Icon Imports --
import { LayoutTemplate, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Type Imports --
import type { GuideDragView } from '../hooks/useTypstGuideDrag'

// -- Utils Imports --
import { formatLength } from '../lib/lengthUnits'

// #############
// # CONSTANTS #
// #############

// The labels' distance from the pointer, and the second label's under the first.
const POINTER_GAP_PX = 14
const SECOND_LINE_PX = 22

const PILL_CLASS = 'pointer-events-none fixed z-[50] whitespace-nowrap rounded bg-accent-fill px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 text-on-accent shadow-lg'
const LABEL_CLASS = 'pointer-events-none fixed z-[50] flex items-center gap-1.5 whitespace-nowrap rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 shadow-lg'

// #############
// # COMPONENT #
// #############

/** What a guide drag says by the pointer: where the guide lands ("Y 186 mm") and, for a new guide, that it shows on
 *  every page of its template; over a ruler or off the paper, that releasing removes it. */
export function TypstGuideDragLabels({ drag }: { drag: GuideDragView }) {
   const { t } = useLang()
   const format = useLengthFormat()
   const left = drag.clientX + POINTER_GAP_PX
   const top = drag.clientY + POINTER_GAP_PX
   if (drag.removing) {
      return (
         <span data-guide-label="remove" className={`${LABEL_CLASS} text-text`} style={{ left, top }}>
            <Trash2 size={12} className="text-red" />
            {t.typstGuideRelease}
         </span>
      )
   }
   if (drag.mm === null) return null
   const readout = (drag.axis === 'vertical' ? t.typstGuideReadoutX : t.typstGuideReadoutY).replace('{length}', () => formatLength(drag.mm ?? 0, format))
   return (
      <>
         <span data-guide-label="readout" className={PILL_CLASS} style={{ left, top }}>{readout}</span>
         {drag.kind === 'create' && (
            <span data-guide-label="template" className={`${LABEL_CLASS} text-muted`} style={{ left, top: top + SECOND_LINE_PX }}>
               <LayoutTemplate size={12} />
               {t.typstGuideOnEveryPage.replace('{template}', () => drag.templateName)}
            </span>
         )}
      </>
   )
}
