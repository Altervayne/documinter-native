/*
 * The name in a Typst Block panel header, renamed in place: at rest the name with a pencil, a click turns it into a
 * field holding the name selected. Enter or leaving the field commits, Escape cancels. `focusRequest` opens it
 * once, the name selected, for a name just made (a new slot's label).
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Pencil } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # COMPONENT #
// #############

interface TypstEditableNameProps {
   /** The name shown at rest. */
   name:          string
   /** What the field starts from: '' for a name not given yet. */
   value:         string
   /** Shown in an empty field: the name the node goes by without one. */
   placeholder:   string
   onCommit:      (name: string) => void
   /** Opens the field once, its text selected; `onFocusTaken` clears the request. */
   focusRequest?: boolean
   onFocusTaken?: () => void
}

export function TypstEditableName({ name, value, placeholder, onCommit, focusRequest = false, onFocusTaken }: TypstEditableNameProps) {
   const { t } = useLang()
   const [isEditing, setIsEditing] = useState(false)

   // The field takes the focus once, when it opens.
   const takeFocus = (input: HTMLInputElement | null): void => {
      if (input === null || input.ownerDocument.activeElement === input) return
      input.focus()
      input.select()
      if (!focusRequest) return
      setIsEditing(true)
      onFocusTaken?.()
   }

   if (isEditing || focusRequest) {
      return (
         <input
            ref={takeFocus}
            type="text"
            defaultValue={value}
            placeholder={placeholder}
            aria-label={t.typstPanelRename}
            onKeyDown={event => {
               if (event.key === 'Enter') event.currentTarget.blur()
               if (event.key === 'Escape') {
                  event.stopPropagation()
                  event.currentTarget.value = value
                  event.currentTarget.blur()
               }
            }}
            onBlur={event => {
               const next = event.currentTarget.value
               setIsEditing(false)
               if (next.trim() !== value) onCommit(next)
            }}
            className="-ml-1 h-6 w-full min-w-0 rounded-[5px] border border-border bg-control px-1 text-sm font-semibold text-text outline-none focus:border-accent-fill/60"
         />
      )
   }
   return (
      <button
         type="button"
         title={t.typstPanelRename}
         onClick={() => setIsEditing(true)}
         className="group/name -ml-1 flex h-6 min-w-0 max-w-full cursor-text items-center gap-1 rounded-[5px] border border-transparent bg-transparent px-1 text-left hover:border-border hover:bg-control"
      >
         <span data-panel-name="" className="min-w-0 truncate text-sm font-semibold text-text">{name}</span>
         <Pencil size={12} className="shrink-0 text-faint group-hover/name:text-muted" />
      </button>
   )
}
