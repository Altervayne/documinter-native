/*
 * The app's length input: NumberField's look, with its own rules. It shows the stored length in the app's unit,
 * rounded, and writes only when its text changes, so tabbing through a field that shows 0.98 in for 25 mm never
 * rounds the value. Any unit can be typed ("2,5cm", '1"', "12 pt"); a bare number is in the shown unit. Enter and
 * blur commit, Escape puts the shown value back; there is no commit per keystroke, since a unit arrives after the
 * digits. An unknown unit or a value out of range is refused with a line saying why, and nothing is written. After a
 * value typed in another unit, a muted line gives the conversion ("1 in = 25.4 mm"). Hovering shows the stored
 * value. Arrow keys step to the next multiple of the unit's step (Shift ten steps), each step a commit. A caller's
 * `trailing` control (a unit chooser) takes the place of the unit text; the help line sits below the field, or above it.
 */

// -- React Imports --
import { useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import {
   MM_PER_UNIT, UNIT_STEPS, decimalText, formatLength, formatStored, lengthNumber, parseLength, steppedNumber, unitSymbol,
} from '../lib/lengthUnits'

// -- Type Imports --
import type { EnteredLength, LengthFormat, LengthUnit, StoredLength } from '../lib/lengthUnits'
import type { T } from '../lib/i18n'

// -- Style Imports --
import './fieldControls.css'

// #########
// # TYPES #
// #########

interface LengthFieldProps {
   /** The stored length; null for none. */
   value:           StoredLength | null
   /** A length entered and accepted; null when an emptied field clears it (`allowEmpty`). */
   onCommit:        (length: EnteredLength | null) => void
   /** The lengths the field takes, in millimetres; a value outside is refused with the range in the unit. */
   range?:          LengthRange
   /** One arrow press per unit, where it differs from the unit's own step. */
   steps?:          Partial<Record<LengthUnit, number>>
   /** Whether an emptied field commits null; otherwise it goes back to the stored value. */
   allowEmpty?:     boolean
   /** Shows this unit whatever the app's unit (a stroke weight stays in points). */
   fixedUnit?:      LengthUnit
   placeholder?:    string
   ariaLabel:       string
   disabled?:       boolean
   className?:      string
   inputClassName?: string
   /** The input's id, so a label or a focus request can reach it. */
   id?:             string
   /** Drawn after the input in place of the unit text, for a control that picks the unit. */
   trailing?:       ReactNode
   /** Where the line saying why a value was refused shows. Default below. */
   helpPlacement?:  'below' | 'above'
}

export interface LengthRange {
   minMm: number
   maxMm: number
}

type Refusal = 'invalid' | 'unknownUnit' | 'range'

// ###########
// # HELPERS #
// ###########

function storedMillimetres(value: StoredLength): number {
   return value.unit === 'pt' ? value.value * MM_PER_UNIT.pt : value.value
}

function bounded(mm: number, range: LengthRange | undefined): number {
   return range === undefined ? mm : Math.min(range.maxMm, Math.max(range.minMm, mm))
}

function isOutside(mm: number, range: LengthRange | undefined): boolean {
   return range !== undefined && (mm < range.minMm - 1e-9 || mm > range.maxMm + 1e-9)
}

function refusalText(refusal: Refusal, format: LengthFormat, range: LengthRange | undefined, t: T): string {
   if (refusal === 'unknownUnit') return t.typstLengthUnitInvalid
   if (refusal === 'invalid' || range === undefined) return t.fieldNotANumber
   return t.typstLengthRange
      .replace('{min}', () => formatLength(range.minMm, format))
      .replace('{max}', () => formatLength(range.maxMm, format))
}

// #############
// # COMPONENT #
// #############

export function LengthField({
   value, onCommit, range, steps, allowEmpty, fixedUnit, placeholder, ariaLabel, disabled, className,
   inputClassName, id, trailing, helpPlacement = 'below',
}: LengthFieldProps) {
   const { t } = useLang()
   const appFormat = useLengthFormat()
   const format: LengthFormat = fixedUnit === undefined ? appFormat : { ...appFormat, unit: fixedUnit }
   const unit = format.unit
   // While focused, the typed text is the truth, so a partial "2,5c" is never reformatted under the caret.
   const [draft, setDraft] = useState<string | null>(null)
   const [refusal, setRefusal] = useState<Refusal | null>(null)
   const [converted, setConverted] = useState<EnteredLength | null>(null)

   const valueMm = value === null ? null : storedMillimetres(value)
   const shownText = valueMm === null ? '' : lengthNumber(valueMm, format)
   const text = draft ?? shownText
   const carriesUnit = /[^\d\s.,+\-\u2212]/.test(text)
   // The conversion line holds while the field still shows the length it was about (an undo drops it).
   const conversion = converted !== null && valueMm !== null && Math.abs(converted.mm - valueMm) < 0.001 ? converted : null

   /** Commits `typed` when it changed and is acceptable; false when it is refused and must stay in the field. */
   function commitText(typed: string): boolean {
      const reading = parseLength(typed, unit)
      if (reading.kind === 'empty') {
         if (allowEmpty && value !== null) onCommit(null)
         setRefusal(null)
         return true
      }
      if (reading.kind !== 'length') {
         setRefusal(reading.kind)
         return false
      }
      // The number the field showed, in the unit it showed it in: nothing to write, whatever the rounding hides.
      if (valueMm !== null && reading.unit === unit && reading.number === Number(shownText.replace(format.decimalSeparator, '.'))) {
         setRefusal(null)
         return true
      }
      if (isOutside(reading.mm, range)) {
         setRefusal('range')
         return false
      }
      setRefusal(null)
      setConverted(reading.typedUnit !== null && reading.typedUnit !== unit ? { mm: reading.mm, unit: reading.unit, number: reading.number } : null)
      onCommit({ mm: reading.mm, unit: reading.unit, number: reading.number })
      return true
   }

   function step(direction: 1 | -1, presses: number): void {
      const reading = parseLength(text, unit)
      const currentMm = reading.kind === 'length' ? reading.mm : valueMm ?? 0
      const unitStep = steps?.[unit] ?? UNIT_STEPS[unit]
      const steppedMm = bounded(steppedNumber(currentMm / MM_PER_UNIT[unit], unitStep, direction, presses) * MM_PER_UNIT[unit], range)
      const number = Math.round(steppedMm / MM_PER_UNIT[unit] * 1e9) / 1e9
      setRefusal(null)
      setConverted(null)
      setDraft(lengthNumber(steppedMm, format))
      if (valueMm === null || Math.abs(steppedMm - valueMm) > 1e-9) onCommit({ mm: steppedMm, unit, number })
   }

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.key === 'Enter') {
         event.preventDefault()
         if (commitText(text)) setDraft(null)
         return
      }
      if (event.key === 'Escape') {
         if (draft !== null || refusal !== null) {
            event.preventDefault()
            event.stopPropagation()
            setDraft(null)
            setRefusal(null)
         }
         return
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
         event.preventDefault()
         step(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey ? 10 : 1)
      }
   }

   const help = refusal !== null
      ? refusalText(refusal, format, range, t)
      : conversion === null
         ? null
         : t.typstLengthConverted
            .replace('{typed}', () => `${decimalText(conversion.number, 4, format.decimalSeparator)} ${unitSymbol(conversion.unit, format)}`)
            .replace('{length}', () => formatLength(conversion.mm, format))

   return (
      <span className={clsx('length-field', className)}>
         <span className={clsx('number-field', refusal !== null && 'is-invalid')}>
            <input
               id={id}
               type="text"
               inputMode="decimal"
               autoComplete="off"
               spellCheck={false}
               aria-label={ariaLabel}
               aria-invalid={refusal !== null || undefined}
               disabled={disabled}
               placeholder={placeholder}
               title={value === null ? undefined : t.typstLengthExactly.replace('{length}', () => formatStored(value, format))}
               value={text}
               className={clsx('number-field-input', inputClassName)}
               onFocus={() => setDraft(text)}
               onChange={event => {
                  setDraft(event.target.value)
                  setRefusal(null)
                  setConverted(null)
               }}
               onKeyDown={handleKeyDown}
               onBlur={() => { if (commitText(text)) setDraft(null) }}
            />
            {trailing ?? (!carriesUnit && <span className="number-field-unit">{unitSymbol(unit, format)}</span>)}
         </span>
         {help !== null && <span className={clsx('length-field-help', refusal !== null && 'is-invalid', helpPlacement === 'above' && 'is-above')}>{help}</span>}
      </span>
   )
}
