// -- Type Imports --
import type { LengthUnit } from '../../lib/lengthUnits'

// -- Utils Imports --
import { PT_PER_MM } from '../../lib/typst/pageContentArea'
import { RULER_SIZE_PX, TICK_LENGTH_PX, rulerLabelText, rulerTicks, tickPlan } from '../../lib/typst/rulerScale'

// #############
// # CONSTANTS #
// #############

// Where a label sits beside its tick: past the tick, and its baseline (top ruler) or its foot (left ruler) inside.
const LABEL_GAP_PX = 2
const LABEL_BASELINE_PX = 9

// #########
// # TYPES #
// #########

interface RulerTicksProps {
   side:             'top' | 'left'
   /** The paper's edge, in content pixels along the ruler. */
   originPx:         number
   pxPerPt:          number
   /** The paper's side along the ruler, in millimetres. */
   extentMm:         number
   unit:             LengthUnit
   decimalSeparator: string
}

// #############
// # COMPONENT #
// #############

/** The ticks and labels along one page edge, counting from the paper's edge in the unit. The left ruler's labels
 *  turn to read upward. */
export function RulerTicks({ side, originPx, pxPerPt, extentMm, unit, decimalSeparator }: RulerTicksProps) {
   const pxPerMm = pxPerPt * PT_PER_MM
   const ticks = rulerTicks(extentMm, tickPlan(unit, pxPerMm))
   return (
      <g data-ruler-ticks="">
         {ticks.map(tick => {
            // Half a pixel off the grid, so a one pixel line stays one pixel wide.
            const at = Math.round(originPx + tick.offsetMm * pxPerMm) + 0.5
            const inner = RULER_SIZE_PX - TICK_LENGTH_PX[tick.kind]
            const label = tick.kind === 'label' ? rulerLabelText(tick.value, decimalSeparator) : null
            return side === 'top' ? (
               <g key={tick.offsetMm}>
                  <line className="typst-ruler-tick" x1={at} y1={inner} x2={at} y2={RULER_SIZE_PX} />
                  {label !== null && <text className="typst-ruler-label" x={at + LABEL_GAP_PX} y={LABEL_BASELINE_PX}>{label}</text>}
               </g>
            ) : (
               <g key={tick.offsetMm}>
                  <line className="typst-ruler-tick" x1={inner} y1={at} x2={RULER_SIZE_PX} y2={at} />
                  {label !== null && (
                     <text
                        className="typst-ruler-label"
                        textAnchor="end"
                        transform={`translate(${LABEL_BASELINE_PX} ${at + LABEL_GAP_PX}) rotate(-90)`}
                     >
                        {label}
                     </text>
                  )}
               </g>
            )
         })}
      </g>
   )
}
