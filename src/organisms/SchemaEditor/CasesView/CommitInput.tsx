// -- React Imports --
import { useState } from 'react'

// -- Component Imports --
import { TextInput } from '../../../atoms/TextInput'

interface CommitInputProps {
   label:      string
   value:      string
   className?: string
   takesFocus?: boolean
   /** Writes the typed text; what it answers is why it could not, and the value stays. */
   onCommit:   (text: string) => string | null
}

/** A captioned setting written when it is left or on Enter. Escape puts the value back. */
export function CommitInput({ label, value, className, takesFocus, onCommit }: CommitInputProps) {
   const [draft, setDraft] = useState<string | null>(null)
   const [problem, setProblem] = useState<string | null>(null)
   function commit(): void {
      if (draft === null) return
      setProblem(draft === value ? null : onCommit(draft))
      setDraft(null)
   }

   return (
      <label className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
         <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</span>
         <TextInput
            type="text"
            spellCheck={false}
            autoComplete="off"
            value={draft ?? value}
            autoFocus={takesFocus}
            onFocus={event => { if (takesFocus === true) event.target.select() }}
            onChange={event => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={event => {
               if (event.key === 'Enter') commit()
               else if (event.key === 'Escape' && draft !== null) {
                  event.preventDefault()
                  event.stopPropagation()
                  setDraft(null)
               }
            }}
         />
         {problem !== null && <span role="status" className="text-xs text-yellow">{problem}</span>}
      </label>
   )
}
