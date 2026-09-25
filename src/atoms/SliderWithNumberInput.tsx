/*
 * A range slider coupled to an editable number field: drag or type an exact value. Both share one
 * stored (raw) value; a typed value is clamped into [min, max] and snapped to the nearest step. The
 * `displayScale` / `unit` let the number field show a friendlier unit (a 0..1 opacity typed as
 * 0..100 percent) while the raw value and slider never leave the stored domain.
 */

import { clampToStep } from '../lib/sliderClamp'
import { NumberField } from './NumberField'
import { Slider } from './Slider'

// ###########
// # HELPERS #
// ###########

/** Round a value to a fixed number of decimals, for display only (never mutates the stored value). */
function roundToPrecision(value: number, precision: number): number {
   const factor = 10 ** precision
   return Math.round(value * factor) / factor
}

// #############
// # COMPONENT #
// #############

interface SliderWithNumberInputProps {
   label:    string
   value:    number   // the raw, stored value, the same domain the slider's min/max/step describe
   min:      number
   max:      number
   step:     number
   onChange: (next: number) => void
   /** Multiplies the raw value for the number field's display/typing domain (default 1 = no scaling). */
   displayScale?: number
   /** Suffix shown after the number field, e.g. 'px', '°', '%'. */
   unit?: string
   /** Decimal places the DISPLAYED (scaled) value is rounded to. Defaults to 0 (whole numbers). */
   displayPrecision?: number
}

export function SliderWithNumberInput({
   label, value, min, max, step, onChange,
   displayScale = 1, unit, displayPrecision = 0,
}: SliderWithNumberInputProps) {
   const displayValue = roundToPrecision(value * displayScale, displayPrecision)

   return (
      <label className="presentation-field">
         <span className="presentation-field-label">{label}</span>
         <div className="presentation-range-row">
            <Slider className="presentation-range" value={value} min={min} max={max} step={step} onChange={onChange} ariaLabel={label} />
            <span className="presentation-number-wrap">
               <NumberField
                  inputClassName="presentation-number"
                  value={displayValue}
                  min={min * displayScale}
                  max={max * displayScale}
                  step={step * displayScale}
                  liveCommit
                  ariaLabel={label}
                  onCommit={typed => { if (typed !== null) onChange(clampToStep(typed / displayScale, min, max, step)) }}
               />
               {unit && <span className="presentation-number-unit">{unit}</span>}
            </span>
         </div>
      </label>
   )
}
