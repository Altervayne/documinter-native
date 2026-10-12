/*
 * A range slider coupled to an editable number field: drag or type an exact value. Both share one
 * stored (raw) value; a typed value is clamped into [min, max] and snapped to the nearest step. The
 * `displayScale` / `unit` let the number field show a friendlier unit (a 0..1 opacity typed as
 * 0..100 percent) while the raw value and slider never leave the stored domain.
 *
 * In length mode the value is millimetres and the field is a LengthField: it shows the app's unit, takes any
 * unit typed, commits on Enter or blur, and refuses a value out of range rather than clamping it. A typed length is
 * kept as typed, never snapped to the slider's step, which is the unit's own (a sixteenth of an inch, a point).
 */

import { useLengthUnit } from '../contexts/LengthUnitContext'
import { MM_PER_UNIT, UNIT_STEPS, enteredMillimetres, roundMillimetres, storedMillimetres } from '../lib/lengthUnits'
import { clampToStep } from '../lib/sliderClamp'
import { LengthField } from './LengthField'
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
   /** The value is a length in millimetres, shown and typed in the app's unit; `step`, `unit` and the display
    *  options are then unused. */
   isLength?: boolean
}

export function SliderWithNumberInput({
   label, value, min, max, step, onChange,
   displayScale = 1, unit, displayPrecision = 0, isLength,
}: SliderWithNumberInputProps) {
   if (isLength) return <LengthSlider label={label} valueMm={value} minMm={min} maxMm={max} onChange={onChange} />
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

// ###############
// # LENGTH MODE #
// ###############

interface LengthSliderProps {
   label:    string
   valueMm:  number
   minMm:    number
   maxMm:    number
   onChange: (nextMm: number) => void
}

function LengthSlider({ label, valueMm, minMm, maxMm, onChange }: LengthSliderProps) {
   const { unit } = useLengthUnit()
   const stepMm = UNIT_STEPS[unit] * MM_PER_UNIT[unit]

   return (
      <label className="presentation-field">
         <span className="presentation-field-label">{label}</span>
         <div className="presentation-range-row has-length-field">
            <Slider
               className="presentation-range"
               value={valueMm}
               min={minMm}
               max={maxMm}
               step={stepMm}
               onChange={next => onChange(roundMillimetres(next))}
               ariaLabel={label}
            />
            <LengthField
               inputClassName="presentation-number"
               value={storedMillimetres(valueMm)}
               range={{ minMm, maxMm }}
               ariaLabel={label}
               onCommit={typed => { if (typed !== null) onChange(enteredMillimetres(typed)) }}
            />
         </div>
      </label>
   )
}
