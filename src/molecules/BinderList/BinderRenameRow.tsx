// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Library } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { TextInput } from '../../atoms/TextInput'

// -- Type Imports --
import type { KnownBinder } from '../../lib/native/binderRegistry'

interface BinderRenameRowProps {
   entry:    KnownBinder
   onCommit: (name: string) => void
   onCancel: () => void
}

/** A Binder row turned into its name field, the name selected. Enter keeps it, Escape cancels, an empty name is
 *  refused; leaving the field keeps a valid name and drops an empty one. */
export function BinderRenameRow({ entry, onCommit, onCancel }: BinderRenameRowProps) {
   const { t } = useLang()
   const [name, setName] = useState(entry.name)
   const [refused, setRefused] = useState(false)

   const commit = (): void => {
      const trimmed = name.trim()
      if (trimmed === '') {
         setRefused(true)
         return
      }
      if (trimmed === entry.name) onCancel()
      else onCommit(trimmed)
   }

   return (
      <div data-binder-rename={entry.path} className="flex items-start gap-3 border-t border-border bg-hover py-2.5 pl-3.5 pr-2.5 first:border-t-0">
         <Library size={15} className="mt-2 shrink-0 text-muted" />
         <div className="flex min-w-0 flex-1 flex-col gap-1">
            <TextInput
               value={name}
               autoFocus
               onFocus={event => event.currentTarget.select()}
               aria-label={t.welcomeNameLabel}
               aria-invalid={refused}
               onChange={event => { setName(event.target.value); setRefused(false) }}
               onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); commit() }
                  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel() }
               }}
               onBlur={() => { if (name.trim() === '') onCancel(); else commit() }}
               className="text-[13px]"
            />
            {refused
               ? <span role="alert" className="text-[11px] leading-4 text-red">{t.binderNameEmpty}</span>
               : (
                  <span className="text-[11px] leading-4 text-muted">
                     {t.binderRenameHint} <span className="font-mono">{entry.path}</span>
                  </span>
               )}
         </div>
      </div>
   )
}
