// -- React Imports --
import { useState } from 'react'

// -- Atom Imports --
import { TextInput } from '../../atoms/TextInput'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

interface SchemaNameFieldProps {
   name:        string
   isNameTaken: (name: string) => boolean
   onRename:    (name: string) => void
}

/** The name of a schema no version of which is saved yet. A name another schema has stays in the field, with why, and
 *  the schema keeps the one it had when the field was entered. */
export function SchemaNameField({ name, isNameTaken, onRename }: SchemaNameFieldProps) {
   const { t } = useLang()
   const [typed, setTyped] = useState<{ text: string; before: string } | null>(null)
   const text = typed?.text ?? name
   const isTaken = isNameTaken(text)
   return (
      <>
         <TextInput
            autoFocus={name === ''}
            aria-label={t.schemaName}
            aria-invalid={isTaken}
            placeholder={t.schemaNew}
            spellCheck={false}
            value={text}
            onFocus={() => setTyped(current => current ?? { text: name, before: name })}
            onBlur={() => { if (!isTaken) setTyped(null) }}
            onChange={event => {
               const next = event.target.value
               const before = typed?.before ?? name
               setTyped({ text: next, before })
               onRename(isNameTaken(next) ? before : next)
            }}
            className="w-[170px]"
         />
         {isTaken && <span role="alert" className="text-xs whitespace-nowrap text-yellow">{t.schemaNameTaken}</span>}
      </>
   )
}
