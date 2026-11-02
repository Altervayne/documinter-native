/*
 * A guide's position as a field with a unit chooser (mm, cm, in, pt, %). A length is the length field as it is; a
 * percent is a percent of the paper side the guide is measured on, typed as "50", "50 %" or "50%". The chooser changes
 * what the field shows within the lengths; moving to or from % changes what the guide stores, so the field hands its
 * caller the converted position, which lands in the same place on the paper.
 */

// -- React Imports --
import { useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Type Imports --
import type { LengthUnit } from '../lib/lengthUnits'
import type { GuidePosition, PageGuide } from '../lib/typst/model/types'
import type { PaperDimensions } from '../lib/typst/paperCatalog'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'
import { clsx } from '../lib/clsx'
import { LENGTH_UNITS, decimalText, enteredMillimetres, steppedNumber, unitName, unitSymbol } from '../lib/lengthUnits'
import { boundNumber, readPercentText } from '../lib/numberText'
import { guideMillimetres, guidePositionIn } from '../lib/typst/model/guideOperations'

// -- Component Imports --
import { LengthField } from '../atoms/LengthField'
import { SelectMenu, type SelectMenuOption } from './SelectMenu'

// #############
// # CONSTANTS #
// #############

type UnitChoice = LengthUnit | 'percent'

const GUIDE_STEPS = { mm: 0.5 }

const PERCENT_BOUNDS = { min: 0, max: 100 }

const CHOOSER_CLASS = 'h-7 -ml-px shrink-0 rounded-r-md rounded-l-none border border-border bg-control pl-1.5 pr-6 font-mono text-[0.72rem] text-muted outline-none hover:bg-hover hover:text-text focus-visible:border-accent-fill disabled:opacity-50'

// #########
// # TYPES #
// #########

interface GuidePositionFieldProps {
   position:  GuidePosition
   axis:      PageGuide['axis']
   /** The paper the guide is on: a percent is of its width (vertical) or height (horizontal). */
   paper:     PaperDimensions
   /** A position typed or chosen, in the kind the field is showing: a length in millimetres, or a percent. */
   onCommit:  (position: GuidePosition) => void
   ariaLabel: string
   id?:       string
   disabled?: boolean
   className?: string
}

// #############
// # COMPONENT #
// #############

export function GuidePositionField({ position, axis, paper, onCommit, ariaLabel, id, disabled, className }: GuidePositionFieldProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   // The length unit the field shows; null follows the app's unit. A percent guide shows percent whatever this holds.
   const [chosenUnit, setChosenUnit] = useState<LengthUnit | null>(null)
   const isPercent = position.unit === 'percent'
   const lengthUnit = chosenUnit ?? format.unit
   const millimetres = guideMillimetres({ axis, at: position }, paper)
   const side = axis === 'vertical' ? paper.width : paper.height

   function chooseUnit(unit: UnitChoice): void {
      if (unit === 'percent') {
         if (!isPercent) onCommit(guidePositionIn('percent', millimetres, axis, paper))
         return
      }
      setChosenUnit(unit)
      if (isPercent) onCommit(guidePositionIn('mm', millimetres, axis, paper))
   }

   const options: SelectMenuOption<UnitChoice>[] = [
      ...LENGTH_UNITS.map(unit => ({ value: unit, label: unitSymbol(unit, format), title: unitName(unit, t) })),
      { value: 'percent', label: '%', title: t.typstUnitPercent },
   ]
   const chooser = (
      <SelectMenu<UnitChoice>
         options={options}
         value={isPercent ? 'percent' : lengthUnit}
         onChange={chooseUnit}
         ariaLabel={t.typstGuideUnitChoose}
         disabled={disabled}
         className={CHOOSER_CLASS}
      />
   )

   if (isPercent) {
      return (
         <PercentInput
            value={position.value}
            onCommit={value => onCommit({ unit: 'percent', value })}
            chooser={chooser}
            ariaLabel={ariaLabel}
            id={id}
            disabled={disabled}
            className={className}
         />
      )
   }
   return (
      <LengthField
         id={id}
         fixedUnit={lengthUnit}
         value={{ unit: 'mm', value: millimetres }}
         range={{ minMm: 0, maxMm: side }}
         steps={GUIDE_STEPS}
         ariaLabel={ariaLabel}
         disabled={disabled}
         trailing={chooser}
         onCommit={value => { if (value !== null) onCommit(guidePositionIn('mm', enteredMillimetres(value), axis, paper)) }}
         className={clsx('guide-position-field', className)}
      />
   )
}

// ###################
// # PERCENT INPUT   #
// ###################

interface PercentInputProps {
   value:     number
   onCommit:  (value: number) => void
   chooser:   ReactNode
   ariaLabel: string
   id?:       string
   disabled?: boolean
   className?: string
}

/** The length field's behavior for a percent: Enter and blur commit, Escape puts the value back, the arrows step one
 *  (Shift ten), and text that is not a percent from 0 to 100 is refused with a line saying why. */
function PercentInput({ value, onCommit, chooser, ariaLabel, id, disabled, className }: PercentInputProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const [draft, setDraft] = useState<string | null>(null)
   const [refusal, setRefusal] = useState<'invalid' | 'range' | null>(null)
   const shownText = decimalText(value, 4, format.decimalSeparator)
   const text = draft ?? shownText

   /** Commits `typed` when it changed and is acceptable; false when it is refused and must stay in the field. */
   function commitText(typed: string): boolean {
      const reading = readPercentText(typed)
      if (reading.kind === 'empty') {
         setRefusal(null)
         return true
      }
      if (reading.kind === 'invalid') {
         setRefusal('invalid')
         return false
      }
      if (reading.value < PERCENT_BOUNDS.min || reading.value > PERCENT_BOUNDS.max) {
         setRefusal('range')
         return false
      }
      setRefusal(null)
      if (boundNumber(reading.value, PERCENT_BOUNDS) !== value) onCommit(boundNumber(reading.value, PERCENT_BOUNDS))
      return true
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
         const reading = readPercentText(text)
         const current = reading.kind === 'number' ? reading.value : value
         const next = boundNumber(steppedNumber(current, 1, event.key === 'ArrowUp' ? 1 : -1, event.shiftKey ? 10 : 1), PERCENT_BOUNDS)
         setRefusal(null)
         setDraft(decimalText(next, 4, format.decimalSeparator))
         if (next !== value) onCommit(next)
      }
   }

   const help = refusal === null
      ? null
      : refusal === 'invalid'
         ? t.fieldNotANumber
         : t.typstLengthRange.replace('{min}', () => '0 %').replace('{max}', () => '100 %')

   return (
      <span className={clsx('length-field guide-position-field', className)}>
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
               value={text}
               className="number-field-input"
               onFocus={() => setDraft(text)}
               onChange={event => {
                  setDraft(event.target.value)
                  setRefusal(null)
               }}
               onKeyDown={handleKeyDown}
               onBlur={() => { if (commitText(text)) setDraft(null) }}
            />
            {chooser}
         </span>
         {help !== null && <span className="length-field-help is-invalid">{help}</span>}
      </span>
   )
}
