// -- Icon Imports --
import { LayoutTemplate, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Type Imports --
import type { GuideDragView } from '../hooks/useTypstGuideDrag'

// -- Utils Imports --
import { formatLength } from '../lib/lengthUnits'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// #############
// # CONSTANTS #
// #############

// The labels' distance from the pointer.
const POINTER_GAP_PX = 14

// The labels stack under the pointer, 4 px apart, and move together to stay in the window.
const STACK_CLASS = 'pointer-events-none fixed z-[50] flex flex-col items-start gap-1 whitespace-nowrap'
const PILL_CLASS = 'rounded bg-accent-fill px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 text-on-accent shadow-lg'
const LABEL_CLASS = 'flex items-center gap-1.5 rounded bg-raised px-1.5 py-0.5 text-[11px] font-medium leading-4 shadow-lg'

// #############
// # COMPONENT #
// #############

/** What a guide drag says by the pointer: where the guide lands ("Y 186 mm") and, for a new guide, that it shows on
 *  every page of its template; over a ruler or off the paper, that releasing removes it. */
export function TypstGuideDragLabels({ drag }: { drag: GuideDragView }) {
   const { t } = useLang()
   const format = useLengthFormat()
   if (!drag.removing && drag.mm === null) return null
   const readout = (drag.axis === 'vertical' ? t.typstGuideReadoutX : t.typstGuideReadoutY).replace('{length}', () => formatLength(drag.mm ?? 0, format))
   return (
      <TypstCanvasLabel
         className={STACK_CLASS}
         style={{ left: drag.clientX + POINTER_GAP_PX, top: drag.clientY + POINTER_GAP_PX }}
         flip={{ side: 'below', gap: POINTER_GAP_PX, across: 0 }}
      >
         {drag.removing ? (
            <span data-guide-label="remove" className={`${LABEL_CLASS} text-text`}>
               <Trash2 size={12} className="text-muted" />
               {t.typstGuideRelease}
            </span>
         ) : (
            <>
               <span data-guide-label="readout" className={PILL_CLASS}>{readout}</span>
               {drag.kind === 'create' && (
                  <span data-guide-label="template" className={`${LABEL_CLASS} border border-border text-muted`}>
                     <LayoutTemplate size={12} />
                     {t.typstGuideOnEveryPage.replace('{template}', () => drag.templateName)}
                  </span>
               )}
            </>
         )}
      </TypstCanvasLabel>
   )
}
