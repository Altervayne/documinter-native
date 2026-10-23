/*
 * A list of short values as pills followed by an inline input: Enter or a comma adds what was typed, Backspace
 * in the empty input takes the last pill back, a pasted "BE, DE, LU" splits on its commas, and a value already
 * in the list is refused with a shake of its pill.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'

// -- Icon Imports --
import { X } from 'lucide-react'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { appendTokens, splitTokenText } from '../lib/tokenText'

// -- Style Imports --
import '../atoms/fieldControls.css'

interface TokenFieldProps {
   tokens:       readonly string[]
   onChange:     (tokens: string[]) => void
   placeholder?: string
   ariaLabel:    string
   /** The remove button's accessible name. */
   removeLabel:  string
   className?:   string
   id?:          string
}

export function TokenField({ tokens, onChange, placeholder, ariaLabel, removeLabel, className, id }: TokenFieldProps) {
   const [draft, setDraft] = useState('')
   // The refused pill shakes once; a new key restarts the animation on a second refusal.
   const [refusal, setRefusal] = useState<{ token: string; serial: number } | null>(null)
   const inputRef = useRef<HTMLInputElement>(null)

   function add(parts: readonly string[]): void {
      if (parts.length === 0) return
      const result = appendTokens(tokens, parts)
      if (result.tokens.length !== tokens.length) onChange(result.tokens)
      if (result.refused !== null) setRefusal(current => ({ token: result.refused ?? '', serial: (current?.serial ?? 0) + 1 }))
   }

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.key === 'Enter' || event.key === ',') {
         event.preventDefault()
         add(splitTokenText(draft))
         setDraft('')
      } else if (event.key === 'Backspace' && draft === '' && tokens.length > 0) {
         event.preventDefault()
         onChange(tokens.slice(0, -1))
      }
   }

   function handlePaste(event: ClipboardEvent<HTMLInputElement>): void {
      const text = event.clipboardData.getData('text/plain')
      if (!/[,\n]/.test(text)) return
      event.preventDefault()
      add(splitTokenText(draft + text))
      setDraft('')
   }

   return (
      <div className={clsx('token-field', className)} onMouseDown={event => {
         if (event.target === event.currentTarget) {
            event.preventDefault()
            inputRef.current?.focus()
         }
      }}>
         {tokens.map((token, index) => (
            <span
               key={refusal?.token === token ? `${token}:${refusal.serial}` : token}
               className={clsx('token-field-token', refusal?.token === token && 'is-refused')}
               title={token}
            >
               <span className="token-field-label">{token}</span>
               <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`${removeLabel} ${token}`}
                  className="token-field-remove"
                  onClick={() => onChange(tokens.filter((_, candidate) => candidate !== index))}
               >
                  <X size={10} />
               </button>
            </span>
         ))}
         <input
            ref={inputRef}
            id={id}
            type="text"
            autoComplete="off"
            spellCheck={false}
            aria-label={ariaLabel}
            placeholder={tokens.length === 0 ? placeholder : undefined}
            value={draft}
            className="token-field-input"
            onChange={event => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={() => {
               add(splitTokenText(draft))
               setDraft('')
            }}
         />
      </div>
   )
}
