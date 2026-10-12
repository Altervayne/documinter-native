// -- React Imports --
import type { KeyboardEvent } from 'react'

// -- Icon Imports --
import { Search } from 'lucide-react'

interface BinderSearchFieldProps {
   value:       string
   onChange:    (value: string) => void
   onKeyDown?:  (event: KeyboardEvent<HTMLInputElement>) => void
   placeholder: string
   /** The keys that open the search, shown at the end of the field. */
   shortcut?:   string
   autoFocus?:  boolean
}

/** The search over Binder names and paths, on the Binder list and in the header switcher. */
export function BinderSearchField({ value, onChange, onKeyDown, placeholder, shortcut, autoFocus }: BinderSearchFieldProps) {
   return (
      <label className="relative flex h-8 items-center rounded-md border border-border bg-control pl-8 pr-2.5 focus-within:border-accent-fill">
         <Search size={14} className="absolute left-2.5 text-muted" aria-hidden="true" />
         <input
            type="text"
            value={value}
            autoFocus={autoFocus}
            onChange={event => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none placeholder:text-faint"
         />
         {shortcut !== undefined && <kbd className="ml-2 shrink-0 font-sans text-[11px] text-faint">{shortcut}</kbd>}
      </label>
   )
}
