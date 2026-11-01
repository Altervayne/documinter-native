/*
 * The app's number input: a text field, right-aligned in tabular digits, never the browser's spinner. Arrow
 * keys step (Shift steps ten times further), Enter and blur commit, Escape puts the committed value back. Text
 * that is not a number turns the field yellow with a hint and is never committed. An `unstyled` (compact) field has
 * no room for the hint beside it: the yellow text flags it, and the hint rides on the input as its tooltip and its
 * accessible description. With `liveCommit` every valid keystroke commits too, for the fields that always followed
 * the typing.
 */

// -- React Imports --
import { useId, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { boundNumber, numberEditText, readNumberText, stepNumber } from '../lib/numberText'

// -- Style Imports --
import './fieldControls.css'

// #########
// # TYPES #
// #########

interface NumberFieldProps {
   /** The committed value; null for none. */
   value:        number | null
   /** Text shown instead of the value while not editing: data that holds something other than a number. */
   rawText?:     string
   onCommit:     (value: number | null) => void
   min?:         number
   max?:         number
   /** One arrow press. Default 1. */
   step?:        number
   integer?:     boolean
   /** Whether an emptied field commits null; otherwise it goes back to the committed value. */
   allowEmpty?:  boolean
   /** Commit each valid keystroke as well as on Enter and blur. */
   liveCommit?:  boolean
   /** Text that is not a number goes back to the committed value when the field is left, instead of staying flagged. */
   revertsInvalid?: boolean
   /** The value as it prints, shown muted after the field ("= 1 400,00 EUR"). */
   echo?:        string | null
   /** The hint shown in place of the echo while the text is not a number. */
   invalidHint?: string
   /** A unit shown after the field ("px", "%"). */
   unit?:        string
   placeholder?: string
   ariaLabel:    string
   disabled?:    boolean
   className?:   string
   inputClassName?: string
   /** Drops the field's own box look, for a surface that draws its inputs its own way (`inputClassName`). */
   unstyled?:    boolean
   style?:       CSSProperties
   /** The input's id, so a problem link can focus it. */
   id?:          string
   /** Called after the field takes the focus and after it commits on blur. */
   onFocus?:     () => void
   onBlur?:      () => void
}

// #############
// # COMPONENT #
// #############

export function NumberField({
   value, rawText, onCommit, min, max, step = 1, integer, allowEmpty, liveCommit, revertsInvalid, echo, invalidHint, unit, placeholder,
   ariaLabel, disabled, className, inputClassName, unstyled, style, id, onFocus, onBlur,
}: NumberFieldProps) {
   // While focused, the typed text is the truth, so a partial "1" of "150" is never reformatted under the caret.
   const [draft, setDraft] = useState<string | null>(null)
   const bounds = { min, max, integer }
   const shown = draft ?? rawText ?? numberEditText(value)
   const reading = readNumberText(shown)
   const isInvalid = reading.kind === 'invalid'
   const hintId = useId()
   const hintInline = isInvalid && invalidHint !== undefined && unstyled !== true
   const hintOnInput = isInvalid && invalidHint !== undefined && unstyled === true

   function commitText(text: string): void {
      const next = readNumberText(text)
      if (next.kind === 'invalid') return
      if (next.kind === 'empty') {
         // Raw text that is not of the type clears too, so a bad value never has to be fixed before it can go.
         if (allowEmpty && (value !== null || rawText !== undefined)) onCommit(null)
         return
      }
      const bounded = boundNumber(next.value, bounds)
      if (bounded !== value) onCommit(bounded)
   }

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.key === 'Enter') {
         event.preventDefault()
         commitText(shown)
         if (readNumberText(shown).kind !== 'invalid') setDraft(null)
         return
      }
      if (event.key === 'Escape') {
         if (draft !== null) {
            event.preventDefault()
            event.stopPropagation()
            setDraft(null)
         }
         return
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
         event.preventDefault()
         const current = reading.kind === 'number' ? reading.value : value
         const next = stepNumber(current, event.shiftKey ? step * 10 : step, event.key === 'ArrowUp' ? 1 : -1, bounds)
         setDraft(numberEditText(next))
         if (next !== value) onCommit(next)
      }
   }

   return (
      <span className={clsx('number-field', isInvalid && 'is-invalid', className)} style={style}>
         <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-label={ariaLabel}
            aria-invalid={isInvalid || undefined}
            aria-describedby={hintOnInput ? hintId : undefined}
            title={hintOnInput ? invalidHint : undefined}
            disabled={disabled}
            placeholder={placeholder}
            value={shown}
            className={clsx(unstyled ? 'number-field-bare' : 'number-field-input', inputClassName)}
            onFocus={() => {
               setDraft(shown)
               onFocus?.()
            }}
            onChange={event => {
               setDraft(event.target.value)
               if (liveCommit) commitText(event.target.value)
            }}
            onKeyDown={handleKeyDown}
            onBlur={() => {
               // Text that is not a number stays in the field, flagged, rather than silently reverting (unless asked to).
               commitText(shown)
               if (!isInvalid || revertsInvalid === true) setDraft(null)
               onBlur?.()
            }}
         />
         {unit !== undefined && <span className="number-field-unit">{unit}</span>}
         {hintInline && <span className="field-echo is-invalid">{invalidHint}</span>}
         {hintOnInput && <span id={hintId} className="sr-only">{invalidHint}</span>}
         {!isInvalid && echo !== undefined && echo !== null && echo !== '' && <span className="field-echo">{echo}</span>}
      </span>
   )
}
