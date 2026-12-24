// -- React Imports --
import { useRef, useState } from 'react'

interface NameInputProps {
   label:    string
   value:    string
   onCommit: (text: string) => void
   /** Enter or Escape: the name is done with, by the keyboard. */
   onDone:   () => void
   onLeave?: () => void
}

/** A name written where it stands. Left or on Enter it is taken; Escape puts the old one back. */
export function NameInput({ label, value, onCommit, onDone, onLeave }: NameInputProps) {
   const [draft, setDraft] = useState<string | null>(null)
   const isGivenUp = useRef(false)
   return (
      <input
         type="text"
         data-map-name=""
         className="map-name-input"
         spellCheck={false}
         autoComplete="off"
         aria-label={label}
         value={draft ?? value}
         onChange={event => setDraft(event.target.value)}
         onBlur={() => {
            if (draft !== null && !isGivenUp.current) onCommit(draft)
            isGivenUp.current = false
            setDraft(null)
            onLeave?.()
         }}
         onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            isGivenUp.current = event.key === 'Escape'
            event.currentTarget.blur()
            onDone()
         }}
      />
   )
}
