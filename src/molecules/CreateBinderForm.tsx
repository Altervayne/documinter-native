/*
 * Creating a Binder: a name and the folder it goes in, both picked on purpose. Nothing is prefilled, and Create
 * stays off until both are set. The Binder gets a new folder named after it inside the chosen one.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { FolderOpen } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { TextInput } from '../atoms/TextInput'

// -- Utils Imports --
import { slugify } from '../lib/text'
import { newBinderPath } from '../lib/native/pickFolder'

interface CreateBinderFormProps {
   busy:        boolean
   onCreate:    (name: string, parentDir: string) => void
   /** The folder picker; resolves to null when the pick is cancelled. */
   pickFolder:  () => Promise<string | null>
   autoFocus?:  boolean
}

export function CreateBinderForm({ busy, onCreate, pickFolder, autoFocus }: CreateBinderFormProps) {
   const { t } = useLang()
   const [name, setName] = useState('')
   const [parent, setParent] = useState<string | null>(null)

   const trimmed = name.trim()
   const folderName = trimmed === '' ? '' : slugify(trimmed)
   const location = parent === null ? null : folderName === '' ? parent : newBinderPath(parent, folderName)
   const ready = trimmed !== '' && parent !== null

   const choose = async (): Promise<void> => {
      const picked = await pickFolder()
      if (picked !== null) setParent(picked)
   }

   const create = (): void => {
      if (!ready || busy || parent === null) return
      onCreate(trimmed, parent)
   }

   return (
      <div className="flex flex-col gap-3" data-create-binder="">
         <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted">{t.welcomeNameLabel}</span>
            <TextInput
               value={name}
               autoFocus={autoFocus}
               onChange={event => setName(event.target.value)}
               onKeyDown={event => { if (event.key === 'Enter') create() }}
               placeholder={t.welcomeNamePrompt}
               disabled={busy}
               className="text-[13px] placeholder:text-faint"
            />
         </label>

         <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted">{t.welcomeLocationLabel}</span>
            <div className="flex items-center gap-2">
               <div
                  data-binder-location=""
                  title={location ?? undefined}
                  className="min-w-0 flex-1 truncate rounded border border-border bg-control px-2.5 py-1.5 text-[12px]"
               >
                  {location === null ? <span className="text-muted">{t.welcomeLocationNone}</span> : <span className="text-text">{location}</span>}
               </div>
               <Button size="sm" onClick={() => void choose()} disabled={busy}>
                  <FolderOpen size={13} />
                  {t.welcomeOpenAction}
               </Button>
            </div>
         </div>

         {/* A disabled button shows no tooltip, so the reason sits on its wrapper. */}
         <span className="self-start" title={ready ? undefined : t.welcomeCreateNeeds} data-create-needs={ready ? undefined : ''}>
            <Button
               variant="primary"
               onClick={create}
               disabled={busy || !ready}
               className="disabled:opacity-50 disabled:cursor-not-allowed"
            >
               {busy ? t.welcomeBusyCreating : t.welcomeCreateAction}
            </Button>
         </span>
      </div>
   )
}
