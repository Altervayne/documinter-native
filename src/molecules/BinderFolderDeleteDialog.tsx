import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Button } from '../atoms/Button'
import { Checkbox } from '../atoms/Checkbox'
import { useLang } from '../contexts/LangContext'
import { ModalFrame } from './ModalFrame'

interface BinderFolderDeleteDialogProps {
   /** Confirm the deletion. recursive=true permanently deletes the contents too. */
   onConfirm: (recursive: boolean) => void
   onCancel:  () => void
}

/** Folder-deletion confirm. The checkbox chooses between moving the contents to the root (default)
 *  and recursively deleting everything inside; the warning text tracks it. */
export function BinderFolderDeleteDialog({ onConfirm, onCancel }: BinderFolderDeleteDialogProps) {
   const { t } = useLang()
   const [recursive, setRecursive] = useState(false)

   useEffect(() => {
      function onKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
   }, [onCancel])

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={t.binderDeleteFolder}
         className="w-full max-w-sm"
         header={<div className="px-4 pt-4 pb-1.5 text-sm font-semibold text-text">{t.binderDeleteFolder}</div>}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost"  onClick={onCancel}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="danger" onClick={() => onConfirm(recursive)}>{t.binderDelete}</Button>
            </div>
         }
      >
         <div className="px-4 pb-3">
            <div className="text-sm text-muted leading-relaxed mb-3">
               {recursive ? t.binderDeleteFolderRecursiveWarning : t.binderDeleteFolderWarning}
            </div>
            <Checkbox
               checked={recursive}
               onChange={setRecursive}
               className="items-start gap-2.5 text-left"
               style={{ '--color-accent-fill': 'var(--color-red)' } as CSSProperties}
               label={<span className="text-sm text-text leading-snug">{t.binderDeleteFolderRecursive}</span>}
            />
         </div>
      </ModalFrame>
   )
}
