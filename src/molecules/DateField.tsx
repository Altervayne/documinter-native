/*
 * The app's date input: ISO text (YYYY-MM-DD) in a mono field, the date written out muted after it, never the
 * browser's date picker. A date that does not exist turns the field yellow with a hint and is never committed.
 * Enter and blur commit, Escape puts the committed date back.
 */

// -- React Imports --
import { useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { readIsoDateText } from '../lib/isoDateText'

// -- Style Imports --
import '../atoms/fieldControls.css'

interface DateFieldProps {
   /** The committed ISO date, or null for none. */
   value:        string | null
   /** Text shown instead of the value while not editing: data that holds something other than a date. */
   rawText?:     string
   onCommit:     (value: string | null) => void
   /** Whether an emptied field commits null; otherwise it goes back to the committed date. */
   allowEmpty?:  boolean
   /** Commit each valid keystroke as well as on Enter and blur. */
   liveCommit?:  boolean
   /** The date written out, shown muted after the field. */
   echo?:        string | null
   /** The hint shown in place of the echo while the text is not a date. */
   invalidHint?: string
   placeholder?: string
   ariaLabel:    string
   disabled?:    boolean
   className?:   string
   inputClassName?: string
   style?:       CSSProperties
   id?:          string
}

export function DateField({
   value, rawText, onCommit, allowEmpty, liveCommit, echo, invalidHint, placeholder = 'YYYY-MM-DD', ariaLabel, disabled,
   className, inputClassName, style, id,
}: DateFieldProps) {
   const [draft, setDraft] = useState<string | null>(null)
   const shown = draft ?? rawText ?? value ?? ''
   const reading = readIsoDateText(shown)
   const isInvalid = reading.kind === 'invalid'

   function commitText(text: string): void {
      const next = readIsoDateText(text)
      if (next.kind === 'invalid') return
      if (next.kind === 'empty') {
         // Raw text that is not of the type clears too, so a bad value never has to be fixed before it can go.
         if (allowEmpty && (value !== null || rawText !== undefined)) onCommit(null)
         return
      }
      if (next.value !== value) onCommit(next.value)
   }

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.key === 'Enter') {
         event.preventDefault()
         commitText(shown)
         if (!isInvalid) setDraft(null)
      } else if (event.key === 'Escape' && draft !== null) {
         event.preventDefault()
         event.stopPropagation()
         setDraft(null)
      }
   }

   return (
      <span className={clsx('date-field', isInvalid && 'is-invalid', className)} style={style}>
         <input
            id={id}
            type="text"
            autoComplete="off"
            spellCheck={false}
            aria-label={ariaLabel}
            aria-invalid={isInvalid || undefined}
            disabled={disabled}
            placeholder={placeholder}
            value={shown}
            className={clsx('date-field-input', inputClassName)}
            onFocus={() => setDraft(shown)}
            onChange={event => {
               setDraft(event.target.value)
               if (liveCommit) commitText(event.target.value)
            }}
            onKeyDown={handleKeyDown}
            onBlur={() => {
               commitText(shown)
               if (!isInvalid) setDraft(null)
            }}
         />
         {isInvalid && invalidHint !== undefined && <span className="field-echo is-invalid">{invalidHint}</span>}
         {!isInvalid && echo !== undefined && echo !== null && echo !== '' && <span className="field-echo">{echo}</span>}
      </span>
   )
}
