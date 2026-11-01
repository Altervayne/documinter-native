// -- React Imports --
import { useState } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { formatFieldValue, formatPressDate } from '../../lib/typst/model/pressFormat'
import { plainItemType } from '../../lib/typst/model/pressFields'
import { rawValueText, tokensOf, tokensValueText } from '../../lib/typst/press/sampleValues'

// -- Component Imports --
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { DateField } from '../../molecules/DateField'
import { TokenField } from '../../molecules/TokenField'
import { ColorCell } from './ColorCell'
import { ImageCell } from './ImageCell'
import { WrappedTextCell } from './WrappedTextCell'

// -- Type Imports --
import type { JsonStep, JsonValue } from '../../lib/typst/model/jsonText'
import type { PressLocale } from '../../lib/typst/model/pressFormat'
import type { DataField } from '../../lib/typst/model/types'
import type { CellTools } from './cellTools'

// #########
// # TYPES #
// #########

/** Writes a value; `gesture` groups the writes of one pick into one undo step. */
export type WriteValue = (steps: readonly JsonStep[], valueText: string, gesture?: string) => void

export interface ValueInputProps {
   field:     DataField
   value:     JsonValue | undefined
   steps:     JsonStep[]
   id:        string
   isProblem: boolean
   locale:    PressLocale
   tools:     CellTools
   onWrite:   WriteValue
   /** Inside a grid: a borderless input that shows its box on hover and focus. */
   compact?:  boolean
   /** In a table that wraps its text: a text value shows three lines idle and all of them while edited. */
   wraps?:    boolean
   /** Enter in a text value: the typed text is committed, then this runs (the outline adds an item below). */
   onEnter?:  () => void
   /** Text that is not a number goes back to the committed value when the field is left, instead of staying flagged. */
   revertsInvalid?: boolean
}

const TEXT_INPUT_CLASS = 'w-full min-w-0 rounded-md border border-border bg-control px-[7px] py-[3px] text-xs text-text outline-none focus:border-accent-fill/60'

// A value the validation flags: a yellow border and tint, like a number field holding text that is not a number.
const PROBLEM_CLASS = 'border-yellow/75 bg-yellow/8'

const GRID_INPUT_CLASS = 'w-full rounded border border-transparent bg-transparent px-[5px] py-[2px] text-[11.5px] text-text outline-none hover:border-border focus:border-accent-fill/60 focus:bg-control'

// #########
// # INPUT #
// #########

/** One value, by its field's type: text, a number with its formatted value, an ISO date with the date written
 *  out, true or false, a color or an image with its picker, or the items of an array of plain values as tokens. */
export function ValueInput({ field, value, steps, id, isProblem, locale, tools, onWrite, compact, wraps, onEnter, revertsInvalid }: ValueInputProps) {
   const { t } = useLang()
   const itemType = plainItemType(field)
   if (itemType !== null) {
      return (
         <TokenField
            id={id}
            tokens={tokensOf(value)}
            onChange={tokens => onWrite(steps, tokensValueText(tokens, itemType))}
            placeholder={t.fieldTokenHint}
            ariaLabel={field.key}
            removeLabel={t.fieldTokenRemove}
            className={`min-w-0 flex-1 ${isProblem ? PROBLEM_CLASS : ''}`}
         />
      )
   }
   switch (field.type) {
      case 'number':
         return (
            <NumberField
               id={id}
               value={typeof value === 'number' ? value : null}
               rawText={typeof value === 'number' ? undefined : rawValueText(value)}
               allowEmpty
               ariaLabel={field.key}
               invalidHint={t.fieldNotANumber}
               echo={compact ? undefined : formatFieldValue(field, value, locale)}
               onCommit={next => onWrite(steps, next === null ? 'null' : String(next))}
               revertsInvalid={revertsInvalid}
               unstyled={compact}
               inputClassName={`${compact ? GRID_INPUT_CLASS : ''} ${isProblem ? PROBLEM_CLASS : ''}`}
               className={compact ? 'w-full' : 'min-w-0 flex-1 [&>input]:w-[110px] [&>input]:flex-none'}
            />
         )
      case 'date':
         return (
            <DateField
               id={id}
               value={typeof value === 'string' ? value : null}
               rawText={typeof value === 'string' ? undefined : rawValueText(value)}
               allowEmpty
               ariaLabel={field.key}
               invalidHint={t.fieldNotADate}
               echo={compact ? undefined : formatPressDate(value, locale)}
               unstyled={compact}
               onCommit={next => onWrite(steps, next === null ? 'null' : JSON.stringify(next))}
               inputClassName={`${compact ? GRID_INPUT_CLASS : ''} ${isProblem ? PROBLEM_CLASS : ''}`}
               className={compact ? 'w-full' : 'min-w-0 flex-1 [&>input]:w-[110px] [&>input]:flex-none'}
            />
         )
      case 'boolean':
         return (
            <SegmentedIconToggle<'true' | 'false' | ''>
               options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]}
               value={value === true ? 'true' : value === false ? 'false' : ''}
               onChange={next => { if (next !== '') onWrite(steps, next) }}
               ariaLabel={field.key}
            />
         )
      case 'color':
         return <ColorCell id={id} fieldKey={field.key} value={value} steps={steps} isProblem={isProblem} tools={tools} onWrite={onWrite} compact={compact} />
      case 'image':
         return <ImageCell id={id} fieldKey={field.key} value={value} steps={steps} isProblem={isProblem} tools={tools} onWrite={onWrite} />
      default:
         if (wraps === true) {
            return <WrappedTextCell id={id} value={value} isProblem={isProblem} ariaLabel={field.key} onCommit={text => onWrite(steps, JSON.stringify(text))} onEnter={onEnter} />
         }
         return <TextValueInput id={id} value={value} isProblem={isProblem} compact={compact} ariaLabel={field.key} onCommit={text => onWrite(steps, JSON.stringify(text))} onEnter={onEnter} />
   }
}

interface TextValueInputProps {
   id:        string
   value:     JsonValue | undefined
   isProblem: boolean
   compact?:  boolean
   ariaLabel: string
   onCommit:  (text: string) => void
   onEnter?:  () => void
}

function TextValueInput({ id, value, isProblem, compact, ariaLabel, onCommit, onEnter }: TextValueInputProps) {
   const [draft, setDraft] = useState<string | null>(null)
   const committed = typeof value === 'string' ? value : rawValueText(value) ?? ''

   function commitDraft(): void {
      if (draft !== null && (draft !== committed || typeof value !== 'string')) onCommit(draft)
      setDraft(null)
   }

   return (
      <input
         id={id}
         type="text"
         spellCheck={false}
         autoComplete="off"
         aria-label={ariaLabel}
         value={draft ?? committed}
         className={`${compact ? GRID_INPUT_CLASS : TEXT_INPUT_CLASS} ${isProblem ? PROBLEM_CLASS : ''}`}
         onChange={event => setDraft(event.target.value)}
         onKeyDown={event => {
            if (event.key !== 'Enter') return
            if (onEnter === undefined) {
               event.currentTarget.blur()
               return
            }
            event.preventDefault()
            commitDraft()
            onEnter()
         }}
         onBlur={commitDraft}
      />
   )
}
