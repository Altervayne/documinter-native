/*
 * The severe "delete this Binder" confirmation, on the modal layer above the menus and windows. The delete
 * button stays disabled until the user types the Binder's exact name, since this erases the whole folder
 * and every document in it from disk, with no undo.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { AlertTriangle } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { ModalFrame } from './ModalFrame'
import { ModalHeader } from './ModalHeader'

interface DeleteBinderDialogProps {
   binderName: string
   binderPath: string
   busy?: boolean
   onConfirm: () => void
   onCancel: () => void
}

export function DeleteBinderDialog({ binderName, binderPath, busy, onConfirm, onCancel }: DeleteBinderDialogProps) {
   const { t } = useLang()
   const [typed, setTyped] = useState('')
   const confirmed = typed === binderName

   return (
      <ModalFrame
         onDismiss={onCancel}
         onKeyDown={event => { if (event.key === 'Escape') onCancel() }}
         label={t.deleteBinderTitle}
         className="w-full max-w-md"
         header={<ModalHeader title={t.deleteBinderTitle} icon={<AlertTriangle size={17} />} />}
         footer={
            <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
               <button
                  type="button"
                  onClick={onCancel}
                  className="rounded border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:bg-hover hover:text-text cursor-pointer"
               >
                  {t.deleteBinderCancel}
               </button>
               <button
                  type="button"
                  onClick={onConfirm}
                  disabled={!confirmed || busy}
                  className="rounded bg-red px-3 py-1.5 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
               >
                  {t.deleteBinderConfirm}
               </button>
            </div>
         }
      >
         <div className="px-4 py-3 text-sm text-muted">
            <p>{t.deleteBinderWarning.replace('{name}', binderName)}</p>
            <p className="mt-2 truncate rounded border border-border bg-control px-2 py-1 text-xs" title={binderPath}>{binderPath}</p>

            <label className="mt-4 block text-xs font-medium text-text">
               {t.deleteBinderConfirmLabel.replace('{name}', binderName)}
            </label>
            <input
               type="text"
               value={typed}
               autoFocus
               spellCheck={false}
               onChange={event => setTyped(event.target.value)}
               onKeyDown={event => { if (event.key === 'Enter' && confirmed && !busy) onConfirm() }}
               placeholder={binderName}
               className="mt-1 w-full rounded border border-border bg-control px-2 py-1.5 text-sm text-text outline-none focus:border-red"
            />
         </div>
      </ModalFrame>
   )
}
